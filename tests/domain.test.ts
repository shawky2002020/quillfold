import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { ZipWriter, BlobWriter, TextReader } from '@zip.js/zip.js';
import { duplicateCount, fromText, intakeFiles, mergeIntake } from '../src/importer';
import { replayChanges, workspaceChanges } from '../src/edit-history';
import { removeFolder, renameDocument, renameFolder } from '../src/library-edits';
import { analyze, contentSlice, prepareMarkdown, resolveReference } from '../src/markdown';
import {
  emptyProgress,
  folderLabel,
  locateAnchor,
  newCard,
  normalizePath,
  rateCard,
  type Workspace,
} from '../src/model';
import { db, loadWorkspace, parseWorkspace, StudyDatabase } from '../src/persistence';
import { buildIndex, findResults } from '../src/search-index';
import { starter } from '../src/samples';

describe('import and navigation', () => {
  it('reads folder paths and Markdown frontmatter without changing the source', async () => {
    const source = '---\ntitle: Data Structures\ntags: [trees, algorithms]\n---\n## Binary tree\nA root.';
    const file = new File([source], 'tree.markdown');
    Object.defineProperty(file, 'webkitRelativePath', { value: 'Computer Science/Data/tree.markdown' });
    const batch = await intakeFiles([file, new File(['opaque'], 'archive.exe')]);
    expect(batch.errors).toEqual(['archive.exe — unsupported file type']);
    expect(batch.docs[0]).toMatchObject({
      title: 'Data Structures',
      path: 'Computer Science/Data/tree.markdown',
      source,
      tags: ['trees', 'algorithms'],
    });
  });

  it('unpacks nested Markdown from an archive', async () => {
    const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
    await writer.add('Database/Indexes.md', new TextReader('# Indexes\nB-tree nodes.'), { level: 0 });
    const blob = await writer.close();
    const batch = await intakeFiles([new File([blob], 'course.zip')]);
    expect(batch.errors).toEqual([]);
    expect(batch.docs[0]).toMatchObject({ path: 'Database/Indexes.md', title: 'Indexes' });
  });

  it('keeps study records and document identity when updating a matching path', () => {
    const doc = starter.docs[0];
    const updated = fromText(doc.path, '# Revised\n## Partial failures\nA timeout can be ambiguous.');
    const card = newCard(doc.id, 'partial-failures', 'What is ambiguous?', 'A timeout.', 'Q&A');
    const workspace = { ...starter, cards: [card], progress: { [doc.id]: { ...emptyProgress, ratio: 0.6 } } };
    const batch = { docs: [updated], assets: [], errors: [] };
    expect(duplicateCount(workspace, batch)).toBe(1);
    expect(mergeIntake(workspace, batch, 'skip').count).toBe(0);
    expect(mergeIntake(workspace, batch, 'keep').workspace.docs.at(-1)?.path).toContain(' (2).md');
    const result = mergeIntake(workspace, batch, 'update').workspace;
    expect(result.docs[0]).toMatchObject({ id: doc.id, title: 'Revised' });
    expect(result.cards).toEqual([card]);
    expect(result.progress[doc.id].ratio).toBe(0.6);
  });

  it('resolves relative paths, heading links, wiki links and missing paths', () => {
    const doc = starter.docs[0];
    expect(normalizePath('../Diagram/A.png', 'Course/Week 1')).toBe('Course/Diagram/A.png');
    expect(normalizePath('../../../outside', 'Course')).toBe('');
    expect(resolveReference(doc, './02-replication.md#quorums', starter.docs)).toMatchObject({
      doc: { id: 'replication' },
      section: 'quorums',
    });
    expect(resolveReference(doc, 'wiki/API%20Design', starter.docs).doc?.id).toBe('api');
    expect(resolveReference(doc, '../missing.md', starter.docs).doc).toBeUndefined();
  });

  it('builds heading IDs consistently, skips fenced headings and leaves code wiki syntax unchanged', () => {
    const doc = fromText('same.md', '# Tree\n## Node\ntext\n~~~ts\n# ignore\n[[literal]]\n~~~\n## Node\ncontent');
    const result = analyze(doc);
    expect(result.headings.map((heading) => heading.id)).toEqual(['tree', 'node', 'node-1']);
    expect(contentSlice(result.body, result.headings, 'node-1').trim()).toBe('## Node\ncontent');
    expect(prepareMarkdown('~~~md\n[[literal]]\n~~~\nUse [[Other|link]]')).toBe(
      '~~~md\n[[literal]]\n~~~\nUse [link](wiki/Other)',
    );
  });
});

