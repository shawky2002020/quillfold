import { useRef, useState, useSyncExternalStore, type FormEvent } from 'react';
import {
  Archive,
  BookOpen,
  Download,
  FilePlus,
  FolderOpen,
  HardDrive,
  Image,
  Keyboard,
  Pencil,
  StickyNote,
  MonitorDown,
  Upload,
} from 'lucide-react';
import { desktopInstallStatus, installDesktop, subscribeToInstall } from './install-app';
import { duplicateCount, fromText, intakeFiles, type DuplicatePolicy, type Intake } from './importer';
import {
  highlightColors,
  readingModes,
  type Anchor,
  type Annotation,
  type Card,
  type Preferences,
  type StudyDocument,
  type Workspace,
} from './model';
import { Modal } from './ui';

export async function droppedFiles(data: DataTransfer) {
  const files = Array.from(data.files);
  const entries = Array.from(data.items)
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => !!entry);
  if (!entries.some((entry) => entry.isDirectory)) return files;
  async function walk(entry: FileSystemEntry): Promise<File[]> {
    if (entry.isFile)
      return new Promise<File[]>((resolve, reject) => {
        (entry as FileSystemFileEntry).file((file) => {
          Object.defineProperty(file, 'webkitRelativePath', { value: entry.fullPath.replace(/^\//, '') });
          resolve([file]);
        }, reject);
      });
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    const all: File[] = [];
    for (;;) {
      const group = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (!group.length) return all;
      for (const child of group) all.push(...(await walk(child)));
    }
  }
  const nested: File[] = [];
  for (const entry of entries) nested.push(...(await walk(entry)));
  return nested;
}

export function ImportDialog({
  workspace,
  initialFiles,
  onClose,
  onCommit,
  onRestore,
}: {
  workspace: Workspace;
  initialFiles?: File[];
  onClose: () => void;
  onCommit: (batch: Intake, policy: DuplicatePolicy) => void;
  onRestore: (file: File) => Promise<void>;
}) {
  const picker = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'files' | 'paste'>('files');
  const [pendingFiles, setPendingFiles] = useState<File[]>(initialFiles ?? []);
  const [path, setPath] = useState('New notebook.md');
  const [source, setSource] = useState('');
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<Intake>();
  const [policy, setPolicy] = useState<DuplicatePolicy>('skip');
  const [error, setError] = useState('');
  const duplicates = batch ? duplicateCount(workspace, batch) : 0;
  async function inspect(files: File[]) {
    if (!files.length) return;
    setBusy(true);
    setError('');
    try {
      setBatch(await intakeFiles(files));
    } catch {
      setError('The selected files could not be read. Try choosing them again.');
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (tab === 'paste') {
      try {
        const file = fromText(/\.(md|markdown)$/i.test(path) ? path : path + '.md', source);
        setBatch({ docs: [file], assets: [], errors: [] });
        setError('');
        setTab('files');
      } catch (failure) {
        setError((failure as Error).message);
      }
      return;
    }
    if (batch) onCommit(batch, policy);
    else await inspect(pendingFiles);
  }
  return (
    <Modal title="Import materials" onClose={busy ? () => undefined : onClose} wide>
      <form onSubmit={(event) => void submit(event)} className="dialog-form">
        <div className="dialog-tabs">
          <button
            type="button"
            className={tab === 'files' ? 'active' : ''}
            onClick={() => {
              setTab('files');
              setError('');
            }}
          >
            <Upload size={16} /> Files and folders
          </button>
          <button
            type="button"
            className={tab === 'paste' ? 'active' : ''}
            onClick={() => {
              setTab('paste');
              setError('');
            }}
          >
            <FilePlus size={16} /> Write or paste
          </button>
        </div>
        {tab === 'files' && !batch && (
          <>
            <div
              className="drop-zone"
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                event.stopPropagation();
                if (busy) return;
                void droppedFiles(event.dataTransfer)
                  .then((files) => {
                    setPendingFiles(files);
                    return inspect(files);
                  })
                  .catch(() => setError('The dropped folder could not be read. Try the folder picker.'));
              }}
            >
              <span className="drop-illustration">
                <FolderOpen size={29} />
              </span>
              <strong>{busy ? 'Reading files…' : 'Drop Markdown, a folder, or a ZIP here'}</strong>
              <p>Include local images alongside your Markdown to preserve relative links.</p>
              <div>
                <button
                  className="button primary"
                  type="button"
                  disabled={busy}
                  onClick={() => picker.current?.click()}
                >
                  <Upload size={16} /> Choose files
                </button>
                <button className="button" type="button" disabled={busy} onClick={() => folder.current?.click()}>
                  <FolderOpen size={16} /> Choose folder
                </button>
              </div>
            </div>
            {pendingFiles.length > 0 && !busy && (
              <button className="button" type="submit">
                Inspect {pendingFiles.length} selected files
              </button>
            )}
          </>
        )}
        {tab === 'paste' && (
          <>
            <label className="field">
              Filename or folder path
              <input value={path} onChange={(e) => setPath(e.target.value)} required />
            </label>
            <label className="field">
              Markdown
              <textarea
                className="source-editor"
                required
                rows={9}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="# A new study note"
                dir="auto"
              />
            </label>
          </>
        )}
        {tab === 'files' && batch && (
          <div className="import-summary">
            <h3>Import preview</h3>
            <p>
              {batch.docs.length} Markdown {batch.docs.length === 1 ? 'document' : 'documents'} ·{' '}
              {batch.assets.length} {batch.assets.length === 1 ? 'attachment' : 'attachments'}
            </p>
            <ul>
              {batch.docs.slice(0, 8).map((item) => (
                <li key={item.id}>{item.path}</li>
              ))}
              {batch.docs.length > 8 && <li>And {batch.docs.length - 8} more</li>}
            </ul>
            {!!duplicates && (
              <label className="field">
                {duplicates} duplicate {duplicates === 1 ? 'file' : 'files'}
                <select value={policy} onChange={(e) => setPolicy(e.target.value as DuplicatePolicy)}>
                  <option value="skip">Skip duplicates</option>
                  <option value="keep">Keep both copies</option>
                  <option value="update">Update matching paths and keep study records</option>
                </select>
              </label>
            )}
            {!!batch.errors.length && (
              <details className="import-errors" open>
                <summary>{batch.errors.length} files could not be imported</summary>
                <ul>
                  {batch.errors.slice(0, 100).map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </details>
            )}
            {batch.assets.length > 0 && !batch.docs.length && (
              <p>
                <Image size={15} /> These assets can be used by existing Markdown at matching paths.
              </p>
            )}
          </div>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept=".md,.markdown,.zip,.pdf,.csv,.txt,.json,image/*,audio/*,video/*"
          onChange={(e) => void inspect(Array.from(e.target.files ?? []))}
        />
        <input
          ref={folder}
          type="file"
          hidden
          multiple
          {...{ webkitdirectory: '' }}
          onChange={(e) => void inspect(Array.from(e.target.files ?? []))}
        />
        <input
          ref={backup}
          type="file"
          hidden
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void onRestore(file).catch((failure) => setError((failure as Error).message));
          }}
        />
        <div className="dialog-footer">
          <button type="button" className="text-button" onClick={() => backup.current?.click()} disabled={busy}>
            <Archive size={16} /> Restore a backup
          </button>
          {tab === 'paste' && (
            <button className="button primary" type="submit">
              Preview Markdown
            </button>
          )}
          {tab === 'files' && batch && (
            <div>
              <button
                className="button"
                type="button"
                onClick={() => {
                  setBatch(undefined);
                  setPendingFiles([]);
                }}
              >
                Choose again
              </button>
              <button
                className="button primary"
                type="submit"
                disabled={(!batch.docs.length && !batch.assets.length) || busy}
              >
                Import to library
              </button>
            </div>
          )}
        </div>
      </form>
    </Modal>
  );
}

export function CardDialog({
  docs,
  docId,
  section,
  anchor,
  onClose,
  onSave,
}: {
  docs: StudyDocument[];
  docId: string;
  section: string;
  anchor?: Anchor;
  onClose: () => void;
  onSave: (docId: string, section: string, question: string, answer: string, kind: Card['kind']) => void;
}) {
  const [selected, setSelected] = useState(docId || docs[0]?.id || '');
  const [kind, setKind] = useState<Card['kind']>('Q&A');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState(anchor?.quote ?? '');
  return (
    <Modal title="Create flashcard" onClose={onClose}>
      {docs.length ? (
        <form
          className="dialog-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (selected && question.trim() && answer.trim())
              onSave(selected, selected === docId ? section : '', question.trim(), answer.trim(), kind);
          }}
        >
          <div className="field-pair">
            <label className="field">
              Document
              <select value={selected} onChange={(e) => setSelected(e.target.value)}>
                {docs.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.title}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Card type
              <select
                value={kind}
                onChange={(e) => {
                  const next = e.target.value as Card['kind'];
                  setKind(next);
                  if (next === 'Fill in the blank' && !question && anchor) setQuestion('… _____ …');
                }}
              >
                <option>Q&A</option>
                <option>Fill in the blank</option>
              </select>
            </label>
          </div>
          <label className="field">
            {kind === 'Q&A' ? 'Question' : 'Prompt with a blank'}
            <textarea
              dir="auto"
              required
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={3}
              placeholder={
                kind === 'Q&A' ? 'What do you want to remember?' : 'Use _____ to mark the missing answer.'
              }
            />
          </label>
          <label className="field">
            Reference answer
            <textarea dir="auto" required value={answer} onChange={(e) => setAnswer(e.target.value)} rows={4} />
          </label>
          <div className="dialog-footer end">
            <button type="button" className="button" onClick={onClose}>
              Cancel
            </button>
            <button className="button primary" disabled={!question.trim() || !answer.trim()}>
              Save flashcard
            </button>
          </div>
        </form>
      ) : (
        <p>Import a document before creating a flashcard.</p>
      )}
    </Modal>
  );
}

