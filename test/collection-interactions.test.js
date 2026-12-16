
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../site/collection.js', import.meta.url), 'utf8');

function setup(resources) {
  const ids = new Map();
  const document = {
    getElementById: id => ids.get(id),
    createElement: tag => {
      assert.equal(tag, 'option');
      return {};
    },
  };
  if (!resources.length) {
    runInNewContext(script, { document });
    return { ids };
  }

  function register(id, defaultValue = '') {
    const events = new Map();
    const element = {
      value: defaultValue,
      defaultValue,
      textContent: '',
      hidden: false,
      children: [],
      addEventListener: (event, handler) => events.set(event, handler),
      setAttribute(name, value) { this[name] = value; },
      contains(child) { return this.children.includes(child); },
      fire: (event, data) => events.get(event)(data),
      append(child) {
        this.children = this.children.filter(current => current !== child);
        this.children.push(child);
      },
      focus() { this.focused = true; },
    };
    ids.set(id, element);
    return element;
  }

  const form = register('collection-controls');
  form.hidden = true;
  const list = register('resources');
  register('no-results').hidden = true;
  register('result-count');
  const reset = register('reset-collection');
  const toggle = register('toggle-filters');
  toggle.setAttribute('aria-expanded', 'false');
  const panel = register('collection-filters');
  panel.hidden = true;
  const fields = new Map(Object.entries({
    query: register('resource-query'),
    category: register('filter-category'),
    type: register('filter-type'),
    tag: register('filter-tag'),
    sort: register('resource-sort', 'original'),
  }));
  form.reset = () => {
    for (const field of fields.values()) field.value = field.defaultValue;
  };

  list.children = resources.map(({ title, url, notes, category, type, tags }, index) => ({
    index,
    hidden: false,
    dataset: { category, type, tags: tags?.join(',') },
    querySelector: selector => {
      assert.equal(selector, 'h3 a');
      return { textContent: title, getAttribute: name => name === 'href' ? url : null };
    },
    querySelectorAll: selector => {
      assert.equal(selector, ':scope > p');
      return (notes ?? []).map(innerText => ({ innerText }));
    },
  }));
  runInNewContext(script, { document });

  return {
    ids,
    fields,
    list,
    form,
    reset,
    visible: () => list.children.filter(el => !el.hidden).map(el => el.index),
    set(values) {
      for (const [field, value] of Object.entries(values)) fields.get(field).value = value;
      form.fire('input');
    },
  };
}

const sample = [
  {
    title: 'Map 10',
    url: 'https://maps.example/season/winter',
    notes: ['Follow the night train.'],
    category: 'Field recording',
    type: 'Website',
    tags: ['audio', 'café'],
  },
  {
    title: 'Atlas',
    url: 'https://other.example/maps',
    notes: ['A map of local buildings.'],
    category: 'Architecture',
    type: 'Tool',
    tags: ['design'],
  },
  { title: 'Unfiled', url: 'https://bare.example/' },
  {
    title: 'Map 2',
    url: 'https://maps.example/summer',
    notes: ['Night markets and train stops.'],
    category: 'FIELD RECORDING',
    type: 'Website',
    tags: ['café', 'transit'],
  },
];

test('search matches all supported fields, ignores case and combines terms and filters', () => {
  const page = setup(sample);
  for (const [query, indices] of [
    ['ATLAS', [1]],
    ['season/winter', [0]],
    ['NIGHT TRAIN', [0, 3]],
    ['field RECORDING', [0, 3]],
    ['WEBSITE', [0, 3]],
    ['CAFE\u0301', [0, 3]],
    ['winter café TRAIN website', [0]],
  ]) {
    page.set({ query });
    assert.deepEqual(page.visible(), indices);
  }

  page.set({ query: '   night   TRAIN ', category: 'field recording', tag: 'café', type: 'website' });
  assert.deepEqual(page.visible(), [0, 3]);
  page.set({ tag: 'audio' });
  assert.deepEqual(page.visible(), [0]);
  assert.equal(page.ids.get('result-count').textContent, '1 result');
  page.set({ type: 'tool' });
  assert.deepEqual(page.visible(), []);
  assert.equal(page.ids.get('result-count').textContent, '0 results');
  assert.equal(page.list.hidden, true);
  assert.equal(page.ids.get('no-results').hidden, false);
});

