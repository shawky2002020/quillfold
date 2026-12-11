import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'studycanvas-offline',
      apply: 'build',
      generateBundle(_, bundle) {
        const files = [
          './',
          './index.html',
          './notebook.svg',
          './manifest.webmanifest',
          './icon-192.png',
          './icon-512.png',
          ...Object.keys(bundle)
            .filter((name) => !name.endsWith('.map'))
            .map((name) => './' + name),
        ];
        const revision = createHash('sha256').update(JSON.stringify(files)).digest('hex').slice(0, 12);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: `
const key = 'studycanvas-${revision}';
const shell = ${JSON.stringify(files)};
self.addEventListener('install', event => {
  event.waitUntil(caches.open(key).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    self.clients.claim(),
    caches.keys().then(keys => Promise.all(keys.filter(name => name.startsWith('studycanvas-') && name !== key).map(name => caches.delete(name))))
  ]));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./index.html')));
    return;
  }
  event.respondWith(caches.open(key).then(cache => cache.match(event.request, { ignoreVary: true })).then(cached => cached || fetch(event.request)));
});
`,
        });
      },
    },
  ],
});
