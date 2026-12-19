(() => {
  'use strict';

  const byId = id => document.getElementById(id);

  const form = byId('collection-controls');
  const list = byId('resources');
  if (!form || !list) return;

  const query = byId('resource-query');
  const type = byId('filter-type');
  const sort = byId('resource-sort');
  const count = byId('result-count');
  const tagButton = byId('active-tag');
  const reset = byId('reset-collection');
  const toggleFilters = byId('toggle-filters');
  const panel = byId('collection-filters');
  const noResults = byId('no-results');
  const chips = Array.from(document.querySelectorAll('.chip'));
  const pagers = Array.from(document.querySelectorAll('.pager'));
  const shelf = document.querySelector('.shelf ul');
  const steps = document.querySelector('.shelf-steps');
  const spines = new Map(Array.from(shelf.children, spine => [spine.dataset.spine, spine]));
  const PAGE = 12;
  const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const normalize = text => text.normalize('NFC').toLowerCase();

  const entries = Array.from(list.children, element => {
    const link = element.querySelector('h3 a');
    const { category = '', type = '', tags = '' } = element.dataset;
    const notes = Array.from(element.querySelectorAll('.notes p'), note => note.innerText);
    return {
      element,
      link,
      spine: spines.get(element.id),
      title: link.textContent,
      category: normalize(category),
      type: normalize(type),
      tags: tags ? normalize(tags).split(',') : [],
      text: normalize([link.textContent, link.getAttribute('href'), ...notes, category, type, tags].join(' ')),
    };
  });
  const byEntryId = new Map(entries.map(entry => [entry.element.id, entry]));
  const tags = Array.from(list.querySelectorAll('.tag'));

  let category = '';
  let tag = '';
  let currentOrder = 'original';
  let lastPick;
  let page = 1;
  let knownSearch = location.search;

  function addressedEntry() {
    try { return byEntryId.get(decodeURIComponent(location.hash.slice(1))); } catch { return undefined; }
  }

  // Keep the view in the address bar so a filtered list can be shared or reloaded.
  function writeAddress() {
    const params = new URLSearchParams();
    const state = { q: query.value.trim(), category, type: type.value, tag, sort: sort.value, page: page > 1 ? String(page) : '' };
    for (const [key, value] of Object.entries(state)) {
      if (value && value !== 'original') params.set(key, value);
    }
    const search = params.toString();
    const hash = addressedEntry()?.element.hidden ? '' : location.hash;
    try {
      history.replaceState(null, '', `${location.pathname}${search ? `?${search}` : ''}${hash}`);
      knownSearch = location.search;
    } catch {
      // Some browsers refuse this for local files. Filtering still works.
    }
  }

  // Only accept values that exist on this page.
  function readAddress() {
    knownSearch = location.search;
    const params = new URLSearchParams(location.search);
    const allowed = (select, value) => Array.from(select.options).some(option => option.value === value);
    query.value = params.get('q') ?? '';
    const wantedType = params.get('type') ?? '';
    type.value = allowed(type, wantedType) ? wantedType : '';
    const wantedSort = params.get('sort') ?? 'original';
    sort.value = allowed(sort, wantedSort) ? wantedSort : 'original';
    const wantedCategory = params.get('category') ?? '';
    category = entries.some(entry => entry.category === wantedCategory) ? wantedCategory : '';
    const wantedTag = params.get('tag') ?? '';
    tag = entries.some(entry => entry.tags.includes(wantedTag)) ? wantedTag : '';
    const wantedPage = Number(params.get('page') ?? '1');
    page = Number.isSafeInteger(wantedPage) && wantedPage > 0 ? wantedPage : 1;
  }

  // The entries in the order the list currently shows them.
  function ordered() {
    if (sort.value === 'original') return entries;
    if (sort.value === 'oldest') return [...entries].reverse();
    const direction = sort.value === 'desc' ? -1 : 1;
    return [...entries].sort((a, b) => direction * collator.compare(a.title, b.title));
  }

  // At most three page numbers at a time. They slide as Next and Previous are used.
  function pageItems(pages) {
    const first = Math.max(1, Math.min(page - 1, pages - 2));
    return Array.from({ length: Math.min(3, pages) }, (_, index) => first + index);
  }

  function makeButton(label, target, { current = false, disabled = false, name } = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.dataset.page = String(target);
    if (name) button.setAttribute('aria-label', name);
    if (current) button.setAttribute('aria-current', 'page');
    button.disabled = disabled;
    return button;
  }

  // Draw the same page controls above and below the list.
  function renderPagers(pages, total) {
    for (const pager of pagers) {
      pager.hidden = pages <= 1;
      if (pages <= 1) continue;
      const first = (page - 1) * PAGE + 1;
      const summary = document.createElement('p');
      summary.textContent = `${first}–${Math.min(total, first + PAGE - 1)} of ${total} · Page ${page} of ${pages}`;
      const group = document.createElement('div');
      group.className = 'pager-pages';
      group.append(makeButton('Previous', page - 1, { disabled: page === 1, name: 'Previous page' }));
      for (const item of pageItems(pages)) {
        group.append(makeButton(String(item), item, { current: item === page, name: `Page ${item}` }));
      }
      group.append(makeButton('Next', page + 1, { disabled: page === pages, name: 'Next page' }));
      pager.replaceChildren(summary, group);
    }
  }

  // Show one page of the matching entries.
  function paginate() {
    const matched = ordered().filter(entry => entry.matches);
    const pages = Math.max(1, Math.ceil(matched.length / PAGE));
    page = Math.min(page, pages);
    for (const entry of entries) entry.element.hidden = true;
    for (const entry of matched.slice((page - 1) * PAGE, page * PAGE)) entry.element.hidden = false;
    renderPagers(pages, matched.length);
  }

  // Make sure one entry is on the page, even if it is filtered out or on another page.
  function reveal(entry) {
    if (!entry.matches) clear(false);
    const position = ordered().filter(item => item.matches).indexOf(entry);
    const wanted = Math.floor(position / PAGE) + 1;
    if (wanted !== page) {
      page = wanted;
      paginate();
    }
  }

  function goToPage(number) {
    page = number;
    paginate();
    writeAddress();
    // Return to the top of the list. Nothing in it gets selected.
    form.scrollIntoView({ block: 'start' });
  }

  function update(keepPage = false, persist = true) {
    if (!keepPage) page = 1;
    const terms = normalize(query.value).trim().split(/\s+/).filter(Boolean);
    let visible = 0;

    for (const entry of entries) {
      const matches = terms.every(term => entry.text.includes(term)) &&
        (!category || entry.category === category) &&
        (!type.value || entry.type === type.value) &&
        (!tag || entry.tags.includes(tag));
      entry.matches = matches;
      entry.spine.classList.toggle('is-out', !matches);
      const spineLink = entry.spine.firstElementChild;
      if (matches) spineLink.removeAttribute('aria-describedby');
      else spineLink.setAttribute('aria-describedby', 'outside-filters');
      if (matches) visible++;
    }

    if (sort.value !== currentOrder) {
      // The shelf follows the same order as the list, starting from its first book.
      for (const { element, spine } of ordered()) {
        list.append(element);
        shelf.append(spine);
      }
      shelf.scrollTo?.({ left: 0, behavior: 'instant' });
      currentOrder = sort.value;
    }
    paginate();

    for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.category === category));
    for (const button of tags) {
      button.setAttribute('aria-pressed', String(button.dataset.tag === tag));
    }

    const total = entries.length;
    const noun = total === 1 ? 'find' : 'finds';
    const filtered = Boolean(terms.length || category || type.value || tag);
    const label = filtered ? `${visible} of ${total} ${noun}` : `${total} ${noun}`;
    if (count.textContent !== label) count.textContent = label;

    const settings = [category, type.value, sort.value !== 'original'].filter(Boolean).length;
    const filtersLabel = settings ? `Filters (${settings})` : 'Filters';
    if (toggleFilters.textContent !== filtersLabel) toggleFilters.textContent = filtersLabel;

    tagButton.hidden = !tag;
    tagButton.textContent = tag ? `Remove tag: ${tag}` : '';
    reset.hidden = !query.value && !category && !type.value && !tag && sort.value === 'original';
    list.hidden = visible === 0;
    noResults.hidden = visible !== 0;
    if (persist) writeAddress();
  }

  function clear(persist = true) {
    form.reset();
    category = '';
    tag = '';
    update(false, persist);
  }

  // Draw attention to one entry, restarting the highlight if it is picked again.
  function highlight({ element }) {
    element.classList.remove('is-picked');
    void element.offsetWidth;
    element.classList.add('is-picked');
  }

  form.addEventListener('input', () => update());
  form.addEventListener('submit', event => event.preventDefault());

  for (const chip of chips) {
    chip.addEventListener('click', () => {
      category = chip.dataset.category === category ? '' : chip.dataset.category;
      update();
    });
  }

  list.addEventListener('click', event => {
    const button = event.target.closest('.tag');
    if (!button) return;
    tag = button.dataset.tag === tag ? '' : button.dataset.tag;
    update();
    if (button.closest('.entry').hidden) (tag ? tagButton : query).focus();
  });

  tagButton.addEventListener('click', () => {
    tag = '';
    update();
    query.focus();
  });

  reset.addEventListener('click', () => {
    clear();
    query.focus();
  });

  byId('random-find').addEventListener('click', () => {
    let pool = entries.filter(entry => entry.matches);
    if (!pool.length) {
      clear();
      pool = entries;
    }
    if (pool.length > 1) pool = pool.filter(entry => entry !== lastPick);
    lastPick = pool[Math.floor(Math.random() * pool.length)];
    reveal(lastPick);
    writeAddress();
    lastPick.element.scrollIntoView({ block: 'center' });
    lastPick.link.focus({ preventScroll: true });
    highlight(lastPick);
  });

  toggleFilters.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    toggleFilters.setAttribute('aria-expanded', String(open));
  });

  for (const pager of pagers) {
    pager.addEventListener('click', event => {
      const button = event.target.closest('button[data-page]');
      if (!button || button.disabled) return;
      const label = button.getAttribute('aria-label');
      goToPage(Number(button.dataset.page));
      // The list scrolls to its start, so move focus to the visible top pager.
      const topPager = pagers[0];
      (topPager.querySelector(`[aria-label="${label}"]:not(:disabled)`) ?? topPager.querySelector('[aria-current="page"]'))
        ?.focus({ preventScroll: true });
    });
  }

  // A spine always leads somewhere, even if its entry is not on the page yet.
  for (const entry of entries) {
    entry.spine.firstElementChild.addEventListener('click', event => {
      if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      reveal(entry);
      highlight(entry);
      // Native fragment navigation records history and focuses the entry.
      if (addressedEntry() === entry) writeAddress();
    });
  }

  // The same for a shared link, or the Back button.
  function revealAddressed() {
    const entry = addressedEntry();
    if (!entry) return;
    reveal(entry);
    writeAddress();
    entry.element.scrollIntoView();
  }
  window.addEventListener('popstate', () => {
    if (location.search === knownSearch) return;
    readAddress();
    update(true, false);
    if (panel.hidden && (category || type.value || sort.value !== 'original')) toggleFilters.click();
    revealAddressed();
    writeAddress();
  });
  window.addEventListener('hashchange', revealAddressed);

  // The shelf scrolls sideways once it is full; offer buttons only then.
  function updateSteps() {
    const spare = shelf.scrollWidth - shelf.clientWidth;
    steps.hidden = spare <= 1;
    const [newer, older] = steps.children;
    newer.disabled = shelf.scrollLeft <= 1;
    older.disabled = shelf.scrollLeft >= spare - 1;
  }
  for (const button of steps.children) {
    button.addEventListener('click', () => {
      shelf.scrollBy({ left: Number(button.dataset.step) * shelf.clientWidth * 0.8 });
    });
  }
  // Turn the mouse wheel into sideways movement while the pointer is over the shelf.
  let goal;
  let settle;
  shelf.addEventListener('wheel', event => {
    // Leave zooming, and sideways or Shift scrolling, to the browser.
    if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const end = shelf.scrollWidth - shelf.clientWidth;
    // When every book fits there is nothing to scroll, so the page scrolls as usual.
    if (end < 1) return;
    // Hand the wheel back to the page at either end.
    if ((shelf.scrollLeft <= 1 && event.deltaY < 0) ||
        (shelf.scrollLeft >= end - 1 && event.deltaY > 0)) return;
    event.preventDefault();
    const unit = [1, 40, shelf.clientWidth][event.deltaMode] ?? 1;
    const from = goal ?? shelf.scrollLeft;
    const to = Math.max(0, Math.min(end, from + event.deltaY * unit));
    // Remember where we are heading so quick notches add up during the glide.
    goal = to;
    if (Math.abs(to - shelf.scrollLeft) >= 1) shelf.scrollTo({ left: to });
    clearTimeout(settle);
    settle = setTimeout(() => { goal = undefined; }, 200);
  }, { passive: false });
  shelf.addEventListener('scroll', updateSteps, { passive: true });
  window.addEventListener('resize', updateSteps);

  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === '/' && !event.target.isContentEditable && !event.target.closest('input, select, textarea')) {
      event.preventDefault();
      query.focus();
    } else if (event.key === 'Escape' && event.target === query) {
      query.value = '';
      update();
    }
  });

  readAddress();
  form.hidden = false;
  update(true, false);
  // If the address brought filters or a sort order with it, show them.
  if (category || type.value || sort.value !== 'original') toggleFilters.click();
  revealAddressed();
  writeAddress();
  for (const button of tags) button.disabled = false;
  updateSteps();
})();
