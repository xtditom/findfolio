(() => {
  'use strict';

  const form = document.getElementById('collection-controls');
  const list = document.getElementById('resources');
  if (!form || !list) return;

  const query = document.getElementById('resource-query');
  const sort = document.getElementById('resource-sort');
  const toggle = document.getElementById('toggle-filters');
  const panel = document.getElementById('collection-filters');
  const reset = document.getElementById('reset-collection');
  const count = document.getElementById('result-count');
  const noResults = document.getElementById('no-results');
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const normalize = text => text.normalize('NFC').toLowerCase();

  const entries = Array.from(list.children, element => {
    const link = element.querySelector('h3 a');
    const title = link.textContent;
    const url = link.getAttribute('href');
    const notes = Array.from(element.querySelectorAll(':scope > p'), note => note.innerText);
    const { category = '', type = '', tags = '' } = element.dataset;
    const values = {
      category: category ? [category] : [],
      type: type ? [type] : [],
      tag: tags ? tags.split(',') : [],
    };
    return {
      element,
      title,
      values,
      searchText: normalize([title, url, ...notes, category, type, ...values.tag].join(' ')),
    };
  });

  const filters = ['category', 'type', 'tag'].map(field => {
    const control = document.getElementById(`filter-${field}`);
    const labels = new Map();
    for (const entry of entries) {
      entry.values[field] = entry.values[field].map(label => {
        const value = normalize(label);
        if (!labels.has(value)) labels.set(value, label);
        return value;
      });
    }

    for (const [value, label] of [...labels].sort((a, b) => collator.compare(a[1], b[1]))) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      control.append(option);
    }
    control.disabled = labels.size === 0;
    return { field, control };
  });

  let currentOrder = 'original';

  function update() {
    const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
    const activeFilters = filters.filter(({ control }) => control.value);
    const total = entries.length;
    let visible = 0;

    for (const entry of entries) {
      const matches = terms.every(term => entry.searchText.includes(term)) &&
        activeFilters.every(({ field, control }) => entry.values[field].includes(control.value));
      entry.element.hidden = !matches;
      if (matches) visible++;
    }

    if (sort.value !== currentOrder) {
      const direction = sort.value === 'desc' ? -1 : 1;
      const ordered = sort.value === 'original' ? entries : [...entries].sort((a, b) =>
        direction * collator.compare(a.title, b.title)
      );
      for (const { element } of ordered) list.append(element);
      currentOrder = sort.value;
    }

    const filtered = terms.length > 0 || activeFilters.length > 0;
    const label = filtered ? `${visible} ${visible === 1 ? 'result' : 'results'}` :
      `${total} ${total === 1 ? 'resource' : 'resources'}`;
    if (count.textContent !== label) count.textContent = label;
    const toggleLabel = activeFilters.length ? `Filters (${activeFilters.length})` : 'Filters';
    if (toggle.textContent !== toggleLabel) toggle.textContent = toggleLabel;
    reset.hidden = !query.value && activeFilters.length === 0 && sort.value === 'original';
    list.hidden = visible === 0;
    noResults.hidden = visible !== 0;
  }

  form.addEventListener('input', update);
  form.addEventListener('submit', event => {
    event.preventDefault();
    update();
  });
  toggle.addEventListener('click', () => {
    const open = panel.hidden;
    if (!open && panel.contains(document.activeElement)) toggle.focus();
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
  });
  reset.addEventListener('click', () => {
    form.reset();
    update();
    query.focus();
  });

  update();
  form.hidden = false;
})();
