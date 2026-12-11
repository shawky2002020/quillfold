import { useMemo, useState, type CSSProperties } from 'react';
import {
  ArrowRight,
  Bookmark,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Clock3,
  FileText,
  Folder,
  HardDrive,
  Layers3,
  LibraryBig,
  Plus,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import { analyze } from './markdown';
import { InlineName } from './inline-name';
import { renameCollection, renameDocument, renameFolder } from './library-edits';
import {
  dateLabel,
  folderLabel,
  folderPath,
  id,
  type Collection,
  type StudyDocument,
  type Update,
  type Workspace,
} from './model';
import { Empty, IconButton, Modal } from './ui';

export type LibraryFilter = 'all' | 'recent' | 'bookmarks' | `collection:${string}`;
type Tree = { id: string; children: Map<string, Tree>; docs: StudyDocument[] };
function treeOf(docs: StudyDocument[]): Tree {
  const root: Tree = { id: '', children: new Map(), docs: [] };
  for (const doc of docs) {
    let node = root;
    for (const name of doc.path.split('/').slice(0, -1)) {
      let next = node.children.get(name);
      if (!next) {
        next = { id: node.id ? node.id + '/' + name : name, children: new Map(), docs: [] };
        node.children.set(name, next);
      }
      node = next;
    }
    node.docs.push(doc);
  }
  return root;
}

export function LibrarySidebar({
  workspace,
  active,
  onNavigate,
  onLibrary,
  onImport,
  onClose,
  onSettings,
  mobile,
  filter,
  update,
  onDeleteFolder,
}: {
  workspace: Workspace;
  active: string;
  onNavigate: (doc: string) => void;
  onLibrary: (filter: LibraryFilter) => void;
  onImport: () => void;
  onClose: () => void;
  onSettings: () => void;
  mobile: boolean;
  filter?: LibraryFilter;
  update: Update;
  onDeleteFolder: (path: string) => void;
}) {
  const tree = useMemo(() => treeOf(workspace.docs), [workspace.docs]);
  const [folders, setFolders] = useState<Record<string, boolean>>({ 'System Design': true });
  const chosen = workspace.docs.find((doc) => doc.id === active);
  function branch(node: Tree, level: number) {
    const name = folderLabel(node.id, workspace.folderNames, false);
    const open =
      (Object.hasOwn(folders, node.id) ? folders[node.id] : undefined) ??
      (!node.id || !!chosen?.path.startsWith(node.id + '/'));
    return (
      <div className="tree-group" key={node.id} style={{ '--tree-depth': level } as CSSProperties}>
        {(node.id || node.docs.length > 0) && (
          <InlineName
            value={name}
            onRename={(value) => renameFolder(update, node.id, value)}
            onDelete={() => onDeleteFolder(node.id)}
            className="tree-name"
          >
            {() => (
              <button
                className="tree-folder"
                aria-expanded={open}
                onClick={() => setFolders((previous) => ({ ...previous, [node.id]: !open }))}
              >
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <Folder size={16} className="folder-icon" />
                <span dir="auto">{name}</span>
              </button>
            )}
          </InlineName>
        )}
        {open &&
          node.docs.map((doc) => (
            <InlineName
              key={doc.id}
              className="tree-name"
              value={doc.title}
              onRename={(value) => renameDocument(update, doc.id, value)}
            >
              {() => (
                <button
                  className={'tree-file ' + (active === doc.id ? 'selected' : '')}
                  aria-current={active === doc.id ? 'page' : undefined}
                  onClick={() => onNavigate(doc.id)}
                >
                  <FileText size={15} />
                  <span dir="auto">{doc.title}</span>
                </button>
              )}
            </InlineName>
          ))}
        {(!node.id || open) && [...node.children.values()].map((child) => branch(child, level + 1))}
      </div>
    );
  }
  return (
    <>
      {mobile && <button className="drawer-scrim" aria-label="Close library menu" onClick={onClose} />}
      <aside className={'library-sidebar ' + (mobile ? 'mobile-open' : '')} aria-label="Library sidebar">
        <div className="library-heading">
          <h2>My library</h2>
          <IconButton label="Import materials" onClick={onImport}>
            <Plus size={18} />
          </IconButton>
          <IconButton label="Close library menu" className="mobile-outline" onClick={onClose}>
            <X size={17} />
          </IconButton>
        </div>
        <div className="library-scroll">
          <div className="library-links">
            <button className={filter === 'all' ? 'chosen' : ''} onClick={() => onLibrary('all')}>
              <LibraryBig size={17} />
              <span>All documents</span>
              <small>{workspace.docs.length}</small>
            </button>
            <button className={filter === 'recent' ? 'chosen' : ''} onClick={() => onLibrary('recent')}>
              <Clock3 size={17} />
              <span>Recently opened</span>
            </button>
            <button className={filter === 'bookmarks' ? 'chosen' : ''} onClick={() => onLibrary('bookmarks')}>
              <Bookmark size={16} />
              <span>Bookmarks</span>
            </button>
          </div>
          <div className="library-divider" />
          <div className="sidebar-label">FOLDERS</div>
          {workspace.docs.length ? (
            branch(tree, 0)
          ) : (
            <p className="sidebar-empty">Import a document to start your library.</p>
          )}
          {workspace.collections.length > 0 && (
            <>
              <div className="library-divider" />
              <div className="sidebar-label">COLLECTIONS</div>
              <div className="library-links">
                {workspace.collections.map((collection) => (
                  <InlineName
                    key={collection.id}
                    value={collection.name}
                    className="collection-name"
                    onRename={(value) => renameCollection(update, collection.id, value)}
                  >
                    {() => (
                      <button
                        className={filter === 'collection:' + collection.id ? 'chosen' : ''}
                        onClick={() => onLibrary(`collection:${collection.id}`)}
                      >
                        <Layers3 size={16} />
                        <span dir="auto">{collection.name}</span>
                        <small>{collection.docIds.length}</small>
                      </button>
                    )}
                  </InlineName>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="library-bottom">
          <button className="button import-button" onClick={onImport}>
            <Upload size={17} /> Import materials
          </button>
          <button className="local-label" title="Open workspace storage settings" onClick={onSettings}>
            <HardDrive size={14} /> Stored on this device
          </button>
        </div>
      </aside>
    </>
  );
}

export function Library({
  workspace,
  filter,
  onImport,
  onNavigate,
  onManage,
  update,
  onFilter,
  onDeleteFolder,
}: {
  workspace: Workspace;
  filter: LibraryFilter;
  onImport: () => void;
  onNavigate: (doc: string, section?: string) => void;
  onManage: (doc: StudyDocument) => void;
  update: Update;
  onFilter: (filter: LibraryFilter) => void;
  onDeleteFolder: (path: string) => void;
}) {
  const [tag, setTag] = useState('');
  const [editing, setEditing] = useState<Collection | 'new'>();
  const collection = filter.startsWith('collection:')
    ? workspace.collections.find((item) => item.id === filter.slice(11))
    : undefined;
  const tags = [...new Set(workspace.docs.flatMap((item) => item.tags))].sort();
  const docs = workspace.docs.filter((doc) => !tag || doc.tags.includes(tag));
  const recent = docs
    .filter((doc) => workspace.progress[doc.id]?.updatedAt)
    .sort((a, b) => workspace.progress[b.id].updatedAt - workspace.progress[a.id].updatedAt);
  const bookmarks = workspace.annotations.filter((note) => note.kind === 'bookmark');
  const groups = Map.groupBy(docs, folderPath);
  const list = (entries: StudyDocument[]) => (
    <div className="doc-list">
      {entries.map((doc) => (
        <div className="doc-row" key={doc.id}>
          <InlineName
            value={doc.title}
            className="doc-name"
            onRename={(value) => renameDocument(update, doc.id, value)}
          >
            {() => (
              <button className="doc-open" onClick={() => onNavigate(doc.id)}>
                <span className="doc-icon">
                  <FileText size={20} />
                </span>
                <span>
                  <strong dir="auto">{doc.title}</strong>
                  <small>
                    {analyze(doc).minutes} min read{doc.sample ? ' · Sample' : ''}
                    {workspace.progress[doc.id]?.updatedAt
                      ? ' · Opened ' + dateLabel(workspace.progress[doc.id].updatedAt)
                      : ''}
                  </small>
                </span>
                <ArrowRight size={16} />
              </button>
            )}
          </InlineName>
          <IconButton label={'Manage ' + doc.title} onClick={() => onManage(doc)}>
            <span aria-hidden="true">•••</span>
          </IconButton>
        </div>
      ))}
    </div>
  );
  return (
    <section className="workspace-screen library-screen">
      <div className="screen-intro">
        <div>
          <div className="screen-kicker">
            <BookOpen size={16} /> Quillfold Library
          </div>
          {collection ? (
            <InlineName
              key={collection.id}
              value={collection.name}
              className="section-name"
              onRename={(value) => renameCollection(update, collection.id, value)}
            >
              {(edit) => (
                <h1>
                  <button type="button" className="name-heading" dir="auto" onClick={edit}>
                    {collection.name}
                  </button>
                </h1>
              )}
            </InlineName>
          ) : (
            <h1>
              {filter === 'all' || filter.startsWith('collection:')
                ? 'Your materials'
                : filter === 'recent'
                  ? 'Recently opened'
                  : 'Bookmarks'}
            </h1>
          )}
        </div>
        <div className="flat-actions">
          {(filter === 'all' || collection) && (
            <button className="button" onClick={() => setEditing(collection ?? 'new')}>
              <Layers3 size={15} /> {collection ? 'Edit collection' : 'New collection'}
            </button>
          )}
          <button className="button primary" onClick={onImport}>
            <Upload size={16} /> Import materials
          </button>
        </div>
      </div>
      {filter === 'all' && tags.length > 0 && (
        <label className="tag-filter">
          <Tag size={15} />
          <select aria-label="Filter documents by tag" value={tag} onChange={(e) => setTag(e.target.value)}>
            <option value="">All tags</option>
            {tags.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
      )}
      {filter === 'all' &&
        (groups.size ? (
          [...groups].map(([path, entries]) => (
            <section className="screen-group" key={path}>
              <InlineName
                value={folderLabel(path, workspace.folderNames, false)}
                label={folderLabel(path, workspace.folderNames)}
                className="section-name"
                onRename={(value) => renameFolder(update, path, value)}
                onDelete={() => onDeleteFolder(path)}
              >
                {(edit) => (
                  <h2>
                    <Folder size={17} />
                    <button type="button" dir="auto" className="name-heading" onClick={edit}>
                      {folderLabel(path, workspace.folderNames)}
                    </button>
                  </h2>
                )}
              </InlineName>
              {list(entries)}
            </section>
          ))
        ) : (
          <Empty title="Your notebook is empty">
            <button className="text-button" onClick={onImport}>
              Import Markdown to get started.
            </button>
          </Empty>
        ))}
      {filter === 'recent' &&
        (recent.length ? (
          list(recent)
        ) : (
          <Empty title="No reading history yet">Open a document to see it here.</Empty>
        ))}
      {filter === 'bookmarks' &&
        (bookmarks.length ? (
          <div className="doc-list">
            {bookmarks.map((note) => (
              <button
                className="doc-open"
                key={note.id}
                onClick={() => onNavigate(note.docId, note.anchor.section)}
              >
                <span className="doc-icon">
                  <Bookmark size={18} />
                </span>
                <span>
                  <strong dir="auto">{note.anchor.quote}</strong>
                  <small>{workspace.docs.find((doc) => doc.id === note.docId)?.title}</small>
                </span>
                <ArrowRight size={16} />
              </button>
            ))}
          </div>
        ) : (
          <Empty title="No bookmarks yet">Bookmark a passage or a section while reading.</Empty>
        ))}
      {collection &&
        (collection.docIds.length ? (
          list(workspace.docs.filter((doc) => collection.docIds.includes(doc.id)))
        ) : (
          <Empty title="This collection is empty">
            <button className="text-button" onClick={() => setEditing(collection)}>
              Choose documents
            </button>
          </Empty>
        ))}
      {editing && (
        <CollectionEditor
          collection={editing === 'new' ? undefined : editing}
          docs={workspace.docs}
          onClose={() => setEditing(undefined)}
          onSave={(value) => {
            update((previous) => ({
              ...previous,
              collections: previous.collections.some((item) => item.id === value.id)
                ? previous.collections.map((item) => (item.id === value.id ? value : item))
                : [...previous.collections, value],
            }));
            setEditing(undefined);
            onFilter(`collection:${value.id}`);
          }}
          onDelete={(value) => {
            update((previous) => ({
              ...previous,
              collections: previous.collections.filter((item) => item.id !== value.id),
            }));
            setEditing(undefined);
            onFilter('all');
          }}
        />
      )}
    </section>
  );
}

function CollectionEditor({
  collection,
  docs,
  onClose,
  onSave,
  onDelete,
}: {
  collection?: Collection;
  docs: StudyDocument[];
  onClose: () => void;
  onSave: (collection: Collection) => void;
  onDelete: (collection: Collection) => void;
}) {
  const [name, setName] = useState(collection?.name ?? '');
  const [chosen, setChosen] = useState(collection?.docIds ?? []);
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal title={collection ? 'Edit collection' : 'New collection'} onClose={onClose}>
      {confirm && collection ? (
        <>
          <p>Delete the collection “{collection.name}”? Its documents will stay in your library.</p>
          <div className="dialog-footer end">
            <button className="button" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className="button danger-button" onClick={() => onDelete(collection)}>
              Delete collection
            </button>
          </div>
        </>
      ) : (
        <form
          className="dialog-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) onSave({ id: collection?.id ?? id(), name: name.trim(), docIds: chosen });
          }}
        >
          <label className="field">
            Name
            <input dir="auto" autoFocus value={name} required onChange={(event) => setName(event.target.value)} />
          </label>
          <fieldset className="collection-picker">
            <legend>Documents</legend>
            {docs.map((doc) => (
              <label className="switch-row" key={doc.id}>
                <input
                  type="checkbox"
                  checked={chosen.includes(doc.id)}
                  onChange={(event) =>
                    setChosen((previous) =>
                      event.target.checked ? [...previous, doc.id] : previous.filter((value) => value !== doc.id),
                    )
                  }
                />
                <span dir="auto">{doc.title}</span>
              </label>
            ))}
          </fieldset>
          <div className="dialog-footer">
            <div>
              {collection && (
                <button className="text-button danger" type="button" onClick={() => setConfirm(true)}>
                  Delete collection
                </button>
              )}
            </div>
            <button className="button primary" disabled={!name.trim()}>
              Save collection
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
