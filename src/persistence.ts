import Dexie, { type Table } from 'dexie';
import { isMobileApp, shareFile } from './native';
import {
  type Asset,
  type StudyDocument,
  type Workspace,
  assetDataUrl,
  defaults,
  normalizePath,
  workspaceSchema,
} from './model';

type WorkspaceRow = { key: string; value: unknown };
type RecordData = Omit<Workspace, 'docs' | 'assets'>;
type StoredRecord = { state: RecordData; libraryRevision: string; docOrder: string[] };
export class WorkspaceDataError extends Error {}
export class StudyDatabase extends Dexie {
  workspaces!: Table<WorkspaceRow, string>;
  documents!: Table<StudyDocument, string>;
  attachments!: Table<Asset, string>;

  constructor(name = 'StudyCanvas') {
    super(name);
    this.version(1).stores({ workspaces: 'key' });
    this.version(2)
      .stores({ workspaces: 'key' })
      .upgrade((transaction) =>
        transaction
          .table('workspaces')
          .toCollection()
          .modify((row) => {
            row.value = parseWorkspace(row.value, { fromDevice: true });
          }),
      );
    this.version(3)
      .stores({ workspaces: 'key', documents: 'id', attachments: 'path' })
      .upgrade(async (transaction) => {
        const row = await transaction.table<WorkspaceRow>('workspaces').get('current');
        if (!row) return;
        const { docs, assets, ...state } = parseWorkspace(row.value, { fromDevice: true });
        const value: StoredRecord = {
          state,
          libraryRevision: crypto.randomUUID(),
          docOrder: docs.map((doc) => doc.id),
        };
        await transaction.table('documents').bulkPut(docs);
        await transaction.table('attachments').bulkPut(assets);
        await transaction.table('workspaces').put({ ...row, value });
      });
  }
}

function repairSelection(workspace: Workspace): Workspace {
  if (!workspace.selected || workspace.docs.some((doc) => doc.id === workspace.selected)) return workspace;
  return { ...workspace, selected: workspace.docs[0]?.id ?? '' };
}

export function parseWorkspace(value: unknown, { fromDevice = false } = {}): Workspace {
  if (!value || typeof value !== 'object')
    throw new WorkspaceDataError('This file does not contain a Quillfold workspace.');
  const legacy = value as Record<string, unknown>;
  if (legacy.version === 1) {
    value = {
      searches: [],
      scratchpad: '',
      checklist: [],
      ...legacy,
      version: 2,
      prefs: { ...defaults, ...(legacy.prefs as object | undefined) },
    };
  }
  const result = workspaceSchema.safeParse(value);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? 'workspace')))];
    throw new WorkspaceDataError(
      'The backup uses an unsupported version or contains invalid data. Affected fields: ' + fields.join(', '),
    );
  }
  const workspace = result.data;
  const docIds = new Set(workspace.docs.map((doc) => doc.id));
  const unique = (values: string[]) => new Set(values).size === values.length;
  const validPaths = (values: string[]) => values.every((path) => path === normalizePath(path)) && unique(values);
  const failed = Object.entries({
    documents: !unique(workspace.docs.map((doc) => doc.id)) || !validPaths(workspace.docs.map((doc) => doc.path)),
    attachments:
      !validPaths(workspace.assets.map((asset) => asset.path)) ||
      workspace.assets.some((asset) => !assetDataUrl(asset)),
    cards:
      !unique(workspace.cards.map((card) => card.id)) ||
      workspace.cards.some((record) => !docIds.has(record.docId)),
    annotations:
      !unique(workspace.annotations.map((note) => note.id)) ||
      workspace.annotations.some((record) => !docIds.has(record.docId)),
    sessions: workspace.sessions.some((record) => !docIds.has(record.docId)),
    collections:
      !unique(workspace.collections.map((collection) => collection.id)) ||
      workspace.collections.some(
        (collection) => !unique(collection.docIds) || collection.docIds.some((id) => !docIds.has(id)),
      ),
    selection: Boolean(!fromDevice && workspace.selected && !docIds.has(workspace.selected)),
  })
    .filter(([, invalid]) => invalid)
    .map(([field]) => field);
  if (failed.length) {
    throw new WorkspaceDataError(
      'The backup contains duplicate or missing workspace references. Affected fields: ' + failed.join(', '),
    );
  }
  // Keep historical progress for documents absent from this library or backup.
  return fromDevice ? repairSelection(workspace) : workspace;
}

