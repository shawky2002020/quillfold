import { locateAnchor, type Anchor, type Annotation } from './model';

function indexText(section: Element) {
  const nodes: { node: Text; start: number; end: number }[] = [];
  const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      node.parentElement?.closest('[data-study-control], button, .katex-html')
        ? NodeFilter.FILTER_REJECT
        : NodeFilter.FILTER_ACCEPT,
  });
  let text = '';
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    const node = current as Text;
    if (!node.data.length) continue;
    const start = text.length;
    text += node.data;
    nodes.push({ node, start, end: text.length });
  }
  return { nodes, text };
}

export function anchorSelection(reader: HTMLElement, selection: Selection): Anchor | undefined {
  if (selection.isCollapsed || !selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  const section = range.startContainer.parentElement?.closest<HTMLElement>('[data-anchor-section]');
  if (!section || !reader.contains(section) || !section.contains(range.endContainer)) return;
  const { nodes, text } = indexText(section);
  const startNode = nodes.find((item) => item.node === range.startContainer);
  const endNode = nodes.find((item) => item.node === range.endContainer);
  if (!startNode || !endNode) return;
  const start = startNode.start + range.startOffset;
  const end = endNode.start + range.endOffset;
  const raw = text.slice(start, end);
  if (!raw.trim() || raw.length > 6000) return;
  const offset = start + raw.length - raw.trimStart().length;
  const quote = raw.trim();
  return {
    quote,
    section: section.dataset.anchorSection ?? '',
    offset,
    prefix: text.slice(Math.max(0, offset - 32), offset),
    suffix: text.slice(offset + quote.length, offset + quote.length + 32),
  };
}

export function resolveAnnotation(reader: HTMLElement, anchor: Anchor): Range | undefined {
  for (const section of reader.querySelectorAll<HTMLElement>('[data-anchor-section]')) {
    if (section.dataset.anchorSection !== anchor.section) continue;
    const { nodes, text } = indexText(section);
    const start = locateAnchor(text, anchor);
    if (start < 0) continue;
    const end = start + anchor.quote.length;
    const first = nodes.find((item) => item.start <= start && item.end > start);
    const last = nodes.find((item) => item.start < end && item.end >= end);
    if (!first || !last) continue;
    const range = document.createRange();
    range.setStart(first.node, start - first.start);
    range.setEnd(last.node, end - last.start);
    return range;
  }
}

export function paintAnnotations(reader: HTMLElement, annotations: Annotation[]) {
  const ranges = new Map<string, Range[]>();
  const unresolved: string[] = [];
  for (const item of annotations) {
    if (item.kind === 'bookmark' && item.anchor.offset === 0 && !item.anchor.prefix && !item.anchor.suffix)
      continue;
    const range = resolveAnnotation(reader, item.anchor);
    if (!range) {
      unresolved.push(item.id);
      continue;
    }
    const name = 'study-' + (item.kind === 'underline' ? 'underline' : item.color);
    ranges.set(name, [...(ranges.get(name) ?? []), range]);
  }
  if (typeof Highlight !== 'undefined' && CSS.highlights) {
    CSS.highlights.clear();
    for (const [name, group] of ranges) CSS.highlights.set(name, new Highlight(...group));
  }
  return unresolved;
}