export function NoteDialog({
  note,
  anchor,
  onSave,
  onDelete,
  onClose,
}: {
  note?: Annotation;
  anchor: Anchor;
  onSave: (note: string, color: Annotation['color']) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [text, setText] = useState(note?.note ?? '');
  const [color, setColor] = useState<Annotation['color']>(note?.color ?? 'yellow');
  const needsText = !note || note.kind === 'note';
  const canSave = !needsText || Boolean(text.trim());
  return (
    <Modal title={note ? 'Edit study note' : 'Add a margin note'} onClose={onClose} className="note-composer">
      <form
        className="dialog-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSave) onSave(text.trim(), color);
        }}
      >
        <div className={'note-context mark-' + color}>
          <StickyNote size={19} aria-hidden="true" />
          <blockquote className="note-preview" dir="auto">
            {anchor.quote}
          </blockquote>
        </div>
        <label className={'field note-paper mark-' + color}>
          Your note
          <textarea
            rows={4}
            dir="auto"
            autoFocus
            value={text}
            required={needsText}
            placeholder="Write a thought or question…"
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <label className="field">
          Color
          <select value={color} onChange={(e) => setColor(e.target.value as Annotation['color'])}>
            {highlightColors.map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <div className="dialog-footer">
          <div>
            {onDelete && (
              <button type="button" className="text-button danger" onClick={onDelete}>
                Delete annotation
              </button>
            )}
          </div>
          <button className="button primary" disabled={!canSave}>
            Save note
          </button>
        </div>
        <p className="note-storage">
          <HardDrive size={13} /> Saves on this device
        </p>
      </form>
    </Modal>
  );
}