describe('study records', () => {
  it('uses surrounding context to anchor repeated quotes after an edit', () => {
    const anchor = { quote: 'timeout', section: 'failures', offset: 4, prefix: 'when ', suffix: ' occurred' };
    const text = 'A timeout is expected, but when timeout occurred it was ambiguous.';
    expect(locateAnchor(text, anchor)).toBe(text.lastIndexOf('timeout'));
    expect(locateAnchor('A different paragraph.', anchor)).toBe(-1);
  });

  it('schedules each rating and keeps the easiness bounded', () => {
    const now = 6500;
    const card = newCard('distributed', 'partial-failures', 'Q', 'A', 'Q&A');
    expect(rateCard(card, 'Again', now)).toMatchObject({ due: now + 600_000, lapses: 1, reviews: 1 });
    expect(rateCard(card, 'Hard', now).interval).toBe(1);
    expect(rateCard(card, 'Good', now).interval).toBe(1);
    expect(rateCard(card, 'Easy', now).interval).toBe(4);
    expect(rateCard({ ...card, interval: 4 }, 'Good', now).interval).toBe(10);
    expect(rateCard({ ...card, ease: 1.35 }, 'Again', now).ease).toBe(1.3);
  });

  it('indexes Arabic, English, highlights, tags and flashcards locally', () => {
    const card = newCard(
      'distributed',
      'partial-failures',
      'Ambiguous transaction',
      'Check the request status',
      'Q&A',
    );
    const index = buildIndex({
      ...starter,
      cards: [card],
      annotations: [
        {
          id: 'study',
          docId: 'distributed',
          anchor: { quote: 'partial failures', section: 'partial-failures', offset: 0, prefix: '', suffix: '' },
          kind: 'note',
          color: 'yellow',
          note: 'Investigate retry behavior',
          createdAt: 2,
        },
      ],
    });
    expect(findResults(index, 'ملاحظات عربيه')).toEqual([]);
    expect(findResults(index, 'مُلاحظات عربية')[0]).toMatchObject({ kind: 'Heading', doc: { id: 'api' } });
    expect(findResults(index, 'ambiguous transaction')[0].kind).toBe('Flashcard');
    expect(findResults(index, 'investigate')[0].kind).toBe('Note');
    expect(findResults(index, 'fundamentals')[0].kind).toBe('Tag');
  });

  it('round-trips a complete backup and rejects broken references', () => {
    expect(parseWorkspace(JSON.parse(JSON.stringify(starter)))).toEqual(starter);
    expect(() => parseWorkspace({ ...starter, version: 99 })).toThrow(/unsupported/);
    expect(() => parseWorkspace({ ...starter, selected: 'absent' })).toThrow(/missing/);
    expect(() => parseWorkspace({ ...starter, docs: [...starter.docs, starter.docs[0]] })).toThrow(/duplicate/);
  });

  it('opens a stored notebook with a stale selection and retains progress and annotations', async () => {
    await loadWorkspace(starter);
    const row = (await db.workspaces.get('current'))!;
    const value = row.value as { state: Record<string, unknown> };
    const anchor = { quote: 'partial failures', section: 'partial-failures', offset: 0, prefix: '', suffix: '' };
    const annotations = [
      {
        id: 'stored-note',
        docId: starter.docs[0].id,
        anchor,
        note: 'Read again',
        kind: 'note',
        color: 'yellow',
        createdAt: 1,
      },
    ];
    const progress = { 'removed-doc': { ...emptyProgress, ratio: 0.7 } };
    await db.workspaces.put({
      ...row,
      value: { ...value, state: { ...value.state, selected: 'removed-doc', progress, annotations } },
    });

    const opened = await loadWorkspace(starter);
    expect(opened).toMatchObject({ selected: starter.docs[0].id, progress, annotations });
    expect(opened.docs).toEqual(starter.docs);
    expect((await db.workspaces.get('current'))?.value).toMatchObject({
      state: { selected: opened.selected, progress, annotations },
    });
    expect(parseWorkspace(JSON.parse(JSON.stringify(opened)))).toEqual(opened);
  });

  it('migrates a legacy IndexedDB record in the schema transaction', async () => {
    const name = 'studycanvas-test-' + crypto.randomUUID();
    const first = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name, 10);
      request.onupgradeneeded = () => request.result.createObjectStore('workspaces', { keyPath: 'key' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    await new Promise<void>((resolve, reject) => {
      const transaction = first.transaction('workspaces', 'readwrite');
      transaction
        .objectStore('workspaces')
        .put({ key: 'current', value: { ...starter, version: 1, prefs: { fontSize: 20 } } });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
    first.close();
    const database = new StudyDatabase(name);
    expect((await database.workspaces.get('current'))?.value).toMatchObject({
      state: { version: 2, prefs: { fontSize: 20, mode: 'Notebook' } },
      docOrder: starter.docs.map((doc) => doc.id),
    });
    expect(await database.documents.count()).toBe(starter.docs.length);
    await database.delete();
  });
});

describe('library editing history', () => {
  it('keeps imported paths and existing links usable after renaming and reimporting', () => {
    let workspace = starter;
    const update = (operation: (state: Workspace) => Workspace) => {
      workspace = operation(workspace);
    };
    renameFolder(update, 'Backend Engineering', 'Backend');
    renameDocument(update, 'api', 'Web interfaces');
    const original = starter.docs.find((doc) => doc.id === 'api')!;
    const fresh = fromText(original.path, '# Updated API notes');
    workspace = mergeIntake(workspace, { docs: [fresh], assets: [], errors: [] }, 'update').workspace;
    expect(folderLabel(original.path.split('/')[0], workspace.folderNames)).toBe('Backend');
    expect(resolveReference(starter.docs[0], 'wiki/API%20Design', workspace.docs).doc).toMatchObject({
      id: original.id,
      path: original.path,
      title: 'Web interfaces',
      source: fresh.source,
    });
    expect(resolveReference(starter.docs[0], 'wiki/Web%20interfaces', workspace.docs).doc?.id).toBe(original.id);
  });

  it('restores a deleted folder and descendants with their study records and latest reading position', () => {
    const doc = fromText('System Design/Week 1/lab.md', '# Lab');
    const unrelated = fromText('System Design Beyond/reference.md', '# Reference');
    const root = fromText('root.md', '# Root');
    const card = newCard(doc.id, 'lab', 'Q', 'A', 'Q&A');
    const original = {
      ...starter,
      docs: [...starter.docs, doc, unrelated, root],
      cards: [card],
      folderNames: { 'System Design': 'Systems', 'System Design/Week 1': 'Labs', '': 'Inbox' },
      progress: { [doc.id]: { ...emptyProgress, ratio: 0.1 } },
      collections: [{ id: 'labs', name: 'Labs', docIds: [doc.id, root.id] }],
    };
    expect(removeFolder(original, '').docs).toEqual(original.docs.filter((item) => item.id !== root.id));
    const deleted = removeFolder(original, 'System Design');
    expect(deleted.docs).toContain(unrelated);
    expect(deleted.docs).not.toContain(doc);
    expect(deleted.cards).toEqual([]);
    const changes = workspaceChanges(original, deleted);
    const restored = replayChanges({ ...deleted, searches: ['continued study'] }, changes, 'undo').next;
    expect(restored).toMatchObject({
      cards: [card],
      folderNames: original.folderNames,
      collections: original.collections,
      searches: ['continued study'],
    });
    const read = { ...restored, progress: { [doc.id]: { ...emptyProgress, ratio: 0.8 } } };
    const redone = replayChanges(read, changes, 'redo');
    expect(redone.next.progress[doc.id]).toBeUndefined();
    expect(replayChanges(redone.next, redone.changes, 'undo').next.progress[doc.id].ratio).toBe(0.8);
  });
});
