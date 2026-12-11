import { emptyProgress, type Workspace } from './model';

type RecordValue = Record<string, unknown>;
type Change = { path: string[]; before: unknown; after: unknown };
export type EditDirection = 'undo' | 'redo';

const editable = [
  'docs',
  'assets',
  'annotations',
  'cards',
  'reviewLog',
  'sessions',
  'prefs',
  'scratchpad',
  'checklist',
  'collections',
  'folderNames',
] as const;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function field(value: unknown, key: string) {
  return isRecord(value) && Object.hasOwn(value, key) ? value[key] : undefined;
}

function equal(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (Array.isArray(left) && Array.isArray(right))
    return left.length === right.length && left.every((value, index) => equal(value, right[index]));
  if (isRecord(left) && isRecord(right)) {
    const keys = Object.keys(left);
    return (
      keys.length === Object.keys(right).length &&
      keys.every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]))
    );
  }
  return false;
}

function diff(before: unknown, after: unknown, path: string[], changes: Change[]) {
  if (Object.is(before, after)) return;
  if (isRecord(before) && isRecord(after)) {
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)]))
      diff(field(before, key), field(after, key), [...path, key], changes);
  } else if (!equal(before, after)) changes.push({ path, before, after });
}

export function workspaceChanges(before: Workspace, after: Workspace) {
  const changes: Change[] = [];
  for (const key of editable) diff(before[key], after[key], [key], changes);
  if (before.progress !== after.progress) {
    const beforeIds = new Set(before.docs.map((doc) => doc.id));
    const afterIds = new Set(after.docs.map((doc) => doc.id));
    for (const docId of new Set([...Object.keys(before.progress), ...Object.keys(after.progress)])) {
      const left = before.progress[docId];
      const right = after.progress[docId];
      if (left === right) continue;
      if (beforeIds.has(docId) && afterIds.has(docId))
        diff(left?.mastery ?? {}, right?.mastery ?? {}, ['progress', docId, 'mastery'], changes);
      else diff(left, right, ['progress', docId], changes);
    }
  }
  return changes;
}

function write(record: RecordValue, path: string[], value: unknown): RecordValue {
  const [key, ...rest] = path;
  if (rest.length) {
    const child = field(record, key);
    const fallback = path.length === 3 && rest[0] === 'mastery' ? emptyProgress : {};
    return { ...record, [key]: write(isRecord(child) ? child : fallback, rest, value) };
  }
  if (value !== undefined) return { ...record, [key]: value };
  const copy = { ...record };
  delete copy[key];
  return copy;
}

export class EditConflict extends Error {}

export function replayChanges(state: Workspace, changes: Change[], direction: EditDirection) {
  const expected = direction === 'undo' ? 'after' : 'before';
  const target = direction === 'undo' ? 'before' : 'after';
  let next = state;
  for (const change of changes) {
    // Progress for a removed document is captured below, after applying the documents patch.
    if (change.path[0] === 'progress' && change.path.length === 2 && change[target] === undefined) continue;
    const current = change.path.reduce<unknown>(field, next);
    if (!equal(current, change[expected]))
      throw new EditConflict('The workspace changed elsewhere. Reload to pick up the latest changes.');
    next = write(next, change.path, change[target]) as Workspace;
  }
  if (state.docs === next.docs) return { next, changes };

  const ids = new Set(next.docs.map((doc) => doc.id));
  const removed = state.docs.filter((doc) => !ids.has(doc.id));
  const selected = ids.has(next.selected) ? next.selected : (next.docs[0]?.id ?? '');
  if (!removed.length) return { next: { ...next, selected }, changes };

  const progress = { ...next.progress };
  const removedIds = new Set(removed.map((doc) => doc.id));
  const refreshed = changes.filter(({ path }) => !(path[0] === 'progress' && removedIds.has(path[1])));
  for (const { id } of removed) {
    const lastProgress = state.progress[id];
    if (lastProgress)
      refreshed.push({ path: ['progress', id], [expected]: lastProgress, [target]: undefined } as Change);
    delete progress[id];
  }
  return { next: { ...next, progress, selected }, changes: refreshed };
}

export function combineChanges(older: Change[], newer: Change[]) {
  const changes = new Map(older.map((change) => [JSON.stringify(change.path), change]));
  for (const change of newer) {
    const key = JSON.stringify(change.path);
    const previous = changes.get(key);
    changes.set(key, previous ? { ...change, before: previous.before } : change);
  }
  return [...changes.values()].filter(({ before, after }) => !equal(before, after));
}

export function historyShortcut(
  event: Pick<KeyboardEvent, 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'key'>,
) {
  if ((!event.ctrlKey && !event.metaKey) || event.altKey) return;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  if (key === 'y' && !event.shiftKey) return 'redo';
}
