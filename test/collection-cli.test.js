import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { siteAssets } from '../scripts/site-assets.js';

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
  const root = new URL('../', import.meta.url);
  for (const dir of ['site', 'assets']) {
    await cp(new URL(`${dir}/`, root), join(project, dir), { recursive: true });
  }
  await cp(new URL('fixtures/', import.meta.url), join(project, 'test', 'fixtures'), { recursive: true });
  const output = (name, directory = 'dist', encoding = 'utf8') => readFile(join(project, directory, name), encoding);
  const verify = expectedStatus => {
    const result = spawnSync(process.execPath, [join(project, 'scripts', 'verify-site.js')], { encoding: 'utf8', cwd: project });
    assert.ifError(result.error);
    assert.equal(result.status, expectedStatus, result.stderr);
  };

  await writeFile(readme, '## Collection\n');
  assert.equal(run('build').status, 0);
  assert.equal(await output('resources.json'), '[]\n');
  assert.match(await output('index.html'), /No finds yet/);

  const source = '## Collection\n\n### [New entry](https://new.example/)\n';
  await writeFile(readme, source);
  const build = run('build');
  assert.equal(build.status, 0, build.stderr);
  const files = ['index.html', 'resources.json', ...Object.keys(siteAssets)];
  const snapshot = () => Promise.all(files.map(name => output(name, 'dist', null)));
  const expected = await snapshot();
  assert.match(expected[0].toString(), /1 find<\/p>/);
  assert.match(expected[0].toString(), /href="https:\/\/new\.example\/">New entry/);
  assert.deepEqual(JSON.parse(expected[1]), [{ title: 'New entry', url: 'https://new.example/' }]);
  for (const [name, path] of Object.entries(siteAssets)) {
    assert.deepEqual(await output(name, 'dist', null), await readFile(new URL(path, root)));
  }
  verify(0);
  assert.equal(run('build').status, 0);
  assert.deepEqual(await snapshot(), expected);

  const preview = run('build:fixture');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(await output('index.html', 'preview'), /YourDynamicDashboard/);
  assert.equal(JSON.parse(await output('resources.json', 'preview')).length, 6);
  for (const name of Object.keys(siteAssets)) {
    assert.deepEqual(await output(name, 'preview', null), await output(name, 'dist', null));
  }
  assert.equal(await readFile(readme, 'utf8'), source);
  assert.deepEqual(await snapshot(), expected);

  await writeFile(readme, '## Collection\n\n### Broken\n');
  const invalid = run('build');
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /README\.md:3:1:/);
  assert.deepEqual(await snapshot(), expected);
  verify(0);
  await writeFile(join(project, 'dist', 'assets', 'unexpected.txt'), 'fixture');
  verify(1);
});
