<p align="center">
  <img src="docs/preview/cover.png" alt="Quillfold, a reading and recall notebook for technical Markdown" width="900">
</p>

<p align="center">
  <a href="https://quillfold-eta.vercel.app/">Open Quillfold</a>
  · <a href="https://github.com/shawky2002020/quillfold/releases/latest">Download the apps</a>
  · <a href="#inside-the-notebook">Inside the notebook</a>
</p>

## Inside the notebook

Quillfold gives your technical notes a place to be read closely. Open a Markdown file or a course folder, mark a passage in the margin, and come back to it through recall and scheduled review. Five editable sample chapters cover distributed systems, replication, caching, APIs, and databases.

| Reader on desktop | Reader on a phone |
| --- | --- |
| <img src="docs/preview/desktop.png" alt="Desktop reader with the library, diagram, and section outline visible" width="680"> | <img src="docs/preview/phone.png" alt="Phone reader with notebook content and thumb-reachable navigation" width="230"> |

- **Bring your materials.** Import Markdown, folders, and ZIP files with relative links, images, and attachments.
- **Organize the library.** Click a folder heading or use the pencil beside any folder, document, or collection. The trash button removes the folder and its contents in one step. Undo restores the documents and study records.
- **Read and mark passages.** Use the section outline, paper and type settings, bookmarks, highlights, and margin notes. Mermaid, KaTeX, code, and Arabic and English text render in the reader.
- **Review what you read.** Create recall cards, rate reviews, and set concept mastery independently of reading progress.
- **Keep a portable copy.** Export your full workspace as JSON, then restore through **Settings → Workspace**.

## Open it on your device

| Device | How to open it |
| --- | --- |
| Web | [quillfold-eta.vercel.app](https://quillfold-eta.vercel.app) |
| Android | Download the APK from [Releases](https://github.com/shawky2002020/quillfold/releases/latest). The Capacitor app bundles the notebook, uses native sharing for exports, and supports the Android back button. |
| Windows | Download the x64 installer from [Releases](https://github.com/shawky2002020/quillfold/releases/latest). The Tauri app uses Windows WebView2. The hosted app can also be installed from Edge’s Apps menu. |
| iPhone and iPad | Open the [website](https://quillfold-eta.vercel.app) in Safari and use **Share → Add to Home Screen**. |

The web app caches its files on the first successful visit. Native builds bundle the study interface. Each app, browser profile, and site address has its own storage. To bring an existing StudyCanvas notebook with you, export a backup at the old address and restore it in Quillfold.

## Build from source

Use Node.js 24 for the same toolchain as CI.

~~~sh
npm ci
npm run dev
npm run build
npm run preview
~~~

- **Android:** Install Android SDK 36 and JDK 21, then run `npm run android:build`. Open `android/` in Android Studio for device builds. Release signing uses `QUILLFOLD_SIGNING_STORE` and `QUILLFOLD_SIGNING_PASSWORD` in the build environment.
- **Windows:** Install the Tauri Windows prerequisites and run `npx --yes --package @tauri-apps/cli@2.13.0 tauri build --ci --bundles nsis`. The installer lands in `src-tauri/target/release/bundle/nsis/`.
- **Checks:** Run `npm run lint`, `npm test`, and `npm run build`. Install Playwright Chromium, then run `npm run test:e2e` against the production build.
- **Deployment:** Vercel builds the connected GitHub repository on pushes to `main` and serves the production site at [quillfold-eta.vercel.app](https://quillfold-eta.vercel.app/).

## In the margins

Select a passage and tap **Note**, press **Ctrl / ⌘ + Alt + M**, or run **Add comment to selection** from Search. Open a saved note from its margin pin or the reader’s **Notes** panel.

Use the undo and redo arrows in the app header for saved changes. **Ctrl / ⌘ + Z** undoes an edit, and **Ctrl / ⌘ + Shift + Z** redoes it. The Markdown editor has separate arrows for unsaved drafts. Edit history lasts until you reload, close the app, or restore a backup.

Quillfold keeps Markdown, attachments, and study records in versioned IndexedDB storage. It uses remark and rehype for sanitized Markdown, loads Mermaid and highlighting near the reading viewport, and builds larger search indexes in a worker. Markdown files stay separate from annotations. After edits, unresolved quotes can be reattached from Notes.

New review cards are due immediately. **Again** schedules a review in 10 minutes. **Hard** uses at least a day and lowers the card’s ease. **Good** uses the current ease, starting at one day. **Easy** increases ease, starting at four days. Exam and interview practice leave the schedule intact.

A batch can contain up to 100 MB of uncompressed files and a Markdown file can be up to 8 MB. Backup restores allow up to 250 MB. Quillfold works without an account or sync service. Export regular backups before clearing browser or app storage.