export const db = new StudyDatabase();
const key = 'current';
let libraryCache: { revision: string; docs: StudyDocument[]; assets: Asset[] } | undefined;

async function materialize(row: WorkspaceRow) {
  const record = row.value as StoredRecord;
  if (!record?.libraryRevision || !record.state || !Array.isArray(record.docOrder))
    throw new WorkspaceDataError('The workspace metadata is invalid.');
  if (libraryCache?.revision !== record.libraryRevision) {
    const [ordered, assets] = await Promise.all([db.documents.bulkGet(record.docOrder), db.attachments.toArray()]);
    if (ordered.some((item) => !item)) throw new WorkspaceDataError('A stored document is missing.');
    libraryCache = { revision: record.libraryRevision, docs: ordered as StudyDocument[], assets };
  }
  return {
    record,
    workspace: {
      ...record.state,
      collections: record.state.collections ?? [],
      folderNames: record.state.folderNames ?? {},
      docs: libraryCache.docs,
      assets: libraryCache.assets,
    },
  };
}

export async function loadWorkspace(fallback: Workspace) {
  return db.transaction('rw', db.workspaces, db.documents, db.attachments, async () => {
    const row = await db.workspaces.get(key);
    if (row) {
      const { record, workspace } = await materialize(row);
      const opened = parseWorkspace(workspace, { fromDevice: true });
      if (opened.selected !== workspace.selected) {
        await db.workspaces.put({
          key,
          value: { ...record, state: { ...record.state, selected: opened.selected } },
        });
      }
      return opened;
    }
    parseWorkspace(fallback);
    const { docs, assets, ...state } = fallback;
    const value: StoredRecord = {
      state,
      libraryRevision: crypto.randomUUID(),
      docOrder: docs.map((doc) => doc.id),
    };
    await db.documents.bulkPut(docs);
    await db.attachments.bulkPut(assets);
    await db.workspaces.put({ key, value });
    return fallback;
  });
}

export async function saveWorkspace(operation: (previous: Workspace) => Workspace) {
  const commit = await db.transaction('rw', db.workspaces, db.documents, db.attachments, async () => {
    const row = await db.workspaces.get(key);
    if (!row) throw new Error('The workspace is unavailable.');
    const { record, workspace } = await materialize(row);
    const edited = operation(workspace);
    if (edited === workspace) return { record, next: workspace };
    const next =
      edited.docs === workspace.docs && edited.selected === workspace.selected ? edited : repairSelection(edited);
    const { docs, assets, ...state } = next;
    const docsChanged =
      docs.length !== workspace.docs.length || docs.some((entry, i) => entry !== workspace.docs[i]);
    const assetsChanged =
      assets.length !== workspace.assets.length || assets.some((entry, i) => entry !== workspace.assets[i]);
    if (docsChanged) {
      const old = new Map(workspace.docs.map((doc) => [doc.id, doc]));
      const write = docs.filter((doc) => old.get(doc.id) !== doc);
      for (const doc of docs) old.delete(doc.id);
      await db.documents.bulkDelete([...old.keys()]);
      await db.documents.bulkPut(write);
    }
    if (assetsChanged) {
      const old = new Map(workspace.assets.map((asset) => [asset.path, asset]));
      const write = assets.filter((asset) => old.get(asset.path) !== asset);
      for (const asset of assets) old.delete(asset.path);
      await db.attachments.bulkDelete([...old.keys()]);
      await db.attachments.bulkPut(write);
    }
    const value = {
      state,
      libraryRevision: docsChanged || assetsChanged ? crypto.randomUUID() : record.libraryRevision,
      docOrder: docsChanged ? docs.map((doc) => doc.id) : record.docOrder,
    };
    await db.workspaces.put({ key, value });
    return { record: value, next };
  });
  libraryCache = { revision: commit.record.libraryRevision, docs: commit.next.docs, assets: commit.next.assets };
  return commit.next;
}

export async function download(name: string, blob: Blob) {
  if (isMobileApp) {
    await shareFile(name, blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