test('disclosure retains selections, counts active filters and shows reset only when changed', () => {
  const page = setup(sample);
  const panel = page.ids.get('collection-filters');
  const toggle = page.ids.get('toggle-filters');
  assert.equal(panel.hidden, true);
  assert.equal(page.reset.hidden, true);
  assert.equal(toggle.textContent, 'Filters');

  toggle.fire('click');
  assert.equal(panel.hidden, false);
  assert.equal(toggle['aria-expanded'], 'true');
  page.set({ category: 'field recording', type: 'website', tag: 'audio', sort: 'asc' });
  assert.equal(page.reset.hidden, false);
  assert.equal(toggle.textContent, 'Filters (3)');
  toggle.fire('click');
  assert.equal(panel.hidden, true);
  assert.equal(toggle['aria-expanded'], 'false');
  assert.deepEqual(page.visible(), [0]);
  toggle.fire('click');
  assert.equal(page.fields.get('tag').value, 'audio');
  assert.equal(page.fields.get('sort').value, 'asc');
  page.reset.fire('click');
  assert.equal(toggle.textContent, 'Filters');
  assert.equal(page.reset.hidden, true);
  page.set({ sort: 'desc' });
  assert.equal(toggle.textContent, 'Filters');
  assert.equal(page.reset.hidden, false);
  page.set({ sort: 'original', query: 'atlas' });
  assert.equal(page.reset.hidden, false);
  page.set({ query: '' });
  assert.equal(page.reset.hidden, true);
});

test('sort preserves README order by default, keeps ties stable and resets every control', () => {
  const page = setup([...sample, { ...sample[1], title: 'ATLAS' }]);
  assert.deepEqual(page.visible(), [0, 1, 2, 3, 4]);
  assert.equal(page.form.hidden, false);
  assert.equal(page.ids.get('result-count').textContent, '5 resources');
  page.set({ sort: 'asc' });
  assert.deepEqual(page.visible(), [1, 4, 3, 0, 2]);
  page.set({ sort: 'desc' });
  assert.deepEqual(page.visible(), [2, 0, 3, 1, 4]);
  page.set({ sort: 'original' });
  assert.deepEqual(page.visible(), [0, 1, 2, 3, 4]);
  page.set({ query: 'night', type: 'website', sort: 'asc' });
  assert.deepEqual(page.visible(), [3, 0]);

  page.reset.fire('click');
  assert.deepEqual(page.visible(), [0, 1, 2, 3, 4]);
  assert.equal(page.fields.get('query').focused, true);
  assert.equal(page.ids.get('result-count').textContent, '5 resources');
  assert.equal(page.ids.get('no-results').hidden, true);

  let prevented = false;
  page.form.fire('submit', { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
});

test('filter choices come from actual metadata and are inserted as text', () => {
  const markup = '<svg onload="alert(1)">';
  const page = setup([...sample, { ...sample[2], tags: [markup] }]);
  assert.deepEqual(
    page.fields.get('category').children.map(({ value, textContent }) => [value, textContent]),
    [['architecture', 'Architecture'], ['field recording', 'Field recording']]
  );
  assert.equal(page.fields.get('tag').children.find(option => option.value === markup).textContent, markup);
  page.set({ query: 'bare.example' });
  assert.deepEqual(page.visible(), [2, 4]);
  page.set({ tag: markup });
  assert.deepEqual(page.visible(), [4]);
  const bare = setup([sample[2]]);
  for (const key of ['category', 'type', 'tag']) assert.equal(bare.fields.get(key).disabled, true);
  assert.equal(bare.ids.get('result-count').textContent, '1 resource');
  assert.deepEqual(bare.visible(), [0]);
  assert.equal(setup([]).ids.size, 0);
});
