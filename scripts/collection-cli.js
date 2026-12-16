import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { parseCollection } from './collection.js';
import { renderSite } from './site.js';

const root = new URL('../', import.meta.url);

async function main() {
  const [command, ...extraArgs] = process.argv.slice(2);
  if (extraArgs.length || !['validate', 'generate', 'build', 'build:fixture'].includes(command)) {
    throw new Error('Usage: npm run validate, generate, build or build:fixture');
  }

  const fixture = command === 'build:fixture';
  const source = fixture ? 'test/fixtures/collection.md' : 'README.md';
  const directory = fixture ? 'preview/' : 'dist/';
  const { resources, diagnostics } = parseCollection(await readFile(new URL(source, root), 'utf8'));
  if (diagnostics.length) {
    for (const { line, column, message } of diagnostics) {
      console.error(`${source}:${line}:${column}: ${message}`);
    }
    process.exitCode = 1;
    return;
  }

  const count = `${resources.length} ${resources.length === 1 ? 'resource' : 'resources'}`;
  if (command === 'validate') {
    console.log(`Collection is valid (${count}).`);
    return;
  }

  const files = { 'resources.json': `${JSON.stringify(resources, null, 2)}\n` };
  if (command !== 'generate') {
    files['style.css'] = await readFile(new URL('site/style.css', root), 'utf8');
    files['collection.js'] = await readFile(new URL('site/collection.js', root), 'utf8');
    files['index.html'] = renderSite(resources);
  }

  const outputDirectory = new URL(directory, root);
  await mkdir(outputDirectory, { recursive: true });
  for (const [name, content] of Object.entries(files)) {
    await writeArtifact(outputDirectory, name, content);
  }
  console.log(`Generated ${Object.keys(files).map(name => directory + name).join(', ')} (${count}).`);
}

async function writeArtifact(outputDirectory, name, content) {
  const temporary = new URL(`.${name}-${randomUUID()}.tmp`, outputDirectory);
  try {
    await writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, new URL(name, outputDirectory));
  } finally {
    await rm(temporary, { force: true });
  }
}

try {
  await main();
} catch (error) {
  console.error(`Findfolio: ${error.message}`);
  process.exitCode = 1;
}
