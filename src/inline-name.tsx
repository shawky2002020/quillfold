import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Pencil, Trash2, X } from 'lucide-react';
import { IconButton } from './ui';

export function InlineName({
  value,
  label,
  onRename,
  onDelete,
  className = '',
  children,
}: {
  value: string;
  label?: string;
  onRename: (value: string) => string | void;
  onDelete?: () => void;
  className?: string;
  children: (edit: () => void) => ReactNode;
}) {
  const [draft, setDraft] = useState<string>();
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const control = useRef<HTMLDivElement>(null);
  const returnFocus = useRef(false);
  const editing = draft !== undefined;
  useEffect(() => {
    if (editing) {
      input.current?.focus();
      input.current?.select();
    } else if (returnFocus.current) {
      control.current?.querySelector<HTMLButtonElement>('.rename-trigger')?.focus();
      returnFocus.current = false;
    }
  }, [editing]);

  const edit = () => {
    setError('');
    setDraft(value);
    returnFocus.current = true;
  };
  const name = label ?? value;
  return (
    <div className={'inline-name ' + className} ref={control}>
      {editing ? (
        <form
          className="inline-name-form"
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            setDraft(undefined);
          }}
          onSubmit={(event) => {
            event.preventDefault();
            const next = draft.trim();
            if (!next) {
              setError('Enter a name.');
              return;
            }
            const message = next === value ? undefined : onRename(next);
            if (message) setError(message);
            else setDraft(undefined);
          }}
        >
          <div className="inline-name-fields">
            <input
              ref={input}
              dir="auto"
              aria-label={'New name for ' + name}
              aria-invalid={!!error}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                if (error) setError('');
              }}
            />
            <IconButton label="Save name" type="submit">
              <Check size={16} />
            </IconButton>
            <IconButton label="Cancel rename" onClick={() => setDraft(undefined)}>
              <X size={16} />
            </IconButton>
          </div>
          {error && (
            <small className="form-error" role="alert">
              {error}
            </small>
          )}
        </form>
      ) : (
        <>
          <div className="inline-name-view">{children(edit)}</div>
          <IconButton label={'Rename ' + name} className="rename-trigger" onClick={edit}>
            <Pencil size={14} />
          </IconButton>
          {onDelete && (
            <IconButton label={'Delete folder ' + name} className="delete-folder" onClick={onDelete}>
              <Trash2 size={15} />
            </IconButton>
          )}
        </>
      )}
    </div>
  );
}
