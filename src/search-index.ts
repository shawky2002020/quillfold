import { analyze } from './markdown';
import type { StudyDocument, Workspace } from './model';

export type Kind = 'Document' | 'Heading' | 'Content' | 'Note' | 'Highlight' | 'Flashcard' | 'Tag';
export type Result = {
  key: string;
  doc: StudyDocument;
  section: string;
  kind: Kind;
  text: string;
  normalized: string;
};
export const normalizeSearch = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ـ/g, '')
    .toLocaleLowerCase();

export function buildIndex(workspace: Pick<Workspace, 'docs' | 'annotations' | 'cards'>): Result[] {
  const index: Result[] = [];
  const byId = new Map(workspace.docs.map((doc) => [doc.id, doc]));
  const append = (doc: StudyDocument, section: string, kind: Kind, value: string) => {
    const text = value.trim();
    if (text)
      index.push({ key: String(index.length), doc, section, kind, text, normalized: normalizeSearch(text) });
  };
  for (const doc of workspace.docs) {
    const { body, headings } = analyze(doc);
    append(doc, '', 'Document', doc.title);
    const lines = body.split('\n');
    for (const tag of doc.tags) append(doc, '', 'Tag', tag);
    if (!headings.length || headings[0].line > 1)
      append(doc, '', 'Content', lines.slice(0, headings[0] ? headings[0].line - 1 : undefined).join('\n'));
    headings.forEach((heading, i) => {
      append(doc, heading.id, 'Heading', heading.title);
      append(
        doc,
        heading.id,
        'Content',
        lines.slice(heading.line, headings[i + 1] ? headings[i + 1].line - 1 : undefined).join('\n'),
      );
    });
  }
  for (const note of workspace.annotations) {
    const doc = byId.get(note.docId);
    if (doc)
      append(
        doc,
        note.anchor.section,
        note.note ? 'Note' : 'Highlight',
        [note.anchor.quote, note.note].filter(Boolean).join(' '),
      );
  }
  for (const card of workspace.cards) {
    const doc = byId.get(card.docId);
    if (doc) append(doc, card.section, 'Flashcard', card.question + ' — ' + card.answer);
  }
  return index;
}

export const priority: Record<Kind, number> = {
  Document: 0,
  Heading: 1,
  Tag: 2,
  Note: 3,
  Highlight: 4,
  Flashcard: 5,
  Content: 6,
};
export function findResults(index: Result[], terms: string) {
  const words = normalizeSearch(terms.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return index
    .filter((result) => words.every((word) => result.normalized.includes(word)))
    .sort((a, b) => priority[a.kind] - priority[b.kind])
    .slice(0, 60);
}
