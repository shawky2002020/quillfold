import { folderLabel, folderPath, type StudyDocument, type Update, type Workspace } from './model';

export function renameFolder(update: Update, path: string, name: string) {
  if (/[/\\]/.test(name)) return 'Enter a folder name without slashes.';
  if (name === '.' || name === '..') return 'Enter a folder name other than “.” or “..”.';
  update((state) =>
    folderLabel(path, state.folderNames, false) === name
      ? state
      : {
          ...state,
          folderNames: { ...state.folderNames, [path]: name },
        },
  );
}

export function renameDocument(update: Update, id: string, title: string) {
  update((state) => ({
    ...state,
    docs: state.docs.map((doc) =>
      doc.id === id && doc.title !== title
        ? {
            ...doc,
            title,
            renamed: true,
            titleAliases: [...new Set([...(doc.titleAliases ?? []), doc.title])].filter(
              (alias) => alias !== title,
            ),
          }
        : doc,
    ),
  }));
}

export function renameCollection(update: Update, id: string, name: string) {
  update((state) => ({
    ...state,
    collections: state.collections.map((collection) =>
      collection.id === id && collection.name !== name ? { ...collection, name } : collection,
    ),
  }));
}

export function preserveTitle(previous: StudyDocument, fresh: StudyDocument) {
  return previous.renamed
    ? {
        ...fresh,
        title: previous.title,
        renamed: true,
        titleAliases: previous.titleAliases,
      }
    : fresh;
}

export function isWithinFolder(path: string, folder: string) {
  return path === folder || (folder !== '' && path.startsWith(folder + '/'));
}

export function removeDocuments(state: Workspace, ids: Set<string>): Workspace {
  const docs = state.docs.filter((item) => !ids.has(item.id));
  if (docs.length === state.docs.length) return state;
  const progress = { ...state.progress };
  for (const id of ids) delete progress[id];
  return {
    ...state,
    selected: ids.has(state.selected) ? (docs[0]?.id ?? '') : state.selected,
    docs,
    progress,
    annotations: state.annotations.filter((item) => !ids.has(item.docId)),
    cards: state.cards.filter((item) => !ids.has(item.docId)),
    collections: state.collections.map((collection) => ({
      ...collection,
      docIds: collection.docIds.filter((id) => !ids.has(id)),
    })),
    reviewLog: state.reviewLog.filter((item) => !ids.has(item.docId)),
    sessions: state.sessions.filter((item) => !ids.has(item.docId)),
  };
}

export function removeFolder(state: Workspace, folder: string) {
  const ids = new Set(state.docs.filter((doc) => isWithinFolder(folderPath(doc), folder)).map((doc) => doc.id));
  const next = removeDocuments(state, ids);
  const folderNames = Object.fromEntries(
    Object.entries(next.folderNames).filter(([path]) => !isWithinFolder(path, folder)),
  );
  return { ...next, folderNames };
}
