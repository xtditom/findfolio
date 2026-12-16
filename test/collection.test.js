import assert from 'node:assert/strict';
import test from 'node:test';
import { parseCollection } from '../scripts/collection.js';

function collection(body) {
  return `# Findfolio\n\n## Collection\n\n${body}\n`;
}

test('extracts ordered entries, decodes links, and preserves note Markdown', () => {
  const notes = [
    'A note with **emphasis** and a [link](https://notes.example/).  ',
    'This line follows a Markdown hard break.',
    '',
    'Another paragraph with `code`.',
  ].join('\n');
  const input = collection([
    String.raw`### [Sample \[Z\] &amp; Co](<https://z.example/a(b)?first=1&amp;second=2#top>)`,
    '',
    '- **Category:** Design',
    '- **Tags:** color,  typography',
    '- **Type:** Article',
    '',
    notes,
    '',
    '### [Sample A](http://a.example/)',
  ].join('\n'));
  const result = parseCollection(input);

  assert.deepEqual(result, {
    resources: [
      {
        title: 'Sample [Z] & Co',
        url: 'https://z.example/a(b)?first=1&second=2#top',
        category: 'Design',
        tags: ['color', 'typography'],
        type: 'Article',
        notes,
      },
      { title: 'Sample A', url: 'http://a.example/' },
    ],
    diagnostics: [],
  });
  assert.deepEqual(parseCollection('\uFEFF' + input.replaceAll('\n', '\r\n')), result);
});

test('supports metadata and notes independently', () => {
  const input = collection([
    '### [Sample notes](https://notes.example/)',
    '',
    'Just a note.',
    '',
    '### [Sample tagged](https://tagged.example/)',
    '',
    '- **Tags:** design',
  ].join('\n'));
  assert.deepEqual(parseCollection(input), {
    resources: [
      { title: 'Sample notes', url: 'https://notes.example/', notes: 'Just a note.' },
      { title: 'Sample tagged', url: 'https://tagged.example/', tags: ['design'] },
    ],
    diagnostics: [],
  });
});

test('accepts a blank section and the documented empty notice', () => {
  for (const body of ['', 'The collection is empty for now.']) {
    const input = collection(body) + '\n## Project notes\n\n### Unrelated heading\n';
    assert.deepEqual(parseCollection(input), { resources: [], diagnostics: [] });
  }
});

test('requires a unique top-level Collection heading', () => {
  const missing = parseCollection('# Findfolio\n\n> ## Collection\n');
  assert.deepEqual(missing.diagnostics, [
    { line: 1, column: 1, message: 'Missing top-level ## Collection heading.' },
  ]);

  const repeated = parseCollection(collection('') + '## Collection\n');
  assert.equal(repeated.diagnostics.length, 1);
  assert.equal(repeated.diagnostics[0].line, 6);
  assert.match(repeated.diagnostics[0].message, /Duplicate.*line 3/);
});

test('ignores unrelated sections, fenced examples, and quoted headings', () => {
  const input = [
    '# Findfolio',
    '',
    '```markdown',
    '## Collection',
    '### [Sample fenced](https://fenced.example/)',
    '```',
    '',
    '> ## Collection',
    '> ### [Sample quoted](https://quoted.example/)',
    '',
    '### Before the collection',
    '',
    '## Collection',
    '',
    '### [Sample kept](https://kept.example/)',
    '',
    '## Project notes',
    '',
    '### [Sample duplicate outside](https://kept.example/)',
    '',
    '### Malformed outside',
  ].join('\n');
  assert.deepEqual(parseCollection(input), {
    resources: [{ title: 'Sample kept', url: 'https://kept.example/' }],
    diagnostics: [],
  });
  assert.deepEqual(parseCollection(input.replace('## Project notes', '# Project notes')), parseCollection(input));
});

