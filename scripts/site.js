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

function renderMetadata(host, { type, category, tags }) {
  const fields = [['Host', host]];
  if (type) fields.push(['Type', type]);
  if (category) fields.push(['Category', category]);
  if (tags?.length) fields.push(['Tags', tags.join(', ')]);

  const separator = '<span class="metadata-dot" aria-hidden="true">·</span>&nbsp;';
  return `<dl class="metadata">${fields.map(([label, value], index) =>
    `<div><dt>${label}</dt><dd>${index ? separator : ''}${escapeHtml(value)}</dd></div>`
  ).join(' ')}</dl>`;
}

function renderResource(resource) {
  const { title, url, notes, category, type, tags } = resource;
  const destination = parseResourceUrl(url);
  if (!destination) throw new Error('Invalid resource URL.');
  const paragraphs = notes ? fromMarkdown(notes).children.map(renderNote).join('\n        ') : '';

  const metadata = [
    ['category', category],
    ['type', type],
    ['tags', tags?.join(',')],
  ].filter(([, value]) => value).map(([field, value]) => ` data-${field}="${escapeHtml(value)}"`).join('');

  return `<li${metadata}>
        <h3><a href="${escapeHtml(url)}">${escapeHtml(title)}</a></h3>
        ${paragraphs ? paragraphs + '\n        ' : ''}${renderMetadata(destination.host, resource)}
      </li>`;
}

const controls = `<form id="collection-controls" class="collection-controls" role="search" aria-label="Collection" hidden>
      <div class="search-row">
        <label for="resource-query">Search resources
          <input id="resource-query" type="search" autocomplete="off">
        </label>
        <button id="toggle-filters" type="button" aria-expanded="false" aria-controls="collection-filters">Filters</button>
      </div>
      <div id="collection-filters" class="filter-row" hidden>
        <label for="filter-category">Category
          <select id="filter-category"><option value="">All categories</option></select>
        </label>
        <label for="filter-type">Type
          <select id="filter-type"><option value="">All types</option></select>
        </label>
        <label for="filter-tag">Tag
          <select id="filter-tag"><option value="">All tags</option></select>
        </label>
        <label for="resource-sort">Sort
          <select id="resource-sort">
            <option value="original">README order</option>
            <option value="asc">Title A–Z</option>
            <option value="desc">Title Z–A</option>
          </select>
        </label>
      </div>
      <button id="reset-collection" type="button" hidden>Reset</button>
    </form>`;

export function renderSite(resources) {
  const count = resources.length;
  const collection = count
    ? `${controls}
    <ol id="resources" role="list">
      ${resources.map(renderResource).join('\n      ')}
    </ol>
    <div id="no-results" class="empty" hidden>
      <p>No matching resources.</p>
      <p>Try a shorter search, clear a filter, or reset the collection.</p>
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
  <meta name="description" content="Findfolio is a personal collection of websites, tools, videos, and articles saved by @xtditom.">
  <title>Findfolio — Things I’ve found worth keeping</title>
  <link rel="stylesheet" href="./style.css">
  ${count ? '<script defer src="./collection.js"></script>' : ''}
</head>
<body id="top">
  <header>
    <div class="line">
      <h1>Findfolio</h1>
      <p>by <a href="https://github.com/xtditom">@xtditom</a></p>
    </div>
    <p>Things I’ve found worth keeping.</p>
  </header>
  <main>
    <div class="line section-heading">
      <h2>Collection</h2>
      <span id="result-count" role="status">${count} ${count === 1 ? 'resource' : 'resources'}</span>
    </div>
    ${collection}
  </main>
  <footer class="line">
    <a href="https://github.com/xtditom/findfolio#collection">View on GitHub<span aria-hidden="true"> ↗</span></a>
    ${count ? '<a href="#top">Back to top<span aria-hidden="true"> ↑</span></a>' : ''}
  </footer>
</body>
</html>
`;
}
