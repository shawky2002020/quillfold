import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CornerDownLeft, FileText, Hash, Layers3, Search, StickyNote } from 'lucide-react';
import { emptyProgress, folderLabel, folderPath, masteryLevels, type Workspace } from './model';
import { findResults, normalizeSearch, priority } from './search-index';
import { indexFor } from './search-cache';
import { Empty, Modal } from './ui';

function Excerpt({ text, query }: { text: string; query: string }) {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return <>{text.slice(0, 150)}</>;
  const lower = normalizeSearch(text);
  const first = Math.min(...words.map((word) => lower.indexOf(word)).filter((index) => index >= 0));
  const start = Number.isFinite(first) ? Math.max(0, first - 34) : 0;
  const segment = text.slice(start, start + 180).replace(/\s+/g, ' ');
  const offsets: number[] = [];
  let cursor = 0;
  for (const character of segment) {
    for (let i = 0; i < normalizeSearch(character).length; i++) offsets.push(cursor);
    cursor += character.length;
  }
  offsets.push(cursor);
  const folded = normalizeSearch(segment);
  const parts: { text: string; marked: boolean }[] = [];
  let until = 0;
  for (let i = 0; i < folded.length; i++) {
    const match = words.find((word) => folded.startsWith(word, i));
    if (!match) continue;
    parts.push(
      { text: segment.slice(until, offsets[i]), marked: false },
      { text: segment.slice(offsets[i], offsets[i + match.length]), marked: true },
    );
    until = offsets[i + match.length];
    i += match.length - 1;
  }
  parts.push({ text: segment.slice(until), marked: false });
  return (
    <>
      {start > 0 && '…'}
      {parts.map((part, i) => (part.marked ? <mark key={i}>{part.text}</mark> : part.text))}
      {text.length > start + 180 && '…'}
    </>
  );
}