test('reports malformed headings and blocks with source locations', () => {
  const input = collection([
    'The collection is empty for now.',
    '',
    '### [Sample formatted *title*](https://format.example/)',
    '',
    '### <https://autolink.example/>',
    '',
    '### [Sample reference][sample]',
    '',
    '### [Sample missing destination]',
    '',
    '### [Sample valid](https://valid.example/)',
    '',
    '#### Unexpected subheading',
    '',
    '> ### [Sample quoted](https://quoted.example/)',
  ].join('\n')) + '\n## Examples\n\n[sample]: https://reference.example/\n';
  const { resources, diagnostics } = parseCollection(input);

  assert.deepEqual(resources, []);
  assert.deepEqual(diagnostics.map(({ line, column }) => [line, column]), [
    [5, 1], [7, 1], [9, 1], [11, 1], [13, 1], [17, 1], [19, 1],
  ]);
  assert.match(diagnostics[0].message, /Remove the empty-collection notice/);
  for (const diagnostic of diagnostics.slice(1, 5)) assert.match(diagnostic.message, /inline Markdown link/);
  for (const diagnostic of diagnostics.slice(5)) assert.match(diagnostic.message, /note paragraph/);
});

test('rejects malformed metadata and lists after notes', () => {
  const cases = [
    ['1. **Type:** Article', /unordered list/],
    ['- **Type**: Article', /Expected \*\*Type:/],
    ['- **Unknown:** Value', /Expected \*\*Type:/],
    ['- **Type:** Article\n- **Type:** Website', /Repeated.*type/],
    ['- **Type:**', /plain-text value/],
    ['- **Category:** *Design*', /plain-text value/],
    ['- **Tags:** design, , typography', /nonempty lowercase/],
    ['- **Tags:** Design', /nonempty lowercase/],
    ['- **Type:** Article\n  - Nested item', /must contain one label/],
    ['Notes first.\n\n- **Type:** Article', /Expected a note paragraph/],
  ];

  for (const [body, expected] of cases) {
    const { diagnostics } = parseCollection(collection(`### [Sample](https://sample.example/)\n\n${body}`));
    assert.equal(diagnostics.length, 1, body);
    assert.match(diagnostics[0].message, expected, body);
    assert.ok(diagnostics[0].line >= 7, body);
  }
});

test('rejects invalid and unsupported URLs without printing them', () => {
  const invalid = [
    '', '/relative', '//sample.example/', 'mailto:sample@example.com',
    'https:sample.example', 'https:///sample.example', 'https://?query',
    'https://sample.example:99999/', 'https://sample.example/bad%zz',
    '<https://sample.example/has space>', 'https://name:secret@sample.example/',
  ];
  for (const url of invalid) {
    const { diagnostics } = parseCollection(collection(`### [Sample](${url})`));
    assert.equal(diagnostics.length, 1, url);
    assert.equal(diagnostics[0].line, 5, url);
    assert.equal(diagnostics[0].column, 5, url);
    assert.equal(diagnostics[0].message, 'Expected a valid absolute HTTP or HTTPS URL without credentials.');
  }
});

test('detects exact and normalized duplicates and gives the first entry line', () => {
  const input = collection([
    '### [Sample original](HTTPS://Sample.Example:443)',
    '',
    '### [Sample equivalent](https://sample.example/)',
    '',
    '### [Sample exact](HTTPS://Sample.Example:443)',
    '',
    '### [Sample fragment](https://sample.example/#other)',
    '',
    '### [Sample query](https://sample.example/?view=other)',
  ].join('\n'));
  const { diagnostics, resources } = parseCollection(input);

  assert.deepEqual(resources, []);
  assert.equal(parseCollection(collection('### [Sample original](HTTPS://Sample.Example:443)')).resources[0].url,
    'HTTPS://Sample.Example:443');
  assert.deepEqual(diagnostics, [7, 9].map((line) => ({
    line, column: 5, message: 'Duplicate resource URL. The first entry is on line 5.',
  })));
});

test('does not extract headings nested in code blocks or quotes inside the collection', () => {
  const input = collection([
    '```markdown',
    '### [Sample fenced](https://fenced.example/)',
    '```',
    '',
    '> ### [Sample quoted](https://quoted.example/)',
  ].join('\n'));
  const { diagnostics, resources } = parseCollection(input);
  assert.deepEqual(resources, []);
  assert.deepEqual(diagnostics.map(({ line }) => line), [5, 9]);
});
