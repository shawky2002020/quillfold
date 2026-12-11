import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Focus,
  Highlighter,
  Link2,
  ListTree,
  Maximize,
  PanelRightClose,
  PanelRightOpen,
  PencilLine,
  Plus,
  StickyNote,
  Type,
  Underline,
  X,
} from 'lucide-react';
import { anchorSelection, paintAnnotations, resolveAnnotation } from './anchors';
import { analyze } from './markdown';
import {
  dateLabel,
  emptyProgress,
  folderLabel,
  folderPath,
  highlightColors,
  masteryLevels,
  type Anchor,
  type Annotation,
  type StudyDocument,
  type Update,
  type Workspace,
} from './model';
import { RenderMarkdown } from './render';
import { Empty, IconButton, copyText } from './ui';

export type Location = { docId: string; section?: string; marker: number };

export function Reader({
  article,
  workspace,
  doc,
  location,
  update,
  navigate,
  notify,
  sideOpen,
  toggleSide,
  focus,
  setFocus,
  onSettings,
  onLibrary,
  onManage,
  onAnnotate,
  onCreateCard,
  onEditNote,
  current,
  setCurrent,
  selection,
  setSelection,
}: {
  article: RefObject<HTMLElement | null>;
  workspace: Workspace;
  doc: StudyDocument;
  location: Location;
  update: Update;
  navigate: (docId: string, section?: string) => void;
  notify: (message: string) => void;
  sideOpen: boolean;
  toggleSide: () => void;
  focus: boolean;
  setFocus: (value: boolean) => void;
  onSettings: () => void;
  onLibrary: () => void;
  onManage: () => void;
  onAnnotate: (anchor: Anchor, kind: Annotation['kind'], color?: Annotation['color']) => void;
  onCreateCard: (anchor?: Anchor) => void;
  onEditNote: (note: Annotation) => void;
  current: string;
  setCurrent: (section: string) => void;
  selection: Anchor | undefined;
  setSelection: (anchor: Anchor | undefined) => void;
}) {
  const { headings, minutes } = analyze(doc);
  const prefs = workspace.prefs;
  const folder = folderPath(doc);
  const folderName = folderLabel(folder, workspace.folderNames);
  const progress = workspace.progress[doc.id] ?? emptyProgress;
  const scroller = useRef<HTMLDivElement>(null);
  const lastProgress = useRef(progress);
  const pendingScroll = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const scrollFrame = useRef<number | undefined>(undefined);
  const headingNodes = useRef<HTMLElement[]>([]);
  const progressLine = useRef<HTMLSpanElement>(null);
  const scrollLabel = useRef<HTMLSpanElement>(null);
  const activeHeading = useRef(current);
  const [noteTab, setNoteTab] = useState(false);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [unresolved, setUnresolved] = useState<string[]>([]);
  const [reattach, setReattach] = useState('');
  const [selectionPosition, setSelectionPosition] = useState({ left: 0, top: 0 });
  const [mobilePane, setMobilePane] = useState(false);
  const pane = useRef<HTMLElement>(null);
  const [marginNotes, setMarginNotes] = useState<{ note: Annotation; top: number }[]>([]);
  const docIndex = workspace.docs.findIndex((item) => item.id === doc.id);
  const currentIndex = headings.findIndex((heading) => heading.id === current);
  const onlySection = prefs.sectionMode ? current || headings[0]?.id || '' : '';
  const notes = useMemo(
    () => workspace.annotations.filter((note) => note.docId === doc.id),
    [workspace.annotations, doc.id],
  );
  useEffect(() => {
    if (!mobilePane) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        event.preventDefault();
        setMobilePane(false);
      }
    };
    window.addEventListener('keydown', escape, true);
    pane.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true });
    return () => window.removeEventListener('keydown', escape, true);
  }, [mobilePane]);
  const marked = notes.some((note) => note.kind === 'bookmark' && note.anchor.section === current);
  const paintProgress = useCallback((ratio: number) => {
    const safe = Math.max(0, Math.min(1, ratio));
    if (progressLine.current) progressLine.current.style.transform = `scaleX(${safe})`;
    if (scrollLabel.current) {
      const label = `${Math.round(safe * 100)}% scrolled`;
      if (scrollLabel.current.textContent !== label) scrollLabel.current.textContent = label;
    }
  }, []);

  useLayoutEffect(() => {
    activeHeading.current = current;
  }, [current]);
  useLayoutEffect(() => {
    headingNodes.current = Array.from(article.current?.querySelectorAll<HTMLElement>('[id^="section-"]') ?? []);
  }, [article, doc, onlySection]);
  useLayoutEffect(() => {
    lastProgress.current = progress;
  }, [progress]);
  useEffect(() => {
    const view = scroller.current;
    if (!view) return;
    const section = location.section ?? lastProgress.current.section ?? '';
    const heading = section ? document.getElementById('section-' + section) : undefined;
    if (location.section !== undefined || prefs.sectionMode) {
      view.scrollTop = heading
        ? view.scrollTop + heading.getBoundingClientRect().top - view.getBoundingClientRect().top - 26
        : 0;
      if (location.section) heading?.focus({ preventScroll: true });
    } else {
      view.scrollTop = lastProgress.current.ratio * Math.max(0, view.scrollHeight - view.clientHeight);
    }
    paintProgress(view.scrollTop / Math.max(1, view.scrollHeight - view.clientHeight));
  }, [doc.id, location, prefs.sectionMode, paintProgress]);

  useEffect(() => {
    const element = article.current;
    if (!element) return;
    const missing = paintAnnotations(element, notes);
    setUnresolved(missing);
    const updatePins = () => {
      const top = element.getBoundingClientRect().top;
      const pins: { note: Annotation; top: number }[] = [];
      for (const note of notes.filter((item) => item.note)) {
        const range = resolveAnnotation(element, note.anchor);
        const offset = range ? Math.round(range.getBoundingClientRect().top - top) : -1;
        if (offset > 0 && !pins.some((pin) => Math.abs(pin.top - offset) < 23)) pins.push({ note, top: offset });
      }
      setMarginNotes(pins);
    };
    updatePins();
    const observer = new ResizeObserver(updatePins);
    const body = element.querySelector('.markdown-body');
    if (body) observer.observe(body);
    return () => {
      observer.disconnect();
      if (typeof Highlight !== 'undefined' && CSS.highlights) CSS.highlights.clear();
    };
  }, [article, doc, notes, onlySection]);

  useEffect(() => {
    if (onlySection && current) {
      update(
        (previous) => {
          if (!previous.docs.some((item) => item.id === doc.id)) return previous;
          const existing = previous.progress[doc.id] ?? emptyProgress;
          if (existing.section === current && existing.visited.includes(current)) return previous;
          return {
            ...previous,
            progress: {
              ...previous.progress,
              [doc.id]: {
                ...existing,
                section: current,
                visited: [...new Set([...existing.visited, current])],
                updatedAt: Date.now(),
              },
            },
          };
        },
        { track: false },
      );
    }
  }, [onlySection, current, update, doc.id]);

  useEffect(
    () => () => {
      if (pendingScroll.current) clearTimeout(pendingScroll.current);
      if (scrollFrame.current !== undefined) cancelAnimationFrame(scrollFrame.current);
      scrollFrame.current = undefined;
    },
    [doc.id],
  );

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const showSelection = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const selected = window.getSelection();
        if (!article.current || !selected || selected.isCollapsed) {
          setSelection(undefined);
          return;
        }
        const anchor = anchorSelection(article.current, selected);
        if (!anchor) {
          setSelection(undefined);
          return;
        }
        const rect = selected.getRangeAt(0).getBoundingClientRect();
        if (!(rect.width || rect.height)) return;
        setSelectionPosition({
          left: Math.max(12, Math.min(rect.left, window.innerWidth - Math.min(460, window.innerWidth - 24) - 12)),
          top: Math.max(12, Math.min(rect.bottom + 9, window.innerHeight - 92)),
        });
        setSelection(anchor);
      }, 35);
    };
    document.addEventListener('selectionchange', showSelection);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('selectionchange', showSelection);
    };
  }, [article, setSelection, doc.id]);

  function onScroll() {
    if (scrollFrame.current !== undefined) return;
    scrollFrame.current = requestAnimationFrame(trackScroll);
  }

  function trackScroll() {
    scrollFrame.current = undefined;
    const view = scroller.current;
    if (!view) return;
    const ratio = view.scrollTop / Math.max(1, view.scrollHeight - view.clientHeight);
    paintProgress(ratio);
    if (onlySection) return;
    const nodes = headingNodes.current;
    const threshold = view.getBoundingClientRect().top + 145;
    let start = 0;
    let end = nodes.length;
    while (start < end) {
      const index = (start + end) >>> 1;
      if (nodes[index].getBoundingClientRect().top <= threshold) start = index + 1;
      else end = index;
    }
    const section = nodes[Math.max(0, start - 1)]?.id.slice(8) ?? '';
    if (section !== activeHeading.current) {
      activeHeading.current = section;
      setCurrent(section);
    }
    if (pendingScroll.current) clearTimeout(pendingScroll.current);
    pendingScroll.current = setTimeout(() => {
      const seen = nodes.slice(0, start).map((heading) => heading.id.slice(8));
      update(
        (previous) => {
          if (!previous.docs.some((item) => item.id === doc.id)) return previous;
          const existing = previous.progress[doc.id] ?? emptyProgress;
          const visited = [...new Set([...existing.visited, ...seen])];
          return {
            ...previous,
            progress: {
              ...previous.progress,
              [doc.id]: {
                ...existing,
                ratio: Math.min(1, Math.max(0, ratio)),
                section,
                visited,
                updatedAt: Date.now(),
              },
            },
          };
        },
        { track: false },
      );
    }, 150);
  }

  function selectHeading(section: string) {
    setMobilePane(false);
    navigate(doc.id, section);
  }
  function done() {
    setSelection(undefined);
    window.getSelection()?.removeAllRanges();
  }
  function add(kind: Annotation['kind'], color?: Annotation['color']) {
    if (selection) onAnnotate(selection, kind, color);
    done();
  }
  function moveNote(note: Annotation) {
    if (!article.current || (onlySection && note.anchor.section !== current)) {
      selectHeading(note.anchor.section);
      return;
    }
    const range = resolveAnnotation(article.current, note.anchor);
    if (range && scroller.current) {
      scroller.current.scrollTop +=
        range.getBoundingClientRect().top - scroller.current.getBoundingClientRect().top - 90;
      return;
    }
    selectHeading(note.anchor.section);
  }
  const styles = {
    '--read-size': prefs.fontSize + 'px',
    '--read-leading': prefs.lineHeight,
    '--read-spacing': prefs.spacing + 'px',
    '--read-width': prefs.width + 'px',
    '--code-size': prefs.codeSize + 'px',
    '--hand-size': prefs.handwritingSize + 'px',
    '--read-font':
      prefs.font === 'Serif'
        ? 'Lora, Georgia, "Noto Sans Arabic", serif'
        : '"DM Sans", "Noto Sans Arabic", sans-serif',
  } as CSSProperties;

  return (
    <div
      className={'reader-workspace ' + (focus ? 'reader-focus ' : '') + (sideOpen ? '' : 'reader-no-side')}
      style={styles}
    >
      <div className="reader-main">
        <div className="reader-toolbar">
          <div className="crumbs">
            <button className="text-button crumb-root" onClick={onLibrary}>
              Library
            </button>
            <ChevronRight size={13} />
            <button className="text-button crumb-folder" onClick={onLibrary}>
              {folderName}
            </button>
            <ChevronRight size={13} />
            <span>{doc.title}</span>
          </div>
          <div className="reader-actions">
            <IconButton label="Edit document" onClick={onManage}>
              <PencilLine size={17} />
            </IconButton>
            <IconButton
              label="Copy section link"
              className="optional-action"
              onClick={() =>
                void copyText(
                  new URL(
                    '#doc=' + encodeURIComponent(doc.id) + '&section=' + encodeURIComponent(current),
                    window.location.href,
                  ).href,
                  notify,
                )
              }
            >
              <Link2 size={17} />
            </IconButton>
            <IconButton
              label={marked ? 'Remove section bookmark' : 'Bookmark section'}
              aria-pressed={marked}
              onClick={() => {
                if (marked)
                  update((previous) => ({
                    ...previous,
                    annotations: previous.annotations.filter(
                      (note) =>
                        !(note.docId === doc.id && note.kind === 'bookmark' && note.anchor.section === current),
                    ),
                  }));
                else
                  onAnnotate(
                    {
                      quote: headings[currentIndex]?.title || doc.title,
                      section: current,
                      prefix: '',
                      suffix: '',
                      offset: 0,
                    },
                    'bookmark',
                  );
              }}
            >
              <Bookmark size={17} fill={marked ? 'currentColor' : 'none'} />
            </IconButton>
            <IconButton label="Reading appearance" onClick={onSettings}>
              <Type size={18} />
            </IconButton>
            <span className="toolbar-rule" />
            <IconButton
              label={focus ? 'Exit focus mode' : 'Enter focus mode'}
              aria-pressed={focus}
              onClick={() => setFocus(!focus)}
            >
              {focus ? <Maximize size={16} /> : <Focus size={18} />}
            </IconButton>
            <IconButton
              label={sideOpen ? 'Collapse outline' : 'Expand outline'}
              className="desktop-outline"
              onClick={toggleSide}
            >
              {sideOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
            </IconButton>
            <IconButton
              label="Open document outline"
              className="mobile-outline"
              aria-expanded={mobilePane}
              onClick={() => setMobilePane(!mobilePane)}
            >
              <ListTree size={19} />
            </IconButton>
          </div>
          <div className="reader-scroll-track" aria-hidden="true">
            <span ref={progressLine} />
          </div>
        </div>
        <div className="paper-scroll" ref={scroller} onScroll={onScroll}>
          <article
            key={doc.id}
            ref={article}
            className={
              'paper mode-' +
              prefs.mode.toLowerCase().replaceAll(' ', '-') +
              ' pattern-' +
              prefs.paper.toLowerCase() +
              (prefs.handwritten ? ' handwritten' : '') +
              (prefs.density === 'Compact' ? ' compact' : '')
            }
            aria-label={doc.title}
          >
            <header className="paper-header">
              <div className="chapter-label">
                <BookOpen size={15} /> {folderName}
                {doc.sample && (
                  <>
                    <span> / </span> Chapter{' '}
                    {String(
                      workspace.docs
                        .filter((item) => folderPath(item) === folder)
                        .findIndex((item) => item.id === doc.id) + 1,
                    ).padStart(2, '0')}
                  </>
                )}
              </div>
              <div className="paper-meta">
                <span>
                  <Clock3 size={14} /> {minutes} min read
                </span>
                {doc.sample && <span className="sample-label">Sample notebook</span>}
              </div>
            </header>
            {!headings.some((item) => item.depth === 1) && !onlySection && (
              <h1 className="fallback-title" dir="auto">
                {doc.title}
              </h1>
            )}
            {onlySection && headings[currentIndex]?.depth !== 1 && (
              <p className="section-mode-title">{doc.title}</p>
            )}
            <RenderMarkdown
              doc={doc}
              docs={workspace.docs}
              assets={workspace.assets}
              onlySection={onlySection}
              navigate={navigate}
              notify={notify}
            />
            {marginNotes.map(({ note, top }) => (
              <IconButton
                key={note.id}
                className={'margin-pin mark-' + note.color}
                style={{ top }}
                label={'Open margin note · ' + note.note.slice(0, 70)}
                onClick={() => onEditNote(note)}
              >
                <StickyNote size={13} />
              </IconButton>
            ))}
            <div className="paper-footer" data-study-control>
              <label className="mastery-label">
                <span>Section mastery</span>
                <select
                  value={progress.mastery[current] ?? masteryLevels[0]}
                  onChange={(event) => {
                    const level = event.target.value as (typeof masteryLevels)[number];
                    update((previous) => {
                      if (!previous.docs.some((item) => item.id === doc.id)) return previous;
                      const record = previous.progress[doc.id] ?? emptyProgress;
                      return {
                        ...previous,
                        progress: {
                          ...previous.progress,
                          [doc.id]: {
                            ...record,
                            mastery: { ...record.mastery, [current]: level },
                            updatedAt: Date.now(),
                          },
                        },
                      };
                    });
                  }}
                >
                  {masteryLevels.map((level) => (
                    <option key={level}>{level}</option>
                  ))}
                </select>
              </label>
              <button className="button" onClick={() => onCreateCard()}>
                <Plus size={16} /> Create flashcard
              </button>
            </div>
            {prefs.pageNumbers && (
              <div className="paper-number">
                {onlySection ? Math.max(1, currentIndex + 1) + ' / ' + headings.length : '1'}
              </div>
            )}
          </article>
          <div className="page-navigation">
            <button
              className="button"
              disabled={!headings[currentIndex - 1] && docIndex <= 0}
              onClick={() =>
                headings[currentIndex - 1]
                  ? selectHeading(headings[currentIndex - 1].id)
                  : navigate(workspace.docs[docIndex - 1].id)
              }
            >
              <ArrowLeft size={16} /> Previous
            </button>
            <span>
              {onlySection ? 'Section ' + (currentIndex + 1) + ' of ' + headings.length : 'Chapter navigation'}
            </span>
            <button
              className="button"
              disabled={!headings[currentIndex + 1] && docIndex >= workspace.docs.length - 1}
              onClick={() =>
                headings[currentIndex + 1]
                  ? selectHeading(headings[currentIndex + 1].id)
                  : navigate(workspace.docs[docIndex + 1].id)
              }
            >
              Next <ArrowRight size={16} />
            </button>
          </div>
          <div className="page-navigation document-navigation">
            {docIndex > 0 && (
              <button className="text-button" onClick={() => navigate(workspace.docs[docIndex - 1].id)}>
                <ArrowLeft size={14} /> Previous document
              </button>
            )}
            {docIndex < workspace.docs.length - 1 && (
              <button className="text-button" onClick={() => navigate(workspace.docs[docIndex + 1].id)}>
                Next document <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
        <div className="reader-status">
          <span>
            <span className="status-dot" />{' '}
            {headings.length
              ? `Section ${Math.max(1, currentIndex + 1)} of ${headings.length}`
              : 'Local workspace'}
          </span>
          <span ref={scrollLabel} />
        </div>
      </div>
      {mobilePane && (
        <button
          className="drawer-scrim outline-scrim"
          aria-label="Close document outline"
          onClick={() => setMobilePane(false)}
        />
      )}
      <aside ref={pane} className={'reader-side ' + (mobilePane ? 'mobile-open' : '')} aria-label="Reader sidebar">
        <div className="pane-tabs">
          <button className={!noteTab ? 'active' : ''} aria-pressed={!noteTab} onClick={() => setNoteTab(false)}>
            <ListTree size={16} /> Outline
          </button>
          <button className={noteTab ? 'active' : ''} aria-pressed={noteTab} onClick={() => setNoteTab(true)}>
            <StickyNote size={16} /> Notes{notes.length > 0 && <small>{notes.length}</small>}
          </button>
          <IconButton label="Close reader sidebar" className="mobile-outline" onClick={() => setMobilePane(false)}>
            <X size={17} />
          </IconButton>
        </div>
        {noteTab ? (
          <div className="pane-content note-pane">
            <h2>Study notes</h2>
            {notes.length === 0 && (
              <Empty title="No notes yet">
                Select text on the page to highlight it, take a note, or make a flashcard.
              </Empty>
            )}
            {notes.map((note) => {
              const missing =
                !onlySection &&
                (unresolved.includes(note.id) ||
                  (!!note.anchor.section && !headings.some((heading) => heading.id === note.anchor.section)));
              return (
                <div className={'note-item mark-' + note.color} key={note.id}>
                  <div className="note-label">
                    <span>{missing ? 'Needs reattachment' : note.kind}</span>
                    <time>{dateLabel(note.createdAt)}</time>
                  </div>
                  <button onClick={() => moveNote(note)} className="note-quote" dir="auto">
                    {note.anchor.quote}
                  </button>
                  {note.note && <p dir="auto">{note.note}</p>}
                  <div className="note-actions">
                    <button type="button" className="text-button" onClick={() => onEditNote(note)}>
                      Edit
                    </button>
                    {missing && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setReattach(note.id);
                          setMobilePane(false);
                          notify('Select the replacement text on the page.');
                        }}
                      >
                        Reattach
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="pane-content">
            <div className="pane-kicker">ON THIS PAGE</div>
            <nav className="outline" aria-label="Document sections">
              {headings.map((heading, i) => {
                const hidden = headings
                  .slice(0, i)
                  .some(
                    (parent, j) =>
                      collapsed.includes(parent.id) &&
                      parent.depth < heading.depth &&
                      headings.slice(j + 1, i + 1).every((child) => child.depth > parent.depth),
                  );
                if (hidden) return null;
                const hasChildren = heading.depth > 1 && (headings[i + 1]?.depth ?? 0) > heading.depth;
                const active = heading.id === (current || headings[0]?.id);
                return (
                  <div
                    className={'outline-row ' + (active ? 'current' : '')}
                    style={{ '--level': Math.max(0, heading.depth - 2) } as CSSProperties}
                    key={heading.id}
                  >
                    <button
                      dir="auto"
                      aria-current={active ? 'location' : undefined}
                      onClick={() => selectHeading(heading.id)}
                    >
                      {heading.depth === 1 && i === 0 ? 'Introduction' : heading.title}
                      {progress.visited.includes(heading.id) && !active && <Check size={13} />}
                    </button>
                    {hasChildren && (
                      <IconButton
                        label={(collapsed.includes(heading.id) ? 'Expand ' : 'Collapse ') + heading.title}
                        aria-expanded={!collapsed.includes(heading.id)}
                        onClick={() =>
                          setCollapsed((previous) =>
                            previous.includes(heading.id)
                              ? previous.filter((item) => item !== heading.id)
                              : [...previous, heading.id],
                          )
                        }
                      >
                        {collapsed.includes(heading.id) ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      </IconButton>
                    )}
                  </div>
                );
              })}
              {headings.length === 0 && <p>This document has no headings.</p>}
            </nav>
            <div className="pane-progress">
              <div className="pane-kicker">READING PROGRESS</div>
              <div className="progress-title">
                <span>
                  {headings.filter((heading) => progress.visited.includes(heading.id)).length} of {headings.length}{' '}
                  sections visited
                </span>
                <strong>
                  {Math.round(
                    (headings.filter((heading) => progress.visited.includes(heading.id)).length /
                      Math.max(1, headings.length)) *
                      100,
                  )}
                  %
                </strong>
              </div>
              <progress
                max={Math.max(1, headings.length)}
                value={headings.filter((heading) => progress.visited.includes(heading.id)).length}
                aria-label="Sections visited"
              />
              <label className="switch-row">
                <input
                  type="checkbox"
                  checked={prefs.sectionMode}
                  onChange={(event) => {
                    const sectionMode = event.target.checked;
                    update((previous) => ({
                      ...previous,
                      prefs: { ...previous.prefs, sectionMode },
                    }));
                  }}
                />{' '}
                Study one section at a time
              </label>
            </div>
            {prefs.handwritten && (
              <div className="margin-hint">
                <PencilLine size={18} />
                <div>
                  <strong>Make it yours</strong>
                  <p>Select a passage to save a thought in the margin.</p>
                </div>
              </div>
            )}
          </div>
        )}
      </aside>
      {selection && (
        <div
          className="selection-toolbar"
          role="toolbar"
          aria-label="Text selection actions"
          style={selectionPosition}
          onPointerDown={(event) => event.preventDefault()}
        >
          {reattach ? (
            <>
              <button
                className="button primary"
                onClick={() => {
                  update((previous) => ({
                    ...previous,
                    annotations: previous.annotations.map((note) =>
                      note.id === reattach ? { ...note, anchor: selection } : note,
                    ),
                  }));
                  setReattach('');
                  done();
                  notify('Note reattached');
                }}
              >
                Attach here
              </button>
              <IconButton
                label="Cancel reattachment"
                onClick={() => {
                  setReattach('');
                  done();
                }}
              >
                <X size={16} />
              </IconButton>
            </>
          ) : (
            <>
              <div className="swatches" aria-label="Highlight colors">
                {highlightColors.map((color) => (
                  <IconButton
                    key={color}
                    label={'Highlight · ' + prefs.colorLabels[color]}
                    className={'swatch mark-' + color}
                    onClick={() => add('highlight', color)}
                  >
                    {color === 'yellow' && <Highlighter size={13} />}
                  </IconButton>
                ))}
              </div>
              <IconButton label="Underline selection" onClick={() => add('underline')}>
                <Underline size={16} />
              </IconButton>
              <button
                type="button"
                className="selection-note"
                aria-label="Add a note"
                title="Add a note (Ctrl or Command + Alt + M)"
                aria-keyshortcuts="Control+Alt+M Meta+Alt+M"
                onClick={() => add('note')}
              >
                <StickyNote size={16} />
                <span>Note</span>
              </button>
              <IconButton label="Bookmark selection" onClick={() => add('bookmark')}>
                <Bookmark size={16} />
              </IconButton>
              <IconButton label="Mark important" onClick={() => add('important')}>
                <strong>!</strong>
              </IconButton>
              <IconButton label="Mark confusing" onClick={() => add('confusing')}>
                <strong>?</strong>
              </IconButton>
              <button
                className="text-button selection-card"
                onClick={() => {
                  onCreateCard(selection);
                  done();
                }}
              >
                Flashcard
              </button>
              <IconButton
                label="Copy selection"
                onClick={() => {
                  void copyText(selection.quote, notify);
                  done();
                }}
              >
                <Copy size={15} />
              </IconButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}
