import { useCallback, useRef, useState, type RefObject } from 'react';
import { combineChanges, EditConflict, replayChanges, workspaceChanges, type EditDirection } from './edit-history';
import { saveWorkspace } from './persistence';
import type { Update, Workspace } from './model';

type Entry = { changes: ReturnType<typeof workspaceChanges>; group?: string; at: number };

export function useWorkspaceEdits(
  latest: RefObject<Workspace | undefined>,
  publish: (value: Workspace) => void,
  onError: (error: unknown) => void,
  notify: (message: string) => void,
) {
  const stack = useRef<{ undo: Entry[]; redo: Entry[] }>({ undo: [], redo: [] });
  const pending = useRef(Promise.resolve());
  const exclusive = useRef(0);
  const [available, setAvailable] = useState({ undo: false, redo: false });

  const refresh = useCallback(() => {
    const undo = stack.current.undo.length > 0;
    const redo = stack.current.redo.length > 0;
    setAvailable((previous) => (previous.undo === undo && previous.redo === redo ? previous : { undo, redo }));
  }, []);

  const enqueue = useCallback((work: () => Promise<void>) => {
    const task = pending.current.then(work);
    pending.current = task.catch(() => {});
    return task;
  }, []);

  const runExclusive = useCallback(
    (work: () => Promise<void>) => {
      exclusive.current++;
      return enqueue(async () => {
        try {
          await work();
        } finally {
          exclusive.current--;
        }
      });
    },
    [enqueue],
  );

  const update: Update = useCallback(
    (operation, options) => {
      const delayed = exclusive.current > 0;
      if (!latest.current) return;
      if (!delayed) {
        const next = operation(latest.current);
        if (next === latest.current) return;
        latest.current = next;
        publish(next);
      }
      if (delayed) exclusive.current++;
      const at = Date.now();
      void enqueue(async () => {
        let changes: Entry['changes'] = [];
        const saved = await saveWorkspace((previous) => {
          const next = operation(previous);
          if (options?.track !== false && next !== previous) changes = workspaceChanges(previous, next);
          return next;
        });
        if (delayed) {
          latest.current = saved;
          publish(saved);
        }
        if (!changes.length) return;
        const past = stack.current.undo;
        const previous = past.at(-1);
        if (
          options?.group &&
          previous?.group === options.group &&
          at - previous.at <= 750 &&
          !stack.current.redo.length
        ) {
          past.pop();
          changes = combineChanges(previous.changes, changes);
        }
        if (changes.length) past.push({ changes, group: options?.group, at });
        if (past.length > 40) past.shift();
        stack.current.redo = [];
        refresh();
        options?.onSave?.();
      })
        .catch(onError)
        .finally(() => {
          if (delayed) exclusive.current--;
        });
    },
    [enqueue, latest, onError, publish, refresh],
  );

  const replay = useCallback(
    (direction: EditDirection) => {
      void runExclusive(async () => {
        const entries = stack.current[direction];
        const entry = entries.at(-1);
        if (!entry) return;
        let changes = entry.changes;
        const saved = await saveWorkspace((state) => {
          const result = replayChanges(state, entry.changes, direction);
          changes = result.changes;
          return result.next;
        });
        latest.current = saved;
        publish(saved);
        entries.pop();
        stack.current[direction === 'undo' ? 'redo' : 'undo'].push({ changes, at: entry.at });
        refresh();
        notify(direction === 'undo' ? 'Edit undone' : 'Edit redone');
      }).catch((error) => {
        if (error instanceof EditConflict) notify(error.message);
        else onError(error);
      });
    },
    [latest, notify, onError, publish, refresh, runExclusive],
  );

  const replace = useCallback(
    (state: Workspace, onReplace: (value: Workspace) => void) =>
      runExclusive(async () => {
        const saved = await saveWorkspace(() => state);
        stack.current = { undo: [], redo: [] };
        refresh();
        onReplace(saved);
      }),
    [refresh, runExclusive],
  );

  return { update, replay, replace, available };
}
