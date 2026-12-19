import { fromMarkdown } from 'mdast-util-from-markdown';
import { parseResourceUrl } from './collection.js';

function escapeHtml(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;');
}

// Only emit known elements. Markdown HTML is text, and images never load.
function renderNote(node) {
  const children = () => node.children.map(renderNote).join('');
  switch (node.type) {
    case 'paragraph': return `<p>${children()}</p>`;
    case 'emphasis': return `<em>${children()}</em>`;
    case 'strong': return `<strong>${children()}</strong>`;
    case 'inlineCode': return `<code>${escapeHtml(node.value)}</code>`;
    case 'break': return '<br>';
    case 'link': {
      const label = children();
      if (!label.trim() || !parseResourceUrl(node.url)) return label;
      return `<a href="${escapeHtml(node.url)}">${label}</a>`;
    }
    case 'image': return escapeHtml(node.alt ?? '');
    case 'html':
    case 'text': return escapeHtml(node.value);
    default: return '';
  }
}

const normalize = text => text.normalize('NFC').toLowerCase();
const collator = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
// The reference's silhouette is a repeating sequence of shelf positions.
const spineHeights = [226, 249, 240, 269, 269, 233, 234, 269, 213, 266, 330, 247, 261, 256];

function catalogue(resources) {
  const categories = new Map();
  const types = new Map();
  const ids = new Set();
  const entries = resources.map(resource => {
    const { title, url, category, type } = resource;
    const destination = parseResourceUrl(url);
    if (!destination) throw new Error('Invalid resource URL.');

    const slug = title.normalize('NFKD').toLowerCase()
      .replace(/(\p{Script=Latin})\p{Mark}+/gu, '$1').normalize('NFC')
      .replace(/[^\p{Letter}\p{Mark}\p{Number}]+/gu, '-').replace(/^-|-$/g, '') || 'entry';
    const base = `find-${slug}`;
    let id = base;
    for (let suffix = 2; ids.has(id); suffix++) id = `${base}-${suffix}`;
    ids.add(id);

    let shade = 'shade-none';
    if (category) {
      const key = normalize(category);
      if (!categories.has(key)) {
        categories.set(key, { label: category, shade: `shade-${categories.size % 10}`, count: 0 });
      }
      const group = categories.get(key);
      group.count++;
      shade = group.shade;
    }
    if (type && !types.has(normalize(type))) types.set(normalize(type), type);
    return { ...resource, id, shade, host: destination.host };
  });
  return { entries: entries.reverse(), categories, types };
}

function renderShelf(entries) {
  if (!entries.length) return '';
  const spines = entries.map(({ id, shade, title }, index) => {
    const height = spineHeights[index % spineHeights.length];
    return `<li class="${shade}" data-spine="${escapeHtml(id)}" style="--height:${height};--thickness:4">
          <a href="#${encodeURIComponent(id)}" title="${escapeHtml(title)}"><span>${escapeHtml(title)}</span></a>
        </li>`;
  });
  return `
      <nav class="shelf" aria-label="Shelf">
        <span id="outside-filters" hidden>Outside the current filters. Opens this find.</span>
        <ul role="list">
        ${spines.join('\n        ')}
        </ul>
        <div class="shelf-steps" hidden>
          <button type="button" data-step="-1">Newer</button>
          <button type="button" data-step="1">Older</button>
        </div>
      </nav>`;
}

function renderResource({ title, url, notes, category, type, tags, id, shade, host }) {
  const paragraphs = notes ? fromMarkdown(notes).children.map(renderNote).join('\n          ') : '';
  const metadata = [
    ['category', category],
    ['type', type],
    ['tags', tags?.join(',')],
  ].filter(([, value]) => value).map(([field, value]) => ` data-${field}="${escapeHtml(value)}"`).join('');
  const details = [
    category && `<p class="category">${escapeHtml(category)}</p>`,
    type && `<p class="type">${escapeHtml(type)}</p>`,
    tags?.length && `<ul class="tags" role="list" aria-label="Tags">${tags.map(tag =>
      `<li><button type="button" class="tag" data-tag="${escapeHtml(normalize(tag))}" aria-pressed="false" disabled>${escapeHtml(tag)}</button></li>`
    ).join('')}</ul>`,
  ].filter(Boolean);
  return `<li id="${escapeHtml(id)}" class="entry ${shade}" tabindex="-1"${metadata}>
        <div class="entry-head">
          <h3><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></h3>
          <p class="host">${escapeHtml(host)}</p>
        </div>${paragraphs ? `
        <div class="notes">
          ${paragraphs}
        </div>` : ''}${details.length ? `
        <div class="details">
          ${details.join('\n          ')}
        </div>` : ''}
      </li>`;
}

