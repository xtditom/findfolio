# Findfolio architecture and roadmap

## Decisions

- The `xtditom/findfolio` repository is the source of truth. The collection lives in the root `README.md` so it can be edited in place and browsed directly on GitHub.
- Resource titles, links, metadata, and notes are maintained once, in Markdown. The static build derives HTML and JSON from the same validated records.
- The collection grows at a personal pace. Metadata is optional, and categories, types, and tags can emerge as entries are added.
- The site runs locally as static files. `finds.ditom.me` is the planned address. Keep private notes, credentials, and private links out of the public collection.
- The README is the initial home for the collection. If browsing or editing it becomes awkward, move the entries to linked Markdown files and have the build read those files directly.

## Entry format

Use one top-level `## Collection` heading. The collection ends at the next top-level heading of level 1 or 2, or at the end of the file. Append new finds to the end of the collection. The bookshelf and catalogue show the last entries first by default, and `resources.json` keeps README order. Remove `The collection is empty for now.` when adding the first entry.

Each resource starts with `### [Title](https://colors.example/atlas)`. Use a single inline Markdown link with a plain-text title and an absolute `https://` or `http://` URL. Both the title and the URL come from this heading.

An entry can include one unordered metadata list directly below its heading. Leave out any field you don't need. Use these labels exactly, with the colon inside the bold text.

| Label | Value |
| --- | --- |
| `**Type:**` | One plain-text description of the format, such as `Article` or `Tool`. |
| `**Category:**` | One plain-text subject or broad grouping. |
| `**Tags:**` | One or more plain-text labels separated by commas. |

Use each field at most once. Keep type and category spelling consistent, and use lowercase tags. After the heading and any metadata, add optional notes as ordinary Markdown paragraphs. Use inline formatting and links as needed. The next resource heading starts a new entry.

The following fictional entries demonstrate the format. The second entry uses just the required heading.

```markdown
### [Sample Color Atlas](https://colors.example/atlas)

- **Type:** Website
- **Category:** Design
- **Tags:** color, typography

I kept this example as a reference for pairing colors with type.

### [Sample Field Notes](https://field-notes.example/)
```

## Build and preview locally

Use Node.js 22 or newer. Run these commands from the repository root.

```sh
npm ci
npm run validate
npm run build
npm test
npm run build:fixture
```

Open `dist/index.html` directly in a browser to view the collection. The separate fixture preview is available at `preview/index.html`. Neither page needs a local server.

| Command | Markdown input | Result |
| --- | --- | --- |
| `npm run validate` | `README.md` | Checks the collection without writing output. |
| `npm run generate` | `README.md` | Updates only `dist/resources.json`. Run the full build to refresh the page. |
| `npm run build` | `README.md` | Writes the HTML, JSON and local site assets to `dist/`. |
| `npm run build:fixture` | `test/fixtures/collection.md` | Writes the same files to `preview/` with three GitHub repositories and three fictional entries. |

Every command validates its input before writing anything. Validation errors include the file, line and column, set exit status 1 and leave the last build intact. No command edits the source or visits resource URLs. Both output directories are ignored by Git.

### Implementation decisions

- The only direct dependency is `mdast-util-from-markdown`, resolved to 2.1.0 in `package-lock.json`. It provides a CommonMark syntax tree with source locations for diagnostics and note extraction. The validator reads top-level blocks in that tree, so headings inside fences and blockquotes cannot become entries. File handling, URLs, and the test runner use Node's built-in APIs. [Markdown parser documentation](https://github.com/syntax-tree/mdast-util-from-markdown)
- The JSON is an array in README order. Each object has `title` and `url` strings. `type`, `category`, and `notes` are strings when present, and `tags` is an array of strings when present. Missing fields are omitted. Notes retain their Markdown with LF line endings. A blank section or the documented empty notice generates `[]`.
- Duplicate detection uses the serialized form of Node's parsed URL while JSON keeps the Markdown link destination. For example, host casing and default port spelling do not distinguish entries. Different query strings and fragments remain distinct. URLs must use HTTP or HTTPS with an explicit host and no embedded credentials. [Node.js URL documentation](https://nodejs.org/api/url.html#urlhref)
- The CLI prepares all output before writing. Each file is written to a temporary sibling and renamed into place. This protects individual files. An interrupted multi-file update can leave a mix of versions, so rerun the full build after an I/O error.

### Bookshelf and catalogue

