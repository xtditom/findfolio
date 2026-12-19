import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { parseCollection } from './collection.js';
import { renderSite } from './site.js';
import { siteAssets } from './site-assets.js';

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
    for (const [name, path] of Object.entries(siteAssets)) {
      files[name] = await readFile(new URL(path, root));
    }
    files['index.html'] = renderSite(resources);
  }

  const outputDirectory = new URL(directory, root);
  for (const [name, content] of Object.entries(files)) {
    await writeArtifact(outputDirectory, name, content);
  }
  console.log(`Generated ${Object.keys(files).map(name => directory + name).join(', ')} (${count}).`);
}

async function writeArtifact(outputDirectory, name, content) {
  const target = new URL(name, outputDirectory);
  const directory = new URL('./', target);
  const temporary = new URL(`.${name.split('/').at(-1)}-${randomUUID()}.tmp`, directory);
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(temporary, content, { encoding: 'utf8', flag: 'wx' });
    await rename(temporary, target);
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
