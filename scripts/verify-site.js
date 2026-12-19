import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { siteAssets } from './site-assets.js';

const dist = new URL('../dist/', import.meta.url);
const top = await readdir(dist, { withFileTypes: true });
assert.ok(top.find(entry => entry.name === 'assets')?.isDirectory(), 'Expected a real assets directory');
const assets = await readdir(new URL('assets/', dist), { withFileTypes: true });
const expected = ['index.html', 'resources.json', ...Object.keys(siteAssets)];

const files = [
  ...top.filter(entry => entry.name !== 'assets').map(entry => [entry, entry.name]),
  ...assets.map(entry => [entry, `assets/${entry.name}`]),
];
assert.ok(files.every(([entry]) => entry.isFile()), 'Expected regular files only');
assert.deepEqual(files.map(([, name]) => name).sort(), expected.sort());
console.log(`Verified ${files.length} production files.`);
