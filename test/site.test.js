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

const metadataDot = '<span class="metadata-dot" aria-hidden="true">·</span>&nbsp;';

test('empty collection has a readable page without an empty list or scripts', () => {
  const html = renderMarkdown('## Collection\n\nThe collection is empty for now.');
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<link rel="stylesheet" href="\.\/style\.css">/);
  assert.match(html, /<h1>Findfolio<\/h1>/);
  assert.match(html, /<h2>Collection<\/h2>/);
  assert.match(html, /0 resources/);
  assert.match(html, /No finds yet/);
  assert.doesNotMatch(html, /<(ol|li|script|form)\b|href="#top"/);
});

test('fixture renders in source order with optional fields and inline Markdown', async () => {
  const source = await readFile(new URL('fixtures/collection.md', import.meta.url), 'utf8');
  const html = renderMarkdown(source);
  const entries = [...html.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map(match => match[1]);
  assert.match(html, /<script defer src="\.\/collection\.js"><\/script>/);
  assert.match(html, /<form\b[^>]+role="search"[^>]+ hidden>/);
  assert.match(html, /<button id="toggle-filters" type="button" aria-expanded="false" aria-controls="collection-filters">Filters<\/button>/);
  assert.match(html, /<div id="collection-filters" class="filter-row" hidden>/);
  assert.match(html, /<button id="reset-collection" type="button" hidden>Reset<\/button>/);
  assert.match(html, /<div id="no-results" class="empty" hidden>/);
  assert.match(html, /<span id="result-count" role="status">6 resources<\/span>/);
  assert.match(html, /<li data-category="Browser customization" data-type="Browser extension" data-tags="new tab,shortcuts,themes">/);
  assert.equal(entries.length, 6);
  assert.match(entries[0], /href="https:\/\/github\.com\/xtditom\/YourDynamicDashboard">YourDynamicDashboard<\/a><\/h3>\s+<p>/);
  assert.match(entries[0], /<a href="https:\/\/ditom\.me\/ydd\/">project page<\/a>/);
  assert.match(entries[0], /<\/p>\s+<dl class="metadata"><div><dt>Host<\/dt><dd>github\.com/);
  assert.ok(entries[0].includes(`<dt>Type</dt><dd>${metadataDot}Browser extension</dd>`));
  assert.ok(entries[0].includes(`<dt>Category</dt><dd>${metadataDot}Browser customization</dd>`));
  assert.ok(entries[0].includes(`<dt>Tags</dt><dd>${metadataDot}new tab, shortcuts, themes</dd>`));
  assert.match(entries[1], /Margin &amp; Measure/);
  assert.match(entries[1], /<code>65ch<\/code>/);
  assert.match(entries[2], /href="https:\/\/github\.com\/multica-ai\/andrej-karpathy-skills">Karpathy-Inspired Claude Code Guidelines/);
  assert.match(entries[2], /<code>CLAUDE\.md<\/code>/);
  assert.match(entries[3], /How to Read a Street/);
  assert.match(entries[3], /<em>old shop signs<\/em>/);
  assert.match(entries[4], /href="https:\/\/github\.com\/morluto\/rea">REA: Reverse Engineer Anything/);
  assert.match(entries[5], /A Field Guide to the Lettering on Painted Boats and Other Working Vessels/);
  assert.equal(entries[5].match(/<p>/g).length, 2);
  assert.doesNotMatch(entries.join(''), /class="number"|↗/);
  assert.equal(html.match(/<script\b/g).length, 1);
  assert.doesNotMatch(html, /<(img|iframe|svg)\b|undefined|null/);
});

test('renders a title-only entry with its host and no optional fields', () => {
  const html = renderMarkdown('## Collection\n\n### [Sample](https://sample.example/)');
  const entry = html.match(/<li>([\s\S]*?)<\/li>/)[1];
  assert.match(entry, /<dl class="metadata"><div><dt>Host<\/dt><dd>sample\.example<\/dd><\/div><\/dl>/);
  assert.doesNotMatch(entry, /<p>|metadata-dot/);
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
  assert.ok(html.includes(`<dd>${metadataDot}&lt;b&gt;</dd>`));
  assert.ok(html.includes(`<dd>${metadataDot}R&amp;D</dd>`));
  assert.ok(html.includes(`<dd>${metadataDot}&lt;tag&gt;</dd>`));
  assert.match(html, /data-category="R&amp;D" data-type="&lt;b&gt;" data-tags="&lt;tag&gt;"/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<code>&lt;b&gt;<\/code> and a &amp; b/);
  assert.match(html, /<strong>Formatting<\/strong> followed by a hard break\.<br>Continued/);
  assert.match(html, /href="https:\/\/link\.example\/\?q=&quot;quoted&quot;&amp;b=1"/);
  assert.equal(html.match(/<script\b/g).length, 1);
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
