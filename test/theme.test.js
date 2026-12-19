import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../site/theme.js', import.meta.url), 'utf8');

function setup({ initial = null, dark = false, blocked = false } = {}) {
  let saved = initial;
  const events = new Map();
  const system = {
    matches: dark,
    addEventListener: (event, callback) => events.set('system:' + event, callback),
  };
  const toggle = {
    hidden: true,
    setAttribute: (name, value) => { toggle[name] = value; },
    addEventListener: (event, callback) => events.set('toggle:' + event, callback),
  };
  const colors = [{}, {}];
  const document = {
    documentElement: { dataset: {} },
    querySelectorAll: () => colors,
    getElementById: () => toggle,
    addEventListener: (event, callback) => events.set('document:' + event, callback),
  };
  const localStorage = {
    getItem: () => { if (blocked) throw new Error('Storage disabled'); return saved; },
    setItem: (key, value) => { if (blocked) throw new Error('Storage disabled'); saved = value; },
  };
  runInNewContext(script, { document, localStorage, window: { matchMedia: () => system } });
  return {
    colors, toggle,
    theme: () => document.documentElement.dataset.theme,
    saved: () => saved,
    ready: () => events.get('document:DOMContentLoaded')(),
    click: () => events.get('toggle:click')(),
    changeSystem(dark) { system.matches = dark; events.get('system:change')(); },
  };
}

test('theme follows the system before first paint and restores a valid saved choice', () => {
  const fresh = setup({initial:'invalid',dark:true});
  assert.equal(fresh.theme(), 'dark');
  fresh.ready();
  assert.equal(fresh.toggle.hidden, false);
  assert.equal(fresh.toggle['aria-label'], 'Switch to light theme');
  fresh.changeSystem(false);
  assert.equal(fresh.theme(),'light');
  assert.deepEqual(fresh.colors.map(meta => meta.content), ['#e4e9f4','#e4e9f4']);
  fresh.click();
  assert.equal(fresh.saved(),'dark');
  assert.equal(setup({initial:fresh.saved(),dark:false}).theme(),'dark');
});

test('a manual choice survives system changes when storage is unavailable', () => {
  const page = setup({blocked:true,dark:false});
  page.ready();
  page.click();
  assert.equal(page.theme(),'dark');
  page.changeSystem(false);
  assert.equal(page.theme(),'dark');
  assert.equal(page.toggle['aria-label'],'Switch to light theme');
});
