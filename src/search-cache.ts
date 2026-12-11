import { buildIndex, type Result } from './search-index';

type SearchData = Parameters<typeof buildIndex>[0];
type IndexEntry = { data: SearchData; index?: Result[]; ready?: Promise<Result[]> };
let last: IndexEntry | undefined;

export function indexFor(data: SearchData): IndexEntry {
  if (
    last?.data.docs === data.docs &&
    last.data.cards === data.cards &&
    last.data.annotations === data.annotations
  ) {
    return last;
  }
  const entry: IndexEntry = { data };
  last = entry;
  const large = data.docs.reduce((total, doc) => total + doc.source.length, 0) > 100_000;
  if (!large || typeof Worker === 'undefined') {
    entry.index = buildIndex(data);
    return entry;
  }

  entry.ready = new Promise<Result[]>((resolve, reject) => {
    try {
      const worker = new Worker(new URL('./search.worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = (event: MessageEvent<{ index?: Result[] }>) => {
        worker.terminate();
        if (event.data.index) resolve(event.data.index);
        else reject(new Error('Search worker could not index the library.'));
      };
      worker.onerror = () => {
        worker.terminate();
        reject(new Error('Search worker could not start.'));
      };
      worker.postMessage(data);
    } catch (error) {
      reject(error);
    }
  })
    .catch(() => buildIndex(data))
    .then((index) => {
      entry.index = index;
      return index;
    });
  return entry;
}
