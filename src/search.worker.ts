import { buildIndex } from './search-index';

self.addEventListener('message', (event: MessageEvent<Parameters<typeof buildIndex>[0]>) => {
  try {
    self.postMessage({ index: buildIndex(event.data) });
  } catch {
    self.postMessage({ failed: true });
  }
});
