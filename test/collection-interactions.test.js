
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const script = await readFile(new URL('../site/collection.js', import.meta.url), 'utf8');

function setup(resources, address = '') {
  const ids = new Map();
  const listeners = new Map();
  const location = { pathname: '/', search: address, hash: '' };
  const history = {
    replaceState(_, title, href) {
      const url = new URL(href, 'https://findfolio.example/');
      location.search = url.search;
      location.hash = url.hash;
    },
  };
  const window = { addEventListener() {} };
  function element(properties = {}) {
    const events = new Map();
    return {
      value: '',
      textContent: '',
      hidden: false,
      children: [],
      dataset: {},
      addEventListener: (event, handler) => events.set(event, handler),
      fire: (event, data) => events.get(event)(data),
      click: () => events.get('click')(),
      setAttribute(name, value) { this[name] = value; },
      removeAttribute(name) { delete this[name]; },
      append(...children) {
        this.children = this.children.filter(current => !children.includes(current));
        this.children.push(...children);
      },
      replaceChildren(...children) { this.children = children; },
      focus() { this.focused = true; },
      scrollIntoView() {},
      classList: { toggle() {}, remove() {}, add() {} },
      ...properties,
    };
  }
  function register(id, properties) {
    const node = element(properties);
    ids.set(id, node);
    return node;
  }
  const options = values => values.map(value => ({ value }));
  const categories = [...new Set(resources.map(resource => resource.category?.toLowerCase()).filter(Boolean))];
  const types = [...new Set(resources.map(resource => resource.type?.toLowerCase()).filter(Boolean))];
  const chips = ['', ...categories].map(category => element({ dataset: { category } }));
  const shelf = element({ scrollLeft: 0, clientWidth: 900, scrollWidth: 900, scrollTo() {} });
  const steps = element({ children: [element(), element()] });
  const pagers = [element(), element()];
  const document = {
    getElementById: id => ids.get(id),
    createElement: () => element(),
    addEventListener: (event, handler) => listeners.set(event, handler),
    querySelector: selector => ({ '.shelf ul': shelf, '.shelf-steps': steps })[selector],
    querySelectorAll: selector => ({ '.chip': chips, '.pager': pagers })[selector],
  };
  const context = { document, window, location, history, URLSearchParams };
  if (!resources.length) {
    runInNewContext(script, context);
    return { ids };
  }

  const form = register('collection-controls', { hidden: true });
  const list = register('resources');
  register('no-results', { hidden: true });
  register('result-count');
  const reset = register('reset-collection');
  register('active-tag');
  register('random-find');
  const toggle = register('toggle-filters', { 'aria-expanded': 'false' });
  register('collection-filters', { hidden: true });
  const fields = {
    query: register('resource-query'),
    type: register('filter-type', { options: options(['', ...types]), disabled: !types.length }),
    sort: register('resource-sort', { value: 'original', options: options(['original', 'oldest', 'asc', 'desc']) }),
  };
  form.reset = () => {
    fields.query.value = '';
    fields.type.value = '';
    fields.sort.value = 'original';
  };

  const tagButtons = new Map();
  list.children = resources.map(({ title, url, notes, category, type, tags }, index) => {
    const id = 'find-' + index;
    const link = element({ textContent: title, getAttribute: () => url });
    const entry = element({
      id, index, dataset: { category, type, tags: tags?.join(',') },
      querySelector: () => link,
      querySelectorAll: () => (notes ?? []).map(innerText => ({ innerText })),
    });
    for (const tag of tags ?? []) {
      tagButtons.set(tag, element({
        disabled: true, dataset: { tag },
        closest(selector) { return selector === '.entry' ? entry : this; },
      }));
    }
    shelf.children.push(element({ dataset: { spine: id }, firstElementChild: element() }));
    return entry;
  }).reverse();
  shelf.children.reverse();
  list.querySelectorAll = () => [...tagButtons.values()];

  runInNewContext(script, context);

  return {
    ids, fields, list, form, reset, toggle, chips, tagButtons, shelf, pagers, location, types,
    visible: () => list.children.filter(el => !el.hidden).map(el => el.index),
    set(values) {
      for (const [field, value] of Object.entries(values)) {
        if (field === 'category') {
          chips.find(chip => chip.dataset.category === value).fire('click');
        } else if (field === 'tag') {
          list.fire('click', { target: tagButtons.get(value) });
        } else {
          fields[field].value = value;
        }
      }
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
    ['NIGHT TRAIN', [3, 0]],
    ['field RECORDING', [3, 0]],
    ['WEBSITE', [3, 0]],
    ['CAFE\u0301', [3, 0]],
    ['winter café TRAIN website', [0]],
  ]) {
    page.set({ query });
    assert.deepEqual(page.visible(), indices);
  }

  page.set({ query: '   night   TRAIN ', category: 'field recording', tag: 'café', type: 'website' });
  assert.deepEqual(page.visible(), [3, 0]);
  page.set({ tag: 'audio' });
  assert.deepEqual(page.visible(), [0]);
  assert.equal(page.ids.get('result-count').textContent, '1 of 4 finds');
  page.set({ type: 'tool' });
  assert.deepEqual(page.visible(), []);
  assert.equal(page.ids.get('result-count').textContent, '0 of 4 finds');
  assert.equal(page.list.hidden, true);
  assert.equal(page.ids.get('no-results').hidden, false);
});