export function SearchDialog({
  workspace,
  currentDoc,
  onClose,
  navigate,
  remember,
  actions,
}: {
  workspace: Workspace;
  currentDoc?: string;
  onClose: () => void;
  navigate: (doc: string, section?: string) => void;
  remember: (query: string) => void;
  actions: { title: string; run: () => void }[];
}) {
  const [query, setQuery] = useState('');
  const [folder, setFolder] = useState('');
  const [doc, setDoc] = useState(currentDoc ?? '');
  const [tag, setTag] = useState('');
  const [kind, setKind] = useState('');
  const [mastery, setMastery] = useState('');
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(query);
  const data = useMemo(
    () => ({ docs: workspace.docs, cards: workspace.cards, annotations: workspace.annotations }),
    [workspace.docs, workspace.cards, workspace.annotations],
  );
  const entry = useMemo(() => indexFor(data), [data]);
  const [, setIndexed] = useState(0);
  useEffect(() => {
    if (!entry.ready) return;
    let mounted = true;
    void entry.ready.then(() => {
      if (mounted) setIndexed((value) => value + 1);
    });
    return () => {
      mounted = false;
    };
  }, [entry]);
  const index = entry.index;
  const filtered = useMemo(
    () =>
      (index ?? []).filter(
        (result) =>
          (!doc || result.doc.id === doc) &&
          (!folder || folderPath(result.doc) === folder.slice(1)) &&
          (!tag || result.doc.tags.includes(tag)) &&
          (!kind || result.kind === kind) &&
          (!mastery ||
            ((workspace.progress[result.doc.id] ?? emptyProgress).mastery[result.section] ?? masteryLevels[0]) ===
              mastery),
      ),
    [index, doc, folder, tag, kind, mastery, workspace.progress],
  );
  const results = useMemo(() => findResults(filtered, deferred), [filtered, deferred]);
  const commands = actions.map((action) => ({
    key: action.title,
    label: action.title,
    description: 'Command',
    result: undefined,
    run: () => {
      onClose();
      action.run();
    },
  }));
  const matchingCommands = currentDoc
    ? []
    : commands.filter((command) =>
        normalizeSearch(deferred.trim())
          .split(/\s+/)
          .every((word) => normalizeSearch(command.label).includes(word)),
      );
  const rows = query.trim()
    ? [
        ...results.map((result) => ({
          key: result.key,
          label: result.text,
          description: result.kind + ' · ' + result.doc.title,
          result,
          run: () => {
            remember(query);
            navigate(result.doc.id, result.section || undefined);
            onClose();
          },
        })),
        ...matchingCommands,
      ]
    : [
        ...workspace.searches.map((term) => ({
          key: 'recent:' + term,
          label: term,
          description: 'Recent search',
          result: undefined,
          run: () => {
            setQuery(term);
            setActive(0);
          },
        })),
        ...(!currentDoc ? commands : []),
      ];
  return (
    <Modal
      title={currentDoc ? 'Search this document' : 'Search workspace'}
      onClose={onClose}
      className="search-modal"
      wide
    >
      <div className="search-input">
        <Search size={20} />
        <input
          autoFocus
          value={query}
          placeholder="Find a term, note, or flashcard…"
          aria-label="Search workspace"
          dir="auto"
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (!rows.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const next = (active + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % rows.length;
              setActive(next);
              document.getElementById('search-result-' + next)?.scrollIntoView({ block: 'nearest' });
            } else if (e.key === 'Enter') {
              e.preventDefault();
              rows[Math.min(active, rows.length - 1)].run();
            }
          }}
        />
      </div>
      <div className="search-filters" onChange={() => setActive(0)}>
        <select aria-label="Document filter" value={doc} onChange={(e) => setDoc(e.target.value)}>
          <option value="">All documents</option>
          {workspace.docs.map((item) => (
            <option value={item.id} key={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <select aria-label="Folder filter" value={folder} onChange={(e) => setFolder(e.target.value)}>
          <option value="">All folders</option>
          {[...new Set(workspace.docs.map(folderPath))].map((path) => (
            <option key={path} value={'/' + path}>
              {folderLabel(path, workspace.folderNames)}
            </option>
          ))}
        </select>
        <select aria-label="Tag filter" value={tag} onChange={(e) => setTag(e.target.value)}>
          <option value="">All tags</option>
          {[...new Set(workspace.docs.flatMap((item) => item.tags))].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select aria-label="Content filter" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">All content</option>
          {Object.keys(priority).map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <select aria-label="Mastery filter" value={mastery} onChange={(e) => setMastery(e.target.value)}>
          <option value="">Any mastery</option>
          {masteryLevels.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </div>
      <div className="search-results" aria-label="Search results">
        {!rows.length &&
          (index ? (
            <Empty title="No matches">Try another term or clear a filter.</Empty>
          ) : (
            <p role="status" className="screen-description">
              Indexing your materials…
            </p>
          ))}
        {rows.map((row, i) => {
          const Icon =
            row.result?.kind === 'Flashcard'
              ? Layers3
              : row.result?.kind === 'Heading'
                ? Hash
                : row.result?.kind === 'Note'
                  ? StickyNote
                  : FileText;
          return (
            <button
              id={'search-result-' + i}
              className={i === active ? 'active' : ''}
              key={row.key}
              onClick={row.run}
              onPointerEnter={() => setActive(i)}
            >
              <Icon size={17} />
              <span>
                <strong dir="auto">
                  <Excerpt text={row.label} query={query} />
                </strong>
                <small>{row.description}</small>
              </span>
            </button>
          );
        })}
      </div>
      <div className="search-hints">
        <span>
          <ArrowUp size={13} />
          <ArrowDown size={13} /> Navigate
        </span>
        <span>
          <CornerDownLeft size={13} /> Open
        </span>
        <span>
          <kbd>Esc</kbd> Close
        </span>
      </div>
    </Modal>
  );
}
