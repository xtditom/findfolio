import { fromMarkdown } from 'mdast-util-from-markdown';

const emptyCollection = 'The collection is empty for now.';
const metadataFields = new Map([
  ['**Type:**', 'type'],
  ['**Category:**', 'category'],
  ['**Tags:**', 'tags'],
]);

export function parseCollection(markdown) {
  const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const { children: blocks } = fromMarkdown(source);
  const resources = [];
  const diagnostics = [];

  function report(node, message) {
    const { line, column } = node.position.start;
    diagnostics.push({ line, column, message });
  }

  const sections = blocks.filter((block) =>
    block.type === 'heading' && block.depth === 2 &&
    source.startsWith('##', block.position.start.offset) &&
    block.children.length === 1 && block.children[0].type === 'text' &&
    block.children[0].value === 'Collection'
  );
  if (sections.length === 0) {
    diagnostics.push({ line: 1, column: 1, message: 'Missing top-level ## Collection heading.' });
    return { resources, diagnostics };
  }
  for (const heading of sections.slice(1)) {
    report(heading, `Duplicate ## Collection heading. The first is on line ${sections[0].position.start.line}.`);
  }

  const start = blocks.indexOf(sections[0]) + 1;
  const end = blocks.findIndex((block, index) =>
    index >= start && block.type === 'heading' && block.depth <= 2
  );
  const collection = blocks.slice(start, end === -1 ? blocks.length : end);
  if (collection.length === 1 && isEmptyNotice(collection[0], source)) {
    return { resources, diagnostics };
  }

  const seenUrls = new Map();
  for (let index = 0; index < collection.length;) {
    const heading = collection[index++];
    if (!isResourceHeading(heading)) {
      report(heading, isEmptyNotice(heading, source)
        ? 'Remove the empty-collection notice when adding entries.'
        : 'Expected a resource heading in the form ### [Title](https://example.com/).');
      continue;
    }

    const bodyStart = index;
    while (index < collection.length && !isResourceHeading(collection[index])) {
      index++;
    }
    const resource = readResource(heading, collection.slice(bodyStart, index), source, seenUrls, report);
    if (resource) resources.push(resource);
  }

  diagnostics.sort((a, b) => a.line - b.line || a.column - b.column);
  return { resources: diagnostics.length ? [] : resources, diagnostics };
}

function isResourceHeading(block) {
  return block.type === 'heading' && block.depth === 3;
}

function isEmptyNotice(block, source) {
  return block.type === 'paragraph' && sourceOf(block, source) === emptyCollection;
}

function sourceOf(node, source) {
  return source.slice(node.position.start.offset, node.position.end.offset);
}

function readResource(heading, body, source, seenUrls, report) {
  const [link] = heading.children;
  const title = link?.children?.length === 1 && link.children[0].type === 'text'
    ? link.children[0].value.trim()
    : '';
  if (heading.children.length !== 1 || link?.type !== 'link' || !title ||
      !source.startsWith('[', link.position.start.offset)) {
    report(heading, 'Use a single inline Markdown link with a plain-text title in the resource heading.');
    return;
  }

  const url = parseResourceUrl(link.url);
  if (!url) {
    report(link, 'Expected a valid absolute HTTP or HTTPS URL without credentials.');
  } else if (seenUrls.has(url.href)) {
    report(link, `Duplicate resource URL. The first entry is on line ${seenUrls.get(url.href)}.`);
  } else {
    seenUrls.set(url.href, heading.position.start.line);
  }

  const first = body[0];
  const metadata = first?.type === 'list' ? readMetadata(first, source, report) : {};
  const notes = first?.type === 'list' ? body.slice(1) : body;
  for (const block of notes) {
    if (isEmptyNotice(block, source)) {
      report(block, 'Remove the empty-collection notice when adding entries.');
    } else if (block.type !== 'paragraph') {
      report(block, 'Expected a note paragraph after the heading or metadata list.');
    }
  }

  const resource = { title, url: link.url, ...metadata };
  if (notes.length > 0) {
    resource.notes = source.slice(notes[0].position.start.offset, notes.at(-1).position.end.offset);
  }
  return resource;
}

export function parseResourceUrl(value) {
  // URL parsers accept some shorthand and repair malformed input. Require an explicit authority.
  if (!/^https?:\/\/[^/?#]/i.test(value) || /[\s\\\u0000-\u001f\u007f]|%(?![0-9a-f]{2})/iu.test(value)) {
    return;
  }
  try {
    const url = new URL(value);
    if (!url.username && !url.password) return url;
  } catch {
    // The caller supplies the location and avoids printing the rejected URL.
  }
}

function readMetadata(list, source, report) {
  const metadata = {};
  if (list.ordered) {
    report(list, 'Use an unordered list for resource metadata.');
    return metadata;
  }

  const seenFields = new Set();
  for (const item of list.children) {
    const [paragraph] = item.children;
    if (item.children.length !== 1 || paragraph?.type !== 'paragraph') {
      report(item, 'Each metadata item must contain one label and a plain-text value.');
      continue;
    }

    const [label, ...content] = paragraph.children;
    const field = label?.type === 'strong' ? metadataFields.get(sourceOf(label, source)) : undefined;
    if (!field) {
      report(item, 'Expected **Type:**, **Category:**, or **Tags:** at the start of the metadata item.');
      continue;
    }
    if (seenFields.has(field)) {
      report(label, `Repeated metadata field ${field}. Use it at most once per entry.`);
      continue;
    }
    seenFields.add(field);

    const value = content.length === 1 && content[0].type === 'text' ? content[0].value.trim() : '';
    if (!value) {
      report(label, `The ${field} field needs a plain-text value.`);
      continue;
    }

    if (field === 'tags') {
      const tags = value.split(',').map((tag) => tag.trim());
      if (tags.some((tag) => !tag || tag !== tag.toLowerCase())) {
        report(label, 'Tags must be nonempty lowercase labels separated by commas.');
        continue;
      }
      metadata.tags = tags;
    } else {
      metadata[field] = value;
    }
  }
  return metadata;
}