function renderControls(count, categories, types) {
  const options = [...types].sort((a, b) => collator.compare(a[1], b[1])).map(([key, label]) =>
    `<option value="${escapeHtml(key)}">${escapeHtml(label)}</option>`
  );
  const chips = [...categories].sort((a, b) => b[1].count - a[1].count).map(([key, group]) =>
    `<button type="button" class="chip ${group.shade}" data-category="${escapeHtml(key)}" aria-pressed="false">${escapeHtml(group.label)} <span>${group.count}</span></button>`
  );
  return `<form id="collection-controls" class="controls" role="search" aria-label="Collection" hidden>
      <div class="control-row">
        <label class="search">
          <span class="visually-hidden">Search finds</span>
          <input id="resource-query" type="search" placeholder="Search names, notes, tags" autocomplete="off" aria-keyshortcuts="/">
          <kbd aria-hidden="true">/</kbd>
        </label>
        <button id="toggle-filters" type="button" class="button quiet" aria-expanded="false" aria-controls="collection-filters">Filters</button>
        <button id="random-find" type="button" class="button">Pick one for me</button>
      </div>
      <div id="collection-filters" class="filters" hidden>
        <div class="filter-selects">
          <div>
            <label class="field-name" for="filter-type">Type</label>
            <select id="filter-type"${options.length ? '' : ' disabled'}><option value="">All types</option>${options.join('')}</select>
          </div>
          <div>
            <label class="field-name" for="resource-sort">Sort by</label>
            <select id="resource-sort">
              <option value="original">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="asc">Name, A to Z</option>
              <option value="desc">Name, Z to A</option>
            </select>
          </div>
        </div>
        <div id="category-chips" class="chips" role="group" aria-label="Category">
          <button type="button" class="chip shade-all" data-category="" aria-pressed="true">Everything <span>${count}</span></button>${chips.length ? '\n          ' + chips.join('\n          ') : ''}
        </div>
      </div>
      <div class="status-row">
        <p id="result-count" role="status">${count} ${count === 1 ? 'find' : 'finds'}</p>
        <button id="active-tag" type="button" class="text-button" hidden></button>
        <button id="reset-collection" type="button" class="text-button" hidden>Clear filters</button>
      </div>
    </form>`;
}

export function renderSite(resources) {
  const { entries, categories, types } = catalogue(resources);
  const collection = entries.length
    ? `${renderControls(entries.length, categories, types)}
    <nav class="pager" data-position="top" aria-label="Pages, top" hidden></nav>
    <ol id="resources" role="list">
      ${entries.map(renderResource).join('\n      ')}
    </ol>
    <nav class="pager" data-position="bottom" aria-label="Pages, bottom" hidden></nav>
    <div id="no-results" class="empty" hidden>
      <p>Nothing on the shelf matches.</p>
      <p>Try a shorter search or clear the filters.</p>
    </div>`
    : `<div class="empty">
      <p>No finds yet.</p>
      <p>I’ll add websites, tools, articles, and videos here as I find them.</p>
    </div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#e4e9f4" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#171f38" media="(prefers-color-scheme: dark)">
  <meta name="description" content="Findfolio is a personal collection of websites, tools, videos, and articles saved by @xtditom.">
  <title>Findfolio — Things I’ve found worth keeping</title>
  <link rel="icon" href="./assets/findfolio-icon.svg" type="image/svg+xml">
  <script src="./theme.js"></script>
  <link rel="stylesheet" href="./style.css">${entries.length ? '\n  <script defer src="./collection.js"></script>' : ''}
</head>
<body id="top">
  <a class="skip" href="#collection">Skip to the list</a>
  <header class="cabinet">
    <div class="wrap">
      <div class="topbar">
        <button id="theme-toggle" class="theme-toggle" type="button" hidden>
          <svg class="moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>
          <svg class="sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
          <span class="to-dark">Dark</span><span class="to-light">Light</span>
        </button>
      </div>
      <div class="masthead">
        <h1>Findfolio</h1>
        <p class="tagline">Things I’ve found worth keeping.</p>
        <p class="byline">Collected by <a href="https://github.com/xtditom">@xtditom</a></p>
      </div>${renderShelf(entries)}
    </div>
  </header>
  <main id="collection" class="wrap" tabindex="-1">
    <h2 class="visually-hidden">Collection</h2>
    ${collection}
  </main>
  <footer class="wrap">
    <a href="https://github.com/xtditom/findfolio#collection">View on GitHub</a>
    <a href="#top">Back to top</a>
  </footer>
</body>
</html>
`;
}