`scripts/site.js` renders the supplied redesign from parsed Markdown. The masthead and horizontal bookshelf sit above the catalogue, which places the title, notes and metadata in three columns on desktop, two on tablet and one on narrow screens. The bookshelf repeats the reference’s spine-height pattern. Binding colors are assigned by the first appearance of each category in the README, and category chips are ordered by count. Spine links use title-based fragments, with numeric suffixes for collisions. Renaming a title can change its fragment.

The Archivo and Literata WOFF2 files are the original bytes embedded in the preview. The build copies them, their SIL Open Font Licenses and the supplied `assets/findfolio-icon.svg` into `dist/assets/`. Asset URLs are relative and the page loads no external fonts or dependencies. [Archivo license](https://github.com/google/fonts/blob/main/ofl/archivo/OFL.txt) · [Literata license](https://github.com/google/fonts/blob/main/ofl/literata/OFL.txt)

Notes are parsed independently with the same Markdown parser. The renderer emits paragraphs, emphasis, strong text, inline code, hard breaks and inline links. It escapes text and attribute values, shows raw HTML literally and uses only the alt text of images. A note link must pass the same absolute HTTP(S) check as a resource. Other destinations keep their label as text. Use inline links because reference definitions elsewhere in the README are unavailable to isolated notes.

### Catalogue controls

Each populated page loads `collection.js` as a relative, deferred classic script. It searches the title, destination URL, rendered notes and escaped metadata as case-insensitive substrings. Each search term must match the same entry. Category chips, type and tag selections can be combined. The shelf dims nonmatching spines while leaving them available as links. Title sorting rearranges both the shelf and catalogue, and pagination shows 12 matching finds at a time.

Search, filters, sort and the current page can be restored from the URL. A spine link can reveal a find off-page or clear conflicting filters to show it. Pick one for me draws from the current matches and falls back to the full collection when the result set is empty. The result count appears in a polite status region, and Clear filters restores the default state and focuses the search field. The shelf also supports touch scrolling, the wheel and Newer and Older buttons when it overflows.

Without JavaScript the full catalogue stays visible, shelf links work as ordinary fragments and the interactive controls stay hidden or disabled. With JavaScript, `theme.js` follows the system until the visitor chooses a theme. Storage is optional: the page remains usable when the browser blocks it. Motion follows the system’s reduced-motion setting.

### Verification

The redesign passed all 25 Node tests, collection validation, the production and fixture builds, and the Pages artifact check. The production JSON still contains the original 14 resources in README order. The asset test compares the original favicon and binary fonts to the generated bytes.

Edge matched the supplied HTML’s default layout measurements at 320, 390, 768, 1,024 and 1,440 CSS pixels in both themes. Default screenshots at 390 and 1,440 pixels matched exactly. Browser checks covered filtering, sorting, paging, random selection, link fragments, keyboard navigation, Back, theme persistence and the full fallback catalogue with JavaScript disabled. The build was also checked at a simulated GitHub Pages subpath and as a directly opened file. Mobile widths were emulated.

Phase 2 passed 11 automated tests on Node.js 24.22.3. Parser tests cover complete and minimal entries, empty collections, Markdown notes and ordering, source locations for malformed entries, invalid and duplicate URLs, and unrelated README sections. A CLI test checks that generation is repeatable, leaves its source intact, and preserves the previous artifact on validation failure. The actual README validated with zero resources and generated `[]`.

Phase 3 was checked on Windows with Node.js 24.22.3 and npm 11.19.1.

- A clean offline `npm ci` installed all 35 locked packages in a temporary checkout. The lockfile remained unchanged. Validation and the original 11 tests passed before implementation. All 16 tests passed afterward, including rendering, escaping, fixture isolation, repeatable builds and validation failure recovery.
- At the time, the README produced zero resources. The separate fixture covers partial metadata, inline formatting, multiple paragraphs and long titles. A renderer test covers a title-only entry.
- Headless Edge 159.0.4402.55 loaded local files offline with JavaScript disabled. The empty page, populated fixture and a temporary long-string case passed at 320, 390, 580, 768 and 1440 CSS pixels in both themes. No horizontal overflow or external page requests were observed. The lowest measured text contrast was 5.27 to 1 in light mode and 7.78 to 1 in dark mode.
- Browser checks covered heading and list structure, accessible resource link names and source order. At 390 and 1440 pixels, Tab reached links in order with visible focus and Enter activated the return link on the populated page. Desktop and mobile screenshots were inspected in both themes.

Browser checks ran separately from `npm test` using a temporary Playwright installation. To repeat the visual checks, open both local pages, disable JavaScript and switch the emulated system theme at the widths above. Check wrapping, tab through the links and confirm the network panel shows only local page assets. Mobile checks used emulation. Physical devices, other browser engines and screen readers remain untested.

The typography and spacing refinement passed all 16 tests and the same browser matrix. Checks confirmed that titles use the full column, notes precede metadata, the minimal entry shows only its host below the title, and long titles wrap without horizontal overflow. The resource JSON was identical before and after the refinement.

The wider layout passed validation, JSON generation, both builds and all 16 tests. The stylesheet supplies the new layout, and both builds produced the same resource JSON as before.

- Edge 159.0.4402.55 rendered the populated fixture in both themes, offline and with JavaScript disabled. The fixture used two columns at 960, 1,024, 1,200 and 1,440 CSS pixels and one column at 320, 390, 768, 820 and 959 CSS pixels. Tablet and mobile widths were tested in emulation.
- Browser checks confirmed equal column widths, matching header and footer edges, aligned row dividers, source order and no horizontal overflow. The long title, entries with short and multi-paragraph notes, and the entry with only a host all fit. A temporary five-entry variant also checked long unbroken text and an unpaired final entry.
- At 390, 768 and 1,440 CSS pixels, keyboard traversal followed the same order as the page, with visible focus and successful activation of the return link. Minimum text contrast was 5.28:1 in light mode and 7.79:1 in dark mode.

Phase 4 passed validation, JSON generation, both builds and all 20 Node tests. The new tests cover matching across all six fields, combined filters, stable sorting, reset, missing metadata, zero results and safe filter labels. The production README built an empty collection at the time. The six-entry preview remains separate.

- Edge 159.0.4402.55 ran the fixture directly from a local file and from a temporary loopback static server under a subpath. The browser loaded only local page assets and did not request JSON. All six pre-rendered entries were readable with JavaScript disabled and with the script blocked.
- Both themes passed at 320, 390, 768, 959, 960 and 1,440 CSS pixels. The existing collection breakpoint held at 960 CSS pixels. Controls fitted without horizontal overflow, measured at least 44 CSS pixels high, and had minimum text contrast of 5.28:1 in light mode and 7.79:1 in dark mode. Keyboard checks covered tab order, visible focus, Enter to apply search and keyboard activation of Reset.
- The browser checks also covered zero results, clearing those results, sorting filtered entries, a title-only entry and one with special characters in a tag. These checks ran separately from `npm test` with a temporary Playwright installation.

The collapsible controls passed all 21 Node tests. Edge checks at 320, 390, 768, 960 and 1,440 CSS pixels in both themes covered the default collapsed state, visible keyboard focus, tab order, Space and Enter activation, selection persistence, filter counts, and Reset for search, filters and sorting. The controls retained 44-pixel targets without horizontal overflow. With JavaScript disabled, all six preview resources remained readable and the controls stayed hidden.

### Limits and deferred work

- Parsing follows CommonMark for the documented collection grammar. GitHub-specific Markdown extensions are outside validation.
- URL checks are syntactic. Redirects, broken links, and site-specific URL equivalence are outside the pipeline.
- Search uses literal substrings and does not perform fuzzy matching or accent folding. Filter choices and their category counts describe the full collection.
- The browser verification used Edge on Windows with mobile emulation. Physical devices, other browser engines and screen readers remain untested.
- A browser extension, live hosting, custom domain configuration and publication are deferred. The GitHub Pages workflow and [deployment runbook](DEPLOYMENT.md) are ready for owner review.

## Provisional roadmap

1. **Phase 1 · Collection foundation.** Establish the README, entry format, and architecture notes. Add real entries as they are discovered.
2. **Phase 2 · Collection pipeline.** Validate the Markdown and generate JSON.
3. **Phase 3 · Static website.** Build the initial collection view, responsive layout and system-aware themes. Publication remains a separate decision.
4. **Phase 4 · Collection controls.** Add local search, filters, sorting and reset to the pre-rendered site.
5. **Phase 5.1 · Deployment preparation.** Prepare and verify the GitHub Actions workflow for GitHub Pages. The first deployment requires owner approval.

## Open questions

- Which types, categories, and tags recur in practice? Let the first entries guide the vocabulary.
- If title-based fragments need to stay stable through renames, decide how to preserve them before renaming linked entries.
