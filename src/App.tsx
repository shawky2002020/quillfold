import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  BookOpenText,
  Brain,
  ChartNoAxesColumn,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  CloudOff,
  Command,
  Keyboard,
  LibraryBig,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Timer as TimerIcon,
  Upload,
  X,
} from 'lucide-react';
import { CardDialog, droppedFiles, ImportDialog, NoteDialog, SettingsDialog } from './dialogs';
import { fromText, mergeIntake, type DuplicatePolicy, type Intake } from './importer';
import { Library, LibrarySidebar, type LibraryFilter } from './library';
import { analyze } from './markdown';
import {
  emptyProgress,
  formatTime,
  id,
  newCard,
  type Anchor,
  type Annotation,
  type Preferences,
  type StudyDocument,
  type Update,
  type Workspace,
} from './model';
import { download, loadWorkspace, parseWorkspace, saveWorkspace } from './persistence';
import { Reader, type Location } from './reader';
import { Progress, Revision } from './review';
import { starter } from './samples';
import { SearchDialog } from './search';
import { indexFor } from './search-cache';
import { isDesktop } from './install-app';
import { isMobileApp, selectionFeedback } from './native';
import { StudyTools, clockLabel, secondsRemaining, type Timer } from './study-tools';
import { Empty, IconButton, Modal } from './ui';

const tabs = [
  ['Library', LibraryBig],
  ['Reader', BookOpen],
  ['Revision', Brain],
  ['Progress', ChartNoAxesColumn],
] as const;
type Tab = (typeof tabs)[number][0];
type Popup =
  | { type: 'import'; files?: File[] }
  | { type: 'settings'; appearance?: boolean }
  | { type: 'search'; currentDoc?: string }
  | { type: 'card'; anchor?: Anchor }
  | { type: 'note'; anchor: Anchor; note?: Annotation }
  | { type: 'manage'; doc: StudyDocument }
  | { type: 'confirm'; title: string; detail: string; action: string; run: () => void }
  | { type: 'shortcuts' | 'tools' };

function hashLocation(workspace: Workspace): Pick<Location, 'docId' | 'section'> {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const docId = params.get('doc');
  const section = params.get('section');
  if (docId && workspace.docs.some((doc) => doc.id === docId)) return { docId, section: section ?? undefined };
  return { docId: workspace.selected || workspace.docs[0]?.id || '' };
}

function messages(error: unknown) {
  if (error instanceof Error && /quota|space/i.test(error.name + ' ' + error.message))
    return 'Storage is full. Export a backup and free some browser storage before trying again.';
  return 'A local save failed. Export your workspace before reloading, then try again.';
}

