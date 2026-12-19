import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseCollection } from '../scripts/collection.js';
import { renderSite } from '../scripts/site.js';

function renderMarkdown(markdown) {
  const { resources, diagnostics } = parseCollection(markdown);
  assert.deepEqual(diagnostics, []);
  return renderSite(resources);
}

test('empty collection has a readable page without an empty shelf or catalogue controls', () => {
  const html = renderMarkdown('## Collection\n\nThe collection is empty for now.');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="stylesheet" href="\.\/style\.css">/);
  assert.match(html, /<link rel="icon" href="\.\/assets\/findfolio-icon\.svg" type="image\/svg\+xml">/);
  assert.match(html, /<script src="\.\/theme\.js"><\/script>/);
  assert.match(html, /<h1>Findfolio<\/h1>/);
  assert.match(html, /<h2 class="visually-hidden">Collection<\/h2>/);
  assert.match(html, /No finds yet/);
  assert.doesNotMatch(html, /<(ol|li|form)\b|src="\.\/collection\.js"/);
});

test('fixture renders newest first on the shelf and in the catalogue, with generated filters and notes', async () => {
  const source = await readFile(new URL('fixtures/collection.md', import.meta.url), 'utf8');
  const html = renderMarkdown(source);
  const entries = [...html.matchAll(/<li id="find-[^"]+" class="entry [^"]+"[^>]*>([\s\S]*?)(?=<li id="find-|<\/ol>)/g)]
    .map(match => match[1]);
  assert.match(html, /<script defer src="\.\/collection\.js"><\/script>/);
  assert.match(html, /<form\b[^>]+role="search"[^>]+ hidden>/);
  assert.match(html, /<button id="toggle-filters" type="button" class="button quiet" aria-expanded="false" aria-controls="collection-filters">Filters<\/button>/);
  assert.match(html, /<div id="collection-filters" class="filters" hidden>/);
  assert.match(html, /<button id="reset-collection" type="button" class="text-button" hidden>Clear filters<\/button>/);
  assert.match(html, /<div id="no-results" class="empty" hidden>/);
  assert.match(html, /<p id="result-count" role="status">6 finds<\/p>/);
  assert.match(html, /data-category="Browser customization" data-type="Browser extension" data-tags="new tab,shortcuts,themes">/);
  assert.match(html, /data-category="browser customization" aria-pressed="false">Browser customization <span>1<\/span>/);
  assert.match(html, /<option value="browser extension">Browser extension<\/option>/);
  assert.deepEqual([...html.matchAll(/data-spine="([^"]+)"/g)].map(match => match[1]),
    [...html.matchAll(/id="(find-[^"]+)" class="entry /g)].map(match => match[1]));
  assert.equal(entries.length, 6);
  assert.match(entries[0], /A Field Guide to the Lettering on Painted Boats and Other Working Vessels/);
  assert.equal(entries[0].match(/<p>/g).length, 2);
  assert.match(entries[1], /href="https:\/\/github\.com\/morluto\/rea">REA: Reverse Engineer Anything/);
  assert.match(entries[2], /How to Read a Street/);
  assert.match(entries[2], /<em>old shop signs<\/em>/);
  assert.match(entries[3], /href="https:\/\/github\.com\/multica-ai\/andrej-karpathy-skills">Karpathy-Inspired Claude Code Guidelines/);
  assert.match(entries[3], /<code>CLAUDE\.md<\/code>/);
  assert.match(entries[4], /Margin &amp; Measure/);
  assert.match(entries[4], /<code>65ch<\/code>/);
  assert.match(entries[5], /href="https:\/\/github\.com\/xtditom\/YourDynamicDashboard">YourDynamicDashboard/);
  assert.match(entries[5], /<a href="https:\/\/ditom\.me\/ydd\/">project page<\/a>/);
  assert.match(entries[5], /<p class="host">github\.com<\/p>/);
  assert.match(entries[5], /data-tag="new tab" aria-pressed="false" disabled>new tab<\/button>/);
  assert.equal(html.match(/<script\b/g).length, 2);
  assert.doesNotMatch(html, /<(img|iframe)\b|undefined|null/);
});

test('renders a title-only entry with its host and no optional fields', () => {
  const html = renderMarkdown('## Collection\n\n### [Sample](https://sample.example/)');
  const entry = html.match(/<li id="find-sample"[^>]*>([\s\S]*?)<\/li>/)[1];
  assert.match(entry, /<p class="host">sample\.example<\/p>/);
  assert.doesNotMatch(entry, /class="(?:notes|details|category|type|tags)"/);
});

test('generates distinct title fragments and groups equivalent category and type labels', () => {
  const html = renderSite([
    { title: 'Café', url: 'https://a.example/', category: 'Code', type: 'Tool' },
    { title: 'Cafe', url: 'https://b.example/', category: 'CODE', type: 'TOOL' },
    { title: 'বাংলা', url: 'https://c.example/' },
  ]);
  assert.match(html, /href="#find-cafe-2"/);
  assert.match(html, /id="find-cafe-2"/);
  assert.match(html, new RegExp(`href="#find-${encodeURIComponent('বাংলা')}"`));
  assert.match(html, /id="find-বাংলা"/);
  assert.match(html, /data-category="code" aria-pressed="false">Code <span>2<\/span>/);
  assert.equal(html.match(/<option value="tool">/g).length, 1);
});

test('escapes Markdown values and renders HTML, image alt text and code inertly', () => {
  const html = renderMarkdown([
    '## Collection',
    '',
    '### [&lt;Title&gt; "quoted"](https://title.example/?q=&quot;test&quot;)',
    '',
    '- **Type:** &lt;b&gt;',
    '- **Category:** R&amp;D',
    '- **Tags:** &lt;tag&gt;',
    '',
    'Note <script>alert(1)</script> with `<b>` and ![a &amp; b](https://image.example/a).',
    '**Formatting** followed by a hard break.  ',
    'Continued on the next line.',
    '',
    'Use [this](https://link.example/?q=&quot;quoted&quot;&amp;b=1).',
  ].join('\n'));
  assert.match(html, /href="https:\/\/title\.example\/\?q=&quot;test&quot;">&lt;Title&gt; &quot;quoted&quot;/);
  assert.match(html, /<p class="type">&lt;b&gt;<\/p>/);
  assert.match(html, /<p class="category">R&amp;D<\/p>/);
  assert.match(html, /data-tag="&lt;tag&gt;" aria-pressed="false" disabled>&lt;tag&gt;<\/button>/);
  assert.match(html, /data-category="R&amp;D" data-type="&lt;b&gt;" data-tags="&lt;tag&gt;"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<code>&lt;b&gt;<\/code> and a &amp; b/);
  assert.match(html, /<strong>Formatting<\/strong> followed by a hard break\.<br>Continued/);
  assert.match(html, /href="https:\/\/link\.example\/\?q=&quot;quoted&quot;&amp;b=1"/);
  assert.equal(html.match(/<script\b/g).length, 2);
  assert.doesNotMatch(html, /<img|<b>|image\.example/);
});

test('links only absolute HTTP(S) destinations without credentials', () => {
  const destinations = [
    'java&#x73;cript:alert(1)', 'data:text/html,bad', '/relative', '//other.example/',
    'https://person:secret@other.example/', 'https://other.example/%zz', 'mailto:a@b.example',
  ];
  for (const url of destinations) {
    const html = renderMarkdown(`## Collection\n\n### [Notes](https://notes.example/)\n\n[*Label*](${url})`);
    assert.match(html, /<p><em>Label<\/em><\/p>/);
  }
  assert.throws(() => renderSite([{ title: 'Invalid', url: 'data:text/html,bad' }]), /Invalid resource URL/);
});
