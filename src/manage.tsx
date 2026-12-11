import { useState } from 'react';
import { Redo2, Undo2 } from 'lucide-react';
import { historyShortcut, type EditDirection } from './edit-history';
import type { StudyDocument } from './model';
import { IconButton, Modal } from './ui';

type Draft = { path: string; tags: string; source: string };

export function Manage({
  doc,
  onSave,
  onClose,
  onDelete,
}: {
  doc: StudyDocument;
  onSave: (path: string, source: string, tags: string[]) => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  const [history, setHistory] = useState<{
    draft: Draft;
    undo: Draft[];
    redo: Draft[];
    typing?: { field: keyof Draft; at: number };
  }>({ draft: { path: doc.path, tags: doc.tags.join(', '), source: doc.source }, undo: [], redo: [] });
  const [error, setError] = useState('');
  const { draft } = history;

  function edit(field: keyof Draft, value: string, separate: boolean) {
    setError('');
    const at = Date.now();
    setHistory((previous) => {
      if (previous.draft[field] === value) return previous;
      const grouped = !separate && previous.typing?.field === field && at - previous.typing.at <= 750;
      return {
        draft: { ...previous.draft, [field]: value },
        undo: grouped ? previous.undo : [...previous.undo.slice(-39), previous.draft],
        redo: [],
        typing: separate ? undefined : { field, at },
      };
    });
  }

  function replay(direction: EditDirection) {
    setError('');
    setHistory((previous) => {
      const entries = previous[direction];
      const last = entries.at(-1);
      if (!last) return previous;
      return direction === 'undo'
        ? { draft: last, undo: entries.slice(0, -1), redo: [...previous.redo, previous.draft] }
        : { draft: last, undo: [...previous.undo, previous.draft], redo: entries.slice(0, -1) };
    });
  }

  const typing = (event: Event) =>
    ['insertText', 'deleteContentBackward', 'deleteContentForward'].includes((event as InputEvent).inputType);

  return (
    <Modal title="Manage document" onClose={onClose} wide>
      <form
        className="dialog-form"
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          const direction = historyShortcut(event);
          if (!direction) return;
          event.preventDefault();
          replay(direction);
        }}
        onSubmit={(event) => {
          event.preventDefault();
          try {
            onSave(draft.path, draft.source, [
              ...new Set(
                draft.tags
                  .split(',')
                  .map((tag) => tag.trim())
                  .filter(Boolean),
              ),
            ]);
          } catch (failure) {
            setError((failure as Error).message);
          }
        }}
      >
        <label className="field">
          Document path
          <input
            required
            value={draft.path}
            onChange={(event) => edit('path', event.target.value, !typing(event.nativeEvent))}
          />
        </label>
        <label className="field">
          Tags
          <input
            value={draft.tags}
            onChange={(event) => edit('tags', event.target.value, !typing(event.nativeEvent))}
            placeholder="architecture, exam"
          />
        </label>
        <div className="draft-heading">
          <label htmlFor="markdown-draft">Markdown source</label>
          <div className="edit-controls" role="group" aria-label="Document draft history">
            <IconButton label="Undo draft edit" disabled={!history.undo.length} onClick={() => replay('undo')}>
              <Undo2 size={17} />
            </IconButton>
            <IconButton label="Redo draft edit" disabled={!history.redo.length} onClick={() => replay('redo')}>
              <Redo2 size={17} />
            </IconButton>
          </div>
        </div>
        <textarea
          id="markdown-draft"
          className="source-editor"
          rows={10}
          dir="auto"
          required
          value={draft.source}
          onChange={(event) => edit('source', event.target.value, !typing(event.nativeEvent))}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-footer">
          <button type="button" className="text-button danger" onClick={onDelete}>
            Delete document
          </button>
          <button className="button primary">Save document</button>
        </div>
      </form>
    </Modal>
  );
}
