import GithubSlugger from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { EXIT, visit } from 'unist-util-visit';
import { parse } from 'yaml';
import { basename, folderPath, normalizePath, safeDecode, type StudyDocument } from './model';

export type Heading = { id: string; title: string; depth: number; line: number };
const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

export function splitSource(source: string) {
  const clean = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const frontmatter = /^---[ \t]*\n([\s\S]*?)\n(?:---|\.\.\.)[ \t]*(?:\n|$)/.exec(clean);
  let data: { title?: string; tags?: string[] } = {};
  if (frontmatter) {
    try {
      const value = parse(frontmatter[1], { maxAliasCount: 0 });
      if (value && typeof value === 'object') {
        data = {
          title: typeof value.title === 'string' ? value.title.trim() : undefined,
          tags: Array.isArray(value.tags)
            ? value.tags.filter((tag: unknown) => typeof tag === 'string')
            : typeof value.tags === 'string'
              ? value.tags.split(/[, ]+/).filter(Boolean)
              : [],
        };
      }
    } catch {
      /* Preserve malformed metadata in the original source. */
    }
  }
  return { body: clean.slice(frontmatter?.[0].length ?? 0), ...data };
}

export function prepareMarkdown(body: string) {
  if (!body.includes('[[')) return body;
  let fence: { char: string; length: number } | undefined;
  return body
    .split('\n')
    .map((line) => {
      const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      if (marker) {
        if (!fence) fence = { char: marker[1][0], length: marker[1].length };
        else if (marker[1][0] === fence.char && marker[1].length >= fence.length && !marker[2].trim())
          fence = undefined;
        return line;
      }
      if (fence || /^(?: {4}|\t)/.test(line)) return line;
      return line
        .split(/(`+`?[^`]+`+)/g)
        .map((part, i) =>
          i % 2
            ? part
            : part.replace(/\[\[([^\]|\r\n]+)(?:\|([^\]\r\n]+))?\]\]/g, (_, target: string, label?: string) => {
                const [name, ...hash] = target.split('#');
                const path = name ? encodeURIComponent(name) : '';
                const fragment = hash.length ? '#' + encodeURIComponent(hash.join('#')) : '';
                return (
                  '[' +
                  (label || target).replace(/[\[\]]/g, '\\$&') +
                  '](' +
                  (path ? 'wiki/' + path : '') +
                  fragment +
                  ')'
                );
              }),
        )
        .join('');
    })
    .join('\n');
}

type Analysis = { body: string; headings: Heading[]; minutes: number; hasHtml: boolean };
const cache = new WeakMap<StudyDocument, Analysis>();
// Reuse the parse done during import preview when the library creates the final document record.
const recentSources = new Map<string, Analysis>();
export function analyze(doc: StudyDocument) {
  const cached = cache.get(doc);
  if (cached) return cached;
  const result = analyzeSource(doc.source);
  cache.set(doc, result);
  return result;
}

function analyzeSource(source: string, markdown = splitSource(source).body) {
  const cached = recentSources.get(source);
  if (cached) return cached;
  const body = prepareMarkdown(markdown);
  const headings: Heading[] = [];
  const slugger = new GithubSlugger();
  const tree = parser.parse(body);
  visit(tree, 'heading', (node) => {
    const title = toString(node);
    headings.push({
      id: slugger.slug(title) || 'section-' + (headings.length + 1),
      title,
      depth: node.depth,
      line: node.position?.start.line ?? 1,
    });
  });
  let hasHtml = false;
  visit(tree, 'html', () => {
    hasHtml = true;
    return EXIT;
  });
  const value = {
    body,
    headings,
    hasHtml,
    minutes: Math.max(1, Math.ceil(body.trim().split(/\s+/).length / 200)),
  };
  if (source.length <= 500_000) {
    if (recentSources.size === 16) recentSources.delete(recentSources.keys().next().value!);
    recentSources.set(source, value);
  }
  return value;
}

export function documentMetadata(path: string, source: string) {
  const parsed = splitSource(source);
  return {
    title:
      parsed.title ||
      analyzeSource(source, parsed.body).headings[0]?.title ||
      basename(path).replace(/\.(md|markdown)$/i, ''),
    tags: parsed.tags ?? [],
  };
}

export function resolveReference(doc: StudyDocument, href: string, docs: StudyDocument[]) {
  const [reference, ...parts] = href.split('#');
  const path = safeDecode(reference);
  const anchor = safeDecode(parts.join('#'));
  let target: StudyDocument | undefined = doc;
  if (path.startsWith('wiki/')) {
    const name = path
      .slice(5)
      .toLocaleLowerCase()
      .replace(/\.(md|markdown)$/i, '');
    const matches = (value: string) => value.toLocaleLowerCase() === name;
    const candidates = docs.filter((candidate) =>
      [
        candidate.path.replace(/\.(md|markdown)$/i, ''),
        basename(candidate.path).replace(/\.(md|markdown)$/i, ''),
        candidate.title,
      ].some(matches),
    );
    const aliases = docs.filter((candidate) => candidate.titleAliases?.some(matches));
    const sameFolder = (candidate: StudyDocument) => folderPath(candidate) === folderPath(doc);
    target = candidates.find(sameFolder) ?? aliases.find(sameFolder) ?? candidates[0] ?? aliases[0];
  } else if (path && !/^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(path)) {
    const resolved = normalizePath(path, folderPath(doc));
    target = docs.find((candidate) =>
      [resolved, resolved + '.md', resolved + '.markdown'].includes(candidate.path),
    );
  }
  const headings = target ? analyze(target).headings : [];
  const section = headings.find(
    (heading) => heading.id === anchor || heading.title.toLocaleLowerCase() === anchor.toLocaleLowerCase(),
  );
  return { doc: target, section: section?.id ?? anchor };
}

export function contentSlice(body: string, headings: Heading[], section: string) {
  const index = headings.findIndex((heading) => heading.id === section);
  if (index < 0) return body;
  const start = headings[index].line - 1;
  const end = headings[index + 1] ? headings[index + 1].line - 1 : undefined;
  return '\n'.repeat(start) + body.split('\n').slice(start, end).join('\n');
}
