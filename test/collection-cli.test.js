import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

async function createProject(t) {
  const root = new URL('../', import.meta.url);
  const outputDirectory = fileURLToPath(new URL('dist/', root));
  await mkdir(outputDirectory, { recursive: true });
  // The temporary project can resolve the parser from the checkout's node_modules.
  const project = await mkdtemp(join(outputDirectory, '.collection-test-'));
  t.after(() => rm(project, { recursive: true, force: true }));
  await cp(new URL('package.json', root), join(project, 'package.json'));
  await cp(new URL('scripts/', root), join(project, 'scripts'), { recursive: true });

  function run(command) {
    const result = spawnSync(process.execPath, [join(project, 'scripts', 'collection-cli.js'), command], {
      cwd: outputDirectory,
      encoding: 'utf8',
    });
    assert.ifError(result.error);
    return result;
  }

  return { project, readme: join(project, 'README.md'), run };
}

test('the CLI generates repeatable data and preserves the last artifact on errors', async (t) => {
  const { project, readme, run } = await createProject(t);
  const artifact = join(project, 'dist', 'resources.json');
  const source = '## Collection\n\n### [Sample resource](https://sample.example/)\n';
  await writeFile(readme, source);

  const validation = run('validate');
  assert.equal(validation.status, 0, validation.stderr);
  assert.match(validation.stdout, /Collection is valid \(1 resource\)/);
  await assert.rejects(readFile(artifact), { code: 'ENOENT' });

  const firstBuild = run('generate');
  assert.equal(firstBuild.status, 0, firstBuild.stderr);
  const generated = await readFile(artifact, 'utf8');
  assert.equal(generated, '[\n  {\n    "title": "Sample resource",\n    "url": "https://sample.example/"\n  }\n]\n');
  const secondBuild = run('generate');
  assert.equal(secondBuild.status, 0, secondBuild.stderr);
  assert.equal(await readFile(artifact, 'utf8'), generated);
  assert.equal(await readFile(readme, 'utf8'), source);

  await writeFile(readme, `${source}\n### [Sample duplicate](https://sample.example)\n`);
  for (const command of ['validate', 'generate']) {
    const failedBuild = run(command);
    assert.equal(failedBuild.status, 1, failedBuild.stderr);
    assert.match(failedBuild.stderr, /README\.md:5:5: Duplicate resource URL\..*line 3/);
    assert.equal(await readFile(artifact, 'utf8'), generated);
  }
  assert.deepEqual(await readdir(join(project, 'dist')), ['resources.json']);
});

test('build uses the current Markdown, isolates fixtures and preserves output on invalid input', async (t) => {
  const { project, readme, run } = await createProject(t);
  const styles = new URL('../site/', import.meta.url);
  await cp(styles, join(project, 'site'), { recursive: true });
  await cp(new URL('fixtures/', import.meta.url), join(project, 'test', 'fixtures'), { recursive: true });
  const output = (name, directory = 'dist') => readFile(join(project, directory, name), 'utf8');

  await writeFile(readme, '## Collection\n');
  assert.equal(run('build').status, 0);
  assert.equal(await output('resources.json'), '[]\n');
  assert.match(await output('index.html'), /No finds yet/);

  const source = '## Collection\n\n### [New entry](https://new.example/)\n';
  await writeFile(readme, source);
  const build = run('build');
  assert.equal(build.status, 0, build.stderr);
  const files = ['collection.js', 'index.html', 'resources.json', 'style.css'];
  const snapshot = () => Promise.all(files.map(name => output(name)));
  const expected = await snapshot();
  assert.equal(expected[0], await readFile(new URL('collection.js', styles), 'utf8'));
  assert.match(expected[1], /1 resource<\/span>/);
  assert.match(expected[1], /href="https:\/\/new\.example\/">New entry/);
  assert.deepEqual(JSON.parse(expected[2]), [{ title: 'New entry', url: 'https://new.example/' }]);
  assert.equal(expected[3], await readFile(new URL('style.css', styles), 'utf8'));
  assert.equal(run('build').status, 0);
  assert.deepEqual(await snapshot(), expected);

  const preview = run('build:fixture');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(await output('index.html', 'preview'), /YourDynamicDashboard/);
  assert.equal(JSON.parse(await output('resources.json', 'preview')).length, 6);
  assert.equal(await output('collection.js', 'preview'), expected[0]);
  assert.equal(await output('style.css', 'preview'), expected[3]);
  assert.equal(await readFile(readme, 'utf8'), source);
  assert.deepEqual(await snapshot(), expected);

  await writeFile(readme, '## Collection\n\n### Broken\n');
  const invalid = run('build');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /README\.md:3:1:/);
  assert.deepEqual(await snapshot(), expected);
  assert.deepEqual((await readdir(join(project, 'dist'))).sort(), files);
});