export function SettingsDialog({
  workspace,
  appearance,
  onClose,
  onPreference,
  onExport,
  onRestore,
  onShortcuts,
}: {
  workspace: Workspace;
  appearance?: boolean;
  onClose: () => void;
  onPreference: (value: Partial<Preferences>) => void;
  onExport: () => void;
  onRestore: (file: File) => Promise<void>;
  onShortcuts: () => void;
}) {
  const [tab, setTab] = useState(appearance ? 'Reading' : 'Workspace');
  const backup = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const prefs = workspace.prefs;
  const installStatus = useSyncExternalStore(subscribeToInstall, desktopInstallStatus);
  const range = (
    label: string,
    key: 'fontSize' | 'lineHeight' | 'spacing' | 'width' | 'codeSize' | 'handwritingSize',
    min: number,
    max: number,
    step = 1,
  ) => (
    <label className="field range-field">
      <span>
        {label}
        <output>{prefs[key]}</output>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={prefs[key]}
        onChange={(e) => onPreference({ [key]: Number(e.target.value) })}
      />
    </label>
  );
  return (
    <Modal title={appearance ? 'Reading appearance' : 'Settings'} onClose={onClose} wide>
      <div className="dialog-tabs settings-tabs">
        {(
          [
            ['Reading', BookOpen],
            ['Workspace', HardDrive],
            ['Highlights', Pencil],
          ] as const
        ).map(([value, Icon]) => (
          <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)}>
            <Icon size={16} />
            {value}
          </button>
        ))}
      </div>
      {tab === 'Reading' && (
        <div className="dialog-form settings-content">
          <div className="mode-options">
            {readingModes.map((mode) => (
              <button
                className={'mode-option mode-' + mode.toLowerCase().replaceAll(' ', '-')}
                aria-pressed={prefs.mode === mode}
                key={mode}
                onClick={() => onPreference({ mode })}
              >
                <span>Aa</span>
                {mode}
              </button>
            ))}
          </div>
          <div className="field-pair">
            {range('Text size', 'fontSize', 14, 26)}
            {range('Line height', 'lineHeight', 1.4, 2.2, 0.05)}
            {range('Paragraph spacing', 'spacing', 8, 36)}
            {range('Reading width', 'width', 580, 1100, 10)}
            {range('Code size', 'codeSize', 11, 22)}
            {range('Handwriting size', 'handwritingSize', 18, 34)}
          </div>
          <div className="field-pair">
            <label className="field">
              Body typeface
              <select
                value={prefs.font}
                onChange={(e) => onPreference({ font: e.target.value as Preferences['font'] })}
              >
                <option>Sans-serif</option>
                <option>Serif</option>
              </select>
            </label>
            <label className="field">
              Paper
              <select
                value={prefs.paper}
                onChange={(e) => onPreference({ paper: e.target.value as Preferences['paper'] })}
              >
                <option>Plain</option>
                <option>Lined</option>
                <option>Dotted</option>
              </select>
            </label>
            <label className="field">
              Density
              <select
                value={prefs.density}
                onChange={(e) => onPreference({ density: e.target.value as Preferences['density'] })}
              >
                <option>Comfortable</option>
                <option>Compact</option>
              </select>
            </label>
            <div>
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={prefs.handwritten}
                  onChange={(e) => onPreference({ handwritten: e.target.checked })}
                />{' '}
                Handwritten headings and notes
              </label>
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={prefs.pageNumbers}
                  onChange={(e) => onPreference({ pageNumbers: e.target.checked })}
                />{' '}
                Page numbers
              </label>
            </div>
          </div>
        </div>
      )}
      {tab === 'Workspace' && (
        <div className="dialog-form settings-content">
          <h3>Storage and backups</h3>
          <p>
            Quillfold saves to this device. Export a workspace backup before clearing data, reinstalling, or moving
            to another device.
          </p>
          <div className="flat-actions">
            <button className="button primary" onClick={onExport}>
              <Download size={16} /> Export workspace
            </button>
            <button className="button" onClick={() => backup.current?.click()}>
              <Archive size={16} /> Restore backup
            </button>
          </div>
          <input
            ref={backup}
            type="file"
            hidden
            accept=".json,application/json"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              setError('');
              if (file) void onRestore(file).catch((failure) => setError((failure as Error).message));
            }}
          />
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <section className="desktop-install">
            <MonitorDown size={19} aria-hidden="true" />
            <div>
              <h3>Install the app</h3>
              <p>
                {installStatus === 'installed'
                  ? 'You’re using the standalone app. Your notebook is available offline.'
                  : 'Open Quillfold from your home screen or Start, with your notebook available offline.'}
              </p>
              {installStatus === 'available' && (
                <button
                  className="button"
                  onClick={() => {
                    void installDesktop().catch(() =>
                      setError('Use the Install app option in your browser menu.'),
                    );
                  }}
                >
                  Install Quillfold
                </button>
              )}
              {installStatus === 'browser' && (
                <p>
                  On iPhone, use Safari’s Share menu and choose Add to Home Screen. In Chrome or Edge, use the
                  install option in the browser menu.
                </p>
              )}
            </div>
          </section>
          <h3>Study tools</h3>
          <div className="tool-toggles">
            {['Timer', 'Scratchpad', 'Checklist'].map((tool) => (
              <label className="switch-row" key={tool}>
                <input
                  type="checkbox"
                  checked={!prefs.hiddenTools.includes(tool)}
                  onChange={(e) =>
                    onPreference({
                      hiddenTools: e.target.checked
                        ? prefs.hiddenTools.filter((item) => item !== tool)
                        : [...prefs.hiddenTools, tool],
                    })
                  }
                />{' '}
                {tool}
              </label>
            ))}
          </div>
          <button className="button" onClick={onShortcuts}>
            <Keyboard size={16} /> Keyboard shortcuts
          </button>
        </div>
      )}
      {tab === 'Highlights' && (
        <div className="dialog-form settings-content">
          {highlightColors.map((color) => (
            <label className="field color-label" key={color}>
              <span className={'swatch mark-' + color} />
              {color}
              <input
                value={prefs.colorLabels[color]}
                onChange={(e) => onPreference({ colorLabels: { ...prefs.colorLabels, [color]: e.target.value } })}
              />
            </label>
          ))}
        </div>
      )}
    </Modal>
  );
}