test('disclosure retains selections, counts panel settings and limits reset visibility', () => {
  const page = setup(sample);
  const panel = page.ids.get('collection-filters');
  assert.equal(panel.hidden, true);
  assert.equal(page.reset.hidden, true);
  assert.equal(page.toggle.textContent, 'Filters');
  page.toggle.fire('click');
  assert.equal(panel.hidden, false);
  assert.equal(page.toggle['aria-expanded'], 'true');
  page.set({ category: 'field recording', type: 'website', tag: 'audio', sort: 'asc' });
  assert.equal(page.reset.hidden, false);
  assert.equal(page.toggle.textContent, 'Filters (3)');
  page.toggle.fire('click');
  assert.equal(panel.hidden, true);
  assert.equal(page.toggle['aria-expanded'], 'false');
  assert.deepEqual(page.visible(), [0]);
  assert.match(page.location.search, /(?:\?|&)tag=audio/);
  page.toggle.fire('click');
  assert.equal(page.fields.sort.value, 'asc');
  page.reset.fire('click');
  assert.equal(page.toggle.textContent, 'Filters');
  assert.equal(page.reset.hidden, true);
  page.set({ sort: 'desc' });
  assert.equal(page.toggle.textContent, 'Filters (1)');
  assert.equal(page.reset.hidden, false);
  page.set({ sort: 'original', query: 'atlas' });
  assert.equal(page.reset.hidden, false);
  page.set({ query: '' });
  assert.equal(page.reset.hidden, true);
});

test('sort follows the reference order, keeps ties stable and resets every control', () => {
  const page = setup([...sample, { ...sample[1], title: 'ATLAS' }]);
  assert.deepEqual(page.visible(), [4, 3, 2, 1, 0]);
  assert.equal(page.form.hidden, false);
  assert.equal(page.ids.get('result-count').textContent, '5 finds');
  page.set({ sort: 'oldest' });
  assert.deepEqual(page.visible(), [0, 1, 2, 3, 4]);
  page.set({ sort: 'asc' });
  assert.deepEqual(page.visible(), [4, 1, 3, 0, 2]);
  assert.deepEqual(page.shelf.children.map(spine => spine.dataset.spine), page.visible().map(i => 'find-' + i));
  page.set({ sort: 'desc' });
  assert.deepEqual(page.visible(), [2, 0, 3, 4, 1]);
  page.set({ query: 'night', type: 'website', sort: 'asc' });
  assert.deepEqual(page.visible(), [3, 0]);

  page.reset.fire('click');
  assert.deepEqual(page.visible(), [4, 3, 2, 1, 0]);
  assert.equal(page.fields.query.focused, true);
  assert.equal(page.ids.get('result-count').textContent, '5 finds');
  assert.equal(page.ids.get('no-results').hidden, true);
  assert.equal(page.location.search, '');
  let prevented = false;
  page.form.fire('submit', { preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
});

test('supports literal tag text, missing metadata and empty collections', () => {
  const markup = '<svg onload="alert(1)">';
  const page = setup([...sample, { ...sample[2], tags: [markup] }]);
  assert.deepEqual(page.chips.map(chip => chip.dataset.category), ['', 'field recording', 'architecture']);
  assert.equal(page.tagButtons.get(markup).disabled, false);
  page.set({ query: 'bare.example' });
  assert.deepEqual(page.visible(), [4, 2]);
  page.set({ tag: markup });
  assert.deepEqual(page.visible(), [4]);
  const bare = setup([sample[2]]);
  assert.equal(bare.fields.type.disabled, true);
  assert.equal(bare.ids.get('result-count').textContent, '1 find');
  assert.deepEqual(bare.visible(), [0]);
  assert.equal(setup([]).ids.size, 0);
});

test('paginates 12 results, clamps invalid URL pages and restores valid sort and filters', () => {
  const entries = Array.from({ length: 15 }, (_, i) => ({
    title: 'Find ' + i,
    url: 'https://fixture.example/' + i,
    category: 'Code',
  }));
  const page = setup(entries, '?sort=oldest&page=99&category=code&type=unknown');
  assert.deepEqual(page.visible(), [12, 13, 14]);
  assert.equal(page.pagers[0].children[0].textContent, '13–15 of 15 · Page 2 of 2');
  assert.match(page.location.search, /page=2/);
  assert.equal(page.fields.type.value, '');
  const invalid = setup(entries, '?page=2oops');
  assert.deepEqual(invalid.visible(), Array.from({length:12}, (_, i) => 14-i));
});
