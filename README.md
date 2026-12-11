# StudyCanvas

StudyCanvas is an offline-capable Markdown notebook for technical study. It starts with five editable sample chapters and keeps your workspace in IndexedDB in the current browser profile.

## Run locally

Use Node.js 22.12+ and npm.

~~~sh
npm ci
npm run build
npm run preview
~~~

Open [StudyCanvas on localhost](http://127.0.0.1:4173). For development, run `npm run dev` and open port 5173. Use the production build to test offline reloads. Keep the URL and port consistent because browser storage is scoped to the origin.

## Study workflow

1. Open **Import materials**. Choose Markdown files, a folder, or a ZIP. A batch can contain nested Markdown and images. **Write or paste** creates a new source document.
2. Navigate using the library tree and outline. Use **Reading appearance** for type, paper, density, contrast, and other preferences. The notebook restores your last position.
3. Select text to highlight, underline, add a margin note, bookmark, mark a concept for revision, or turn the selection into a flashcard. Set a section's mastery at the bottom of the page.
4. Open **Revision** to recall, reveal, and rate cards. Use **Progress** for reading coverage, mastery, review activity, and timed study sessions.
5. Go to **Settings → Workspace → Export workspace** to save a full JSON backup. Restore from the same panel. Restore replaces the current workspace after confirmation.

The `Ctrl/⌘ + K` command palette searches documents, sections, notes, tags, and cards. `Ctrl/⌘ + F` scopes search to the open document when the reader has focus. Press `?` to see shortcuts.

## Architecture

- React and TypeScript provide the workspace shell. Vite builds static files. No account, server API, or API key is required.
- React Markdown uses remark and rehype with GFM, sanitized HTML, and KaTeX. Mermaid and syntax highlighting load near the viewport. Imported SVG images and generated diagrams are displayed in image elements. Remote images require a click before the browser loads them.
- Dexie stores metadata, source documents, and images in separate IndexedDB stores. Updates, imports, and migrations use transactions. Routine progress and preference saves avoid rewriting the source files and images.
- Documents have stable IDs. Reimporting at a matching path keeps the same ID. Annotations use the selected quote, heading, nearby text, and original offset. If the quote can no longer be resolved, choose **Reattach** in Notes, then select the replacement passage in the reader.
- Search uses a normalized local index and builds larger indexes in a Web Worker. The production service worker caches the app shell, fonts, and lazy dependencies for offline reload.
- Backups include the entire workspace, including Markdown, embedded local images, notes, collections, cards, history, and settings. Back up periodically. Browsers can evict data, and clearing site data removes this copy.

## Review schedule

The scheduler uses a lightweight SM-2-inspired interval model. New cards are due immediately and start with an ease of 2.5. A rating sets the next due date from the time of review.

| Rating | Next interval | Effect on ease |
| --- | --- | --- |
| Again | 10 minutes | −0.20 and one lapse |
| Hard | 1 day minimum, or previous interval × 1.2 | −0.15 |
| Good | 1 day for a new or relearning card, then previous interval × ease | Unchanged |
| Easy | 4 days for a new or relearning card, then previous interval × increased ease × 1.3 | +0.15 |

Day intervals are rounded for scheduled cards. Ease is bounded to 1.3–3.5 and intervals are capped at 3,650 days. Exam and interview modes support practice without rescheduling cards. Recall summaries use your self-ratings. Scrolling records reading coverage and never assigns mastery.

## Verification

~~~sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
npm audit
~~~

Set the `PLAYWRIGHT_CHANNEL` environment variable to `chrome` to use an installed Chrome instead of the Playwright Chromium download. End-to-end checks run against the production build. They cover the study and restore flow, local assets and technical Markdown, keyboard navigation, offline loading, responsive layouts, and an automated axe accessibility scan.

The browser benchmark loads a 184,006-character chapter with 240 sections, code blocks, tables, and diagrams. The verified local run opened it about 1.4 seconds after import and found a heading in 0.6 seconds, including initial indexing. These times vary by device and browser.

## Limits

- Offline use requires one successful production visit to cache the app. Install support varies by browser and hosting requires HTTPS or localhost.
- Folder selection and drop traversal depend on browser APIs. Pick files or use a ZIP on browsers that lack those APIs. A batch is limited to 100 MB uncompressed, 5,000 ZIP entries, and 8 MB per Markdown file. Backups are limited to 250 MB on restore.
- Live synchronization between browsers or devices, AI assistance, knowledge maps, and automated quiz generation are outside this release. Users can write cards and revealable answers directly.
- A selection must stay within a single heading section. Inline paints use the CSS Custom Highlight API, while the notes pane remains available where custom highlights are unsupported. Some highly customized Obsidian embeds, plugins, Mermaid extensions, and arbitrary HTML are outside the supported formats.
- Very long documents can still produce a large DOM in continuous reading. Turn on section-by-section study to reduce the rendered content. The automated accessibility scan covers the tested reader state. Screen reader and cross-engine certification were outside the verification scope.
- The production build reports large app and Mermaid chunks. Diagram engines load when a diagram approaches the viewport, and full offline caching downloads the available engines on the first production visit.