export default function App() {
  const [workspace, setWorkspace] = useState<Workspace>();
  const latest = useRef<Workspace>(undefined);
  const [loadError, setLoadError] = useState('');
  const [screen, setScreen] = useState<Tab>('Reader');
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [location, setLocation] = useState<Location>({ docId: '', marker: 0 });
  const [current, setCurrent] = useState('');
  const [focus, setFocus] = useState(false);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const [mobile, setMobile] = useState(false);
  const [popup, setPopup] = useState<Popup>();
  const [selection, setSelection] = useState<Anchor>();
  const [notice, setNotice] = useState('');
  const [storageWarning, setStorageWarning] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [timer, setTimer] = useState<Timer>();
  const [now, setNow] = useState(Date.now());
  const [dropping, setDropping] = useState(false);
  const [historyPoint, setHistoryPoint] = useState({ index: 0, last: 0 });
  const drag = useRef(0);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const doc =
    workspace?.docs.find((item) => item.id === location.docId) ??
    workspace?.docs.find((item) => item.id === workspace.selected);
  const searchDocs = workspace?.docs;
  const searchNotes = workspace?.annotations;
  const searchCards = workspace?.cards;

  useEffect(() => {
    if (!searchDocs || !searchNotes || !searchCards) return;
    const warm = () => indexFor({ docs: searchDocs, annotations: searchNotes, cards: searchCards });
    if ('requestIdleCallback' in window) {
      const idle = requestIdleCallback(warm, { timeout: 1200 });
      return () => cancelIdleCallback(idle);
    }
    const timer = setTimeout(warm, 450);
    return () => clearTimeout(timer);
  }, [searchDocs, searchNotes, searchCards]);

  const notify = useCallback((message: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(''), 6500);
  }, []);

  const update: Update = useCallback((operation) => {
    if (!latest.current) return;
    const next = operation(latest.current);
    if (next === latest.current) return;
    latest.current = next;
    setWorkspace(next);
    void saveWorkspace(operation).catch((error) => setStorageWarning(messages(error)));
  }, []);

  function installState(value: Workspace) {
    const target = hashLocation(value);
    const doc = value.docs.find((entry) => entry.id === target.docId);
    if (doc && !window.location.hash)
      window.history.replaceState(window.history.state, '', '#doc=' + encodeURIComponent(doc.id));
    latest.current = value;
    setWorkspace(value);
    setLocation({ ...target, marker: Date.now() });
    setCurrent(
      target.section || value.progress[target.docId]?.section || (doc ? analyze(doc).headings[0]?.id : '') || '',
    );
  }

  useEffect(() => {
    let live = true;
    window.history.replaceState({ studyIndex: 0 }, '', window.location.href);
    void loadWorkspace(starter)
      .then((value) => {
        if (live) installState(value);
      })
      .catch(() => {
        if (live)
          setLoadError(
            'The local workspace could not be opened. Check that this browser allows site storage, then reload.',
          );
      });
    const network = () => setOnline(navigator.onLine);
    window.addEventListener('online', network);
    window.addEventListener('offline', network);
    return () => {
      live = false;
      window.removeEventListener('online', network);
      window.removeEventListener('offline', network);
    };
  }, []);

  const openLocation = useCallback(
    (docId: string, section?: string, history = true) => {
      const previous = latest.current;
      const nextDoc = previous?.docs.find((item) => item.id === docId);
      if (!previous || !nextDoc) return;
      const headings = analyze(nextDoc).headings;
      const actual =
        section && headings.some((heading) => heading.id === section) ? section : section === '' ? '' : undefined;
      if (history) {
        const index = Number(window.history.state?.studyIndex ?? 0);
        if (!window.location.hash && previous.selected && previous.selected !== docId)
          window.history.replaceState({ studyIndex: index }, '', '#doc=' + encodeURIComponent(previous.selected));
        const hash =
          '#doc=' +
          encodeURIComponent(docId) +
          (actual !== undefined ? '&section=' + encodeURIComponent(actual) : '');
        if (window.location.hash !== hash) {
          window.history.pushState({ studyIndex: index + 1 }, '', hash);
          setHistoryPoint({ index: index + 1, last: index + 1 });
        }
      }
      setLocation((old) => ({ docId, section: actual, marker: old.marker + 1 }));
      setCurrent(actual || previous.progress[docId]?.section || headings[0]?.id || '');
      setScreen('Reader');
      setMobile(false);
      setSelection(undefined);
      const at = Date.now();
      update((state) => ({
        ...state,
        selected: docId,
        progress: { ...state.progress, [docId]: { ...(state.progress[docId] ?? emptyProgress), updatedAt: at } },
      }));
    },
    [update],
  );

  useEffect(() => {
    const read = () => {
      if (!latest.current) return;
      const index = Number(window.history.state?.studyIndex ?? 0);
      setHistoryPoint((previous) => ({ ...previous, index }));
      const target = hashLocation(latest.current);
      if (target.docId) openLocation(target.docId, target.section, false);
    };
    window.addEventListener('popstate', read);
    return () => window.removeEventListener('popstate', read);
  }, [openLocation]);

  const close = () => setPopup(undefined);
  const openLibrary = (value: LibraryFilter = 'all') => {
    setFilter(value);
    setScreen('Library');
    setMobile(false);
  };
  const showCard = (anchor?: Anchor) => setPopup({ type: 'card', anchor });
  function changeScreen(tab: Tab) {
    if (screen !== tab) selectionFeedback();
    setScreen(tab);
    setMobile(false);
    setSelection(undefined);
    if (tab === 'Library') setFilter('all');
  }
  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target as HTMLElement | null;
      if (event.key === 'Escape' && !popup) {
        if (selection) setSelection(undefined);
        else if (mobile) setMobile(false);
        else if (focus) setFocus(false);
        else return;
        event.preventDefault();
        return;
      }
      if (popup || target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (mod && !event.altKey && !event.shiftKey && key === 'k') {
        event.preventDefault();
        setPopup({ type: 'search' });
      } else if (mod && !event.altKey && !event.shiftKey && key === 'f' && screen === 'Reader' && doc) {
        event.preventDefault();
        setPopup({ type: 'search', currentDoc: doc.id });
      } else if (mod && !event.altKey && !event.shiftKey && key === 'o') {
        event.preventDefault();
        setPopup({ type: 'import' });
      } else if (
        event.altKey &&
        !mod &&
        screen === 'Reader' &&
        (key === 'arrowleft' || key === 'arrowright') &&
        doc
      ) {
        const headings = analyze(doc).headings;
        const index = headings.findIndex((heading) => heading.id === current) + (key === 'arrowleft' ? -1 : 1);
        if (headings[index]) {
          event.preventDefault();
          openLocation(doc.id, headings[index].id);
        }
      } else if (!mod && !event.altKey && event.key === '?') {
        event.preventDefault();
        setPopup({ type: 'shortcuts' });
      }
    };
    window.addEventListener('keydown', keyboard);
    return () => window.removeEventListener('keydown', keyboard);
  }, [popup, screen, doc, current, openLocation, mobile, focus, selection]);

  useEffect(() => {
    if (!isMobileApp) return;
    const listener = import('@capacitor/app').then(({ App }) =>
      App.addListener('backButton', () => {
        const dialog = document.querySelector('dialog[open]');
        if (dialog) {
          dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
        } else if (window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }))) {
          if (Number(history.state?.studyIndex ?? 0) > 0) history.back();
          else void App.minimizeApp();
        }
      }),
    );
    return () => {
      void listener.then((handle) => handle.remove());
    };
  }, []);

  const finishTimer = useCallback(() => {
    if (!timer) return;
    const at = Date.now();
    const seconds = timer.duration - secondsRemaining(timer, at);
    setTimer(undefined);
    if (seconds <= 0) return;
    update((previous) =>
      previous.docs.some((item) => item.id === timer.docId)
        ? { ...previous, sessions: [...previous.sessions, { at, seconds, docId: timer.docId }] }
        : previous,
    );
    notify('Study session saved · ' + formatTime(seconds));
  }, [timer, update, notify]);
  useEffect(() => {
    if (!timer || timer.paused) return;
    const interval = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (secondsRemaining(timer, time) === 0) finishTimer();
    }, 500);
    return () => clearInterval(interval);
  }, [timer, finishTimer]);

  function addAnnotation(anchor: Anchor, kind: Annotation['kind'], color?: Annotation['color']) {
    if (!doc) return;
    if (kind === 'note') {
      setPopup({ type: 'note', anchor });
      return;
    }
    const record: Annotation = {
      id: id(),
      docId: doc.id,
      anchor,
      kind,
      color: color ?? (kind === 'confusing' ? 'orange' : 'yellow'),
      note: '',
      createdAt: Date.now(),
    };
    update((previous) => ({ ...previous, annotations: [...previous.annotations, record] }));
    notify(
      kind === 'bookmark'
        ? 'Bookmark saved'
        : kind === 'confusing'
          ? 'Marked for revision'
          : kind === 'important'
            ? 'Marked important'
            : kind === 'underline'
              ? 'Underline saved'
              : 'Highlight saved',
    );
  }

  function importBatch(batch: Intake, policy: DuplicatePolicy) {
    if (!latest.current) return;
    const result = mergeIntake(latest.current, batch, policy);
    update((previous) => mergeIntake(previous, batch, policy).workspace);
    setPopup(undefined);
    if (result.count) openLocation(result.workspace.selected);
    notify(
      result.count +
        ' ' +
        (result.count === 1 ? 'document' : 'documents') +
        ' imported' +
        (batch.errors.length
          ? ' · ' + batch.errors.length + ' skipped or unreadable'
          : batch.assets.length
            ? ' · ' + batch.assets.length + ' attachments processed'
            : ''),
    );
  }

  async function restore(file: File) {
    if (file.size > 250 * 1024 * 1024) throw new Error('This workspace backup exceeds 250 MB.');
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      throw new Error('This file is not a readable workspace backup.');
    }
    const restored = parseWorkspace(data);
    setPopup({
      type: 'confirm',
      title: 'Replace this workspace?',
      detail:
        'Restore ' +
        restored.docs.length +
        ' documents and their study records from this backup. This replaces the current library and progress. Export the current workspace first if you need a copy.',
      action: 'Restore workspace',
      run: () => {
        void saveWorkspace(() => restored)
          .then(() => {
            window.history.replaceState({ studyIndex: 0 }, '', window.location.pathname + window.location.search);
            setHistoryPoint({ index: 0, last: 0 });
            setStorageWarning('');
            setTimer(undefined);
            installState(restored);
            setScreen(restored.docs.length ? 'Reader' : 'Library');
            close();
            notify('Workspace restored');
          })
          .catch((error) => notify(messages(error)));
      },
    });
  }

  function exportWorkspace() {
    if (!latest.current) return;
    const name = 'quillfold-' + new Date().toLocaleDateString('en-CA') + '.json';
    void download(name, new Blob([JSON.stringify(latest.current)], { type: 'application/json' }))
      .then(() => {
        if (!isMobileApp) notify('Workspace backup downloaded');
      })
      .catch(() => notify('The backup could not be exported.'));
  }
  function preference(prefs: Partial<Preferences>) {
    update((previous) => ({ ...previous, prefs: { ...previous.prefs, ...prefs } }));
  }

  function deleteDoc(target: StudyDocument) {
    setPopup({
      type: 'confirm',
      title: 'Delete this document?',
      detail: 'Delete “' + target.title + '” and its notes, flashcards, and study history from this device.',
      action: 'Delete document',
      run: () => {
        const previous = latest.current!;
        const selected =
          previous.selected === target.id
            ? (previous.docs.find((entry) => entry.id !== target.id)?.id ?? '')
            : previous.selected;
        update((value) => {
          const progress = { ...value.progress };
          delete progress[target.id];
          return {
            ...value,
            selected,
            progress,
            docs: value.docs.filter((item) => item.id !== target.id),
            annotations: value.annotations.filter((item) => item.docId !== target.id),
            cards: value.cards.filter((item) => item.docId !== target.id),
            collections: value.collections.map((item) => ({
              ...item,
              docIds: item.docIds.filter((id) => id !== target.id),
            })),
            reviewLog: value.reviewLog.filter((item) => item.docId !== target.id),
            sessions: value.sessions.filter((item) => item.docId !== target.id),
          };
        });
        if (timer?.docId === target.id) setTimer(undefined);
        if (selected && location.docId === target.id) openLocation(selected);
        if (!selected) openLibrary();
        close();
        notify('Document deleted');
      },
    });
  }

  if (!workspace)
    return (
      <main className="startup">
        <span className="brand-logo">
          <BookOpenText size={22} />
        </span>
        <h1>Quillfold</h1>
        <p>{loadError || 'Opening your notebook…'}</p>
        {loadError && (
          <button className="button primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        )}
      </main>
    );
  const focusedReader = focus && screen === 'Reader';
  const navigatorTabs = tabs.map(([tab, Icon]) => (
    <button
      key={tab}
      className={screen === tab ? 'active' : ''}
      aria-current={screen === tab ? 'page' : undefined}
      onClick={() => changeScreen(tab)}
    >
      <span className="tab-icon">
        <Icon size={18} />
      </span>
      <span>{tab}</span>
    </button>
  ));
  return (
    <div
      className={
        'app ' +
        (isDesktop ? 'desktop-shell ' : '') +
        (focusedReader ? 'app-focus ' : '') +
        (left ? '' : 'app-no-library')
      }
      onDragEnter={(event) => {
        if (popup || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        drag.current++;
        setDropping(true);
      }}
      onDragOver={(event) => {
        if (!popup && event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDragLeave={() => {
        if (drag.current > 0 && --drag.current === 0) setDropping(false);
      }}
      onDrop={(event) => {
        if (popup || !event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        drag.current = 0;
        setDropping(false);
        void droppedFiles(event.dataTransfer)
          .then((files) => setPopup({ type: 'import', files }))
          .catch(() => notify('The dropped folder could not be read. Try the folder picker.'));
      }}
    >
      <header className="topbar">
        <div className="top-brand">
          <IconButton label="Open library menu" className="mobile-library" onClick={() => setMobile(!mobile)}>
            <Menu size={20} />
          </IconButton>
          <button className="brand" onClick={() => openLibrary()}>
            <span className="brand-logo">
              <BookOpenText size={19} strokeWidth={1.8} />
            </span>
            <span>Quillfold</span>
          </button>
        </div>
        <nav className="top-nav" aria-label="Main navigation">
          {navigatorTabs}
        </nav>
        <div className="top-actions">
          <button
            className="global-search"
            aria-label="Search workspace"
            onClick={() => setPopup({ type: 'search' })}
          >
            <Search size={17} />
            <span>Search workspace</span>
            <kbd>
              <Command size={11} /> K
            </kbd>
          </button>
          {!workspace.prefs.hiddenTools.includes('Timer') && (
            <button
              className={'study-clock ' + (timer ? 'running' : '')}
              onClick={() => setPopup({ type: 'tools' })}
              aria-label="Open study tools"
            >
              <TimerIcon size={17} />
              <span>{clockLabel(timer ? secondsRemaining(timer, now) : workspace.prefs.timer * 60)}</span>
            </button>
          )}
          <IconButton label="Settings" onClick={() => setPopup({ type: 'settings' })}>
            <Settings size={19} />
          </IconButton>
        </div>
      </header>
      <div className="app-body">
        {!focusedReader && (
          <LibrarySidebar
            workspace={workspace}
            active={screen === 'Reader' ? (doc?.id ?? '') : ''}
            mobile={mobile}
            filter={screen === 'Library' ? filter : undefined}
            onNavigate={openLocation}
            onLibrary={openLibrary}
            onImport={() => setPopup({ type: 'import' })}
            onClose={() => setMobile(false)}
            onSettings={() => setPopup({ type: 'settings' })}
          />
        )}
        <main className="main-area">
          <div className="workspace-bar">
            <IconButton
              label={left ? 'Collapse library' : 'Expand library'}
              className="desktop-library"
              aria-pressed={!left}
              onClick={() => setLeft(!left)}
            >
              {left ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
            </IconButton>
            <div className="history-nav">
              <IconButton
                label="Back in reading history"
                disabled={!historyPoint.index}
                onClick={() => window.history.back()}
              >
                <ChevronLeft size={17} />
              </IconButton>
              <IconButton
                label="Forward in reading history"
                disabled={historyPoint.index >= historyPoint.last}
                onClick={() => window.history.forward()}
              >
                <ChevronRight size={17} />
              </IconButton>
            </div>
            {!online && (
              <span className="offline-label">
                <CloudOff size={16} /> Offline
              </span>
            )}
          </div>
          {screen === 'Reader' &&
            (doc ? (
              <Reader
                workspace={workspace}
                doc={doc}
                update={update}
                location={location}
                navigate={openLocation}
                notify={notify}
                sideOpen={right}
                toggleSide={() => setRight(!right)}
                focus={focus}
                setFocus={setFocus}
                onSettings={() => setPopup({ type: 'settings', appearance: true })}
                onLibrary={() => openLibrary()}
                onAnnotate={addAnnotation}
                onCreateCard={showCard}
                onEditNote={(note) => setPopup({ type: 'note', anchor: note.anchor, note })}
                current={current}
                setCurrent={setCurrent}
                selection={selection}
                setSelection={setSelection}
              />
            ) : (
              <div className="workspace-screen">
                <Empty title="Open a notebook">
                  <button className="button primary" onClick={() => setPopup({ type: 'import' })}>
                    <Upload size={16} /> Import Markdown
                  </button>
                </Empty>
              </div>
            ))}
          {screen === 'Library' && (
            <Library
              workspace={workspace}
              filter={filter}
              onNavigate={openLocation}
              onImport={() => setPopup({ type: 'import' })}
              onManage={(value) => setPopup({ type: 'manage', doc: value })}
              update={update}
              onFilter={openLibrary}
            />
          )}
          {screen === 'Revision' && (
            <Revision
              workspace={workspace}
              update={update}
              onCreate={() => showCard()}
              onNavigate={openLocation}
            />
          )}
          {screen === 'Progress' && (
            <Progress
              workspace={workspace}
              onNavigate={openLocation}
              onTools={() => setPopup({ type: 'tools' })}
            />
          )}
        </main>
      </div>
      <nav className="phone-tabs" aria-label="Main navigation">
        {navigatorTabs}
      </nav>
      {popup?.type === 'import' && (
        <ImportDialog
          workspace={workspace}
          initialFiles={popup.files}
          onClose={close}
          onCommit={importBatch}
          onRestore={restore}
        />
      )}
      {popup?.type === 'settings' && (
        <SettingsDialog
          appearance={popup.appearance}
          workspace={workspace}
          onClose={close}
          onPreference={preference}
          onExport={exportWorkspace}
          onRestore={restore}
          onShortcuts={() => setPopup({ type: 'shortcuts' })}
        />
      )}
      {popup?.type === 'search' && (
        <SearchDialog
          workspace={workspace}
          currentDoc={popup.currentDoc}
          onClose={close}
          navigate={openLocation}
          remember={(query) =>
            update((previous) => ({
              ...previous,
              searches: [query.trim(), ...previous.searches.filter((term) => term !== query.trim())].slice(0, 12),
            }))
          }
          actions={[
            { title: 'Import materials', run: () => setPopup({ type: 'import' }) },
            { title: 'Open library', run: () => openLibrary() },
            { title: 'Open revision center', run: () => changeScreen('Revision') },
            { title: 'Open progress center', run: () => changeScreen('Progress') },
            { title: 'Open study tools', run: () => setPopup({ type: 'tools' }) },
            { title: 'Export workspace', run: exportWorkspace },
            { title: 'Keyboard shortcuts', run: () => setPopup({ type: 'shortcuts' }) },
          ]}
        />
      )}
      {popup?.type === 'card' && (
        <CardDialog
          docs={workspace.docs}
          docId={doc?.id ?? ''}
          section={popup.anchor?.section ?? current}
          anchor={popup.anchor}
          onClose={close}
          onSave={(docId, section, question, answer, kind) => {
            const card = newCard(docId, section, question, answer, kind);
            update((previous) => ({ ...previous, cards: [...previous.cards, card] }));
            close();
            notify('Flashcard saved');
          }}
        />
      )}
      {popup?.type === 'note' && doc && (
        <NoteDialog
          note={popup.note}
          anchor={popup.anchor}
          onClose={close}
          onSave={(note, color) => {
            const record: Annotation = popup.note
              ? { ...popup.note, note, color }
              : {
                  id: id(),
                  docId: doc.id,
                  anchor: popup.anchor,
                  color,
                  note,
                  kind: 'note',
                  createdAt: Date.now(),
                };
            update((previous) => ({
              ...previous,
              annotations: popup.note
                ? previous.annotations.map((item) => (item.id === record.id ? record : item))
                : [...previous.annotations, record],
            }));
            close();
            notify('Note saved');
          }}
          onDelete={
            popup.note
              ? () => {
                  const noteId = popup.note!.id;
                  setPopup({
                    type: 'confirm',
                    title: 'Delete this annotation?',
                    detail: 'The selected highlight and any attached note will be removed from your workspace.',
                    action: 'Delete annotation',
                    run: () => {
                      update((previous) => ({
                        ...previous,
                        annotations: previous.annotations.filter((note) => note.id !== noteId),
                      }));
                      close();
                      notify('Annotation deleted');
                    },
                  });
                }
              : undefined
          }
        />
      )}
      {popup?.type === 'manage' && (
        <Manage
          doc={popup.doc}
          onClose={close}
          onDelete={() => deleteDoc(popup.doc)}
          onSave={(path, source, tags) => {
            const fresh = fromText(path, source);
            if (workspace.docs.some((item) => item.id !== popup.doc.id && item.path === fresh.path))
              throw new Error('A document already uses that path.');
            update((previous) => ({
              ...previous,
              docs: previous.docs.map((item) =>
                item.id === popup.doc.id ? { ...fresh, id: item.id, tags } : item,
              ),
            }));
            close();
            notify('Document saved');
          }}
        />
      )}
      {popup?.type === 'confirm' && (
        <Modal title={popup.title} onClose={close}>
          <p className="confirm-detail">{popup.detail}</p>
          <div className="dialog-footer end">
            <button className="button" onClick={close}>
              Cancel
            </button>
            <button className="button danger-button" onClick={popup.run}>
              {popup.action}
            </button>
          </div>
        </Modal>
      )}
      {popup?.type === 'shortcuts' && (
        <Modal title="Keyboard shortcuts" onClose={close}>
          <div className="shortcut-list">
            {(
              [
                ['Search and commands', 'Ctrl / ⌘ + K'],
                ['Search this document', 'Ctrl / ⌘ + F'],
                ['Import materials', 'Ctrl / ⌘ + O'],
                ['Previous section', 'Alt + ←'],
                ['Next section', 'Alt + →'],
                ['Close or exit focus', 'Esc'],
                ['Show shortcuts', '?'],
              ] as const
            ).map(([name, key]) => (
              <div key={name}>
                <span>{name}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
            <p>
              <Keyboard size={16} /> Use Tab to move through buttons and fields.
            </p>
          </div>
        </Modal>
      )}
      {popup?.type === 'tools' && (
        <StudyTools
          workspace={workspace}
          update={update}
          timer={timer}
          now={now}
          stop={finishTimer}
          changeTimer={(value) => {
            setNow(Date.now());
            setTimer(value);
          }}
          onClose={close}
          notify={notify}
        />
      )}
      {notice && (
        <div className="toast" role="status">
          <CircleCheck size={18} />
          <span>{notice}</span>
          <IconButton label="Dismiss message" onClick={() => setNotice('')}>
            <X size={15} />
          </IconButton>
        </div>
      )}
      {storageWarning && (
        <div className="storage-warning" role="alert">
          <span>{storageWarning}</span>
          <button className="button" onClick={exportWorkspace}>
            Export backup
          </button>
          <IconButton label="Dismiss storage warning" onClick={() => setStorageWarning('')}>
            <X size={15} />
          </IconButton>
        </div>
      )}
      {dropping && (
        <div className="global-drop">
          <Upload size={30} /> Drop files to import
        </div>
      )}
    </div>
  );
}

function Manage({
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
  const [path, setPath] = useState(doc.path);
  const [tags, setTags] = useState(doc.tags.join(', '));
  const [source, setSource] = useState(doc.source);
  const [error, setError] = useState('');
  return (
    <Modal title="Manage document" onClose={onClose} wide>
      <form
        className="dialog-form"
        onSubmit={(event) => {
          event.preventDefault();
          try {
            onSave(path, source, [
              ...new Set(
                tags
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
          <input required value={path} onChange={(event) => setPath(event.target.value)} />
        </label>
        <label className="field">
          Tags
          <input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="architecture, exam" />
        </label>
        <label className="field">
          Markdown source
          <textarea
            className="source-editor"
            rows={10}
            value={source}
            onChange={(event) => setSource(event.target.value)}
            required
            dir="auto"
          />
        </label>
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
