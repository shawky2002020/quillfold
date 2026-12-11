import { documentMetadata } from './markdown';
import { id, normalizePath, type Asset, type StudyDocument, type Workspace } from './model';
import { preserveTitle } from './library-edits';

const maxSize = 100 * 1024 * 1024;
const maxMarkdown = 8 * 1024 * 1024;
const md = /\.(md|markdown)$/i;
const mimeTypes: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  avif: 'image/avif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  pdf: 'application/pdf',
  csv: 'text/csv',
  txt: 'text/plain',
  json: 'application/json',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  mp4: 'video/mp4',
  webm: 'video/webm',
};
const fileType = (path: string) => mimeTypes[path.toLowerCase().split('.').at(-1) ?? ''];

export type Intake = { docs: StudyDocument[]; assets: Asset[]; errors: string[] };
export type DuplicatePolicy = 'skip' | 'keep' | 'update';

export function fromText(path: string, source: string): StudyDocument {
  const normalized = normalizePath(path.replace(/[\u0000-\u001F]/g, ''));
  if (!normalized || !md.test(normalized)) throw new Error('Choose a valid Markdown filename.');
  if (!source.trim()) throw new Error('The Markdown document is empty.');
  return { id: id(), path: normalized, source, updatedAt: Date.now(), ...documentMetadata(normalized, source) };
}

function readAsset(blob: Blob, path: string, type: string): Promise<Asset> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ path, type, data: String(reader.result) });
    reader.onerror = () => reject(new Error('The attachment could not be read.'));
    reader.readAsDataURL(blob.slice(0, blob.size, type));
  });
}

export async function intakeFiles(files: File[]): Promise<Intake> {
  const batch: Intake = { docs: [], assets: [], errors: [] };
  let size = 0;
  async function accept(path: string, bytes: number, read: () => Promise<Blob>) {
    if (!path || /(?:^|\/)(?:__MACOSX|\.DS_Store)(?:\/|$)/.test(path)) return;
    const type = fileType(path);
    if (!md.test(path) && !type) {
      batch.errors.push(path + ' — unsupported file type');
      return;
    }
    try {
      if (size + bytes > maxSize || (md.test(path) && bytes > maxMarkdown))
        throw new Error('File or import exceeds the size limit.');
      size += bytes;
      const blob = await read();
      if (md.test(path)) batch.docs.push(fromText(path, await blob.text()));
      else batch.assets.push(await readAsset(blob, path, type));
    } catch (error) {
      batch.errors.push(path + ' — ' + (error instanceof Error ? error.message : 'could not read file'));
    }
  }
  for (const file of files) {
    const path = normalizePath(file.webkitRelativePath || file.name);
    if (!/\.zip$/i.test(path)) {
      await accept(path, file.size, async () => file);
      continue;
    }
    try {
      if (file.size > maxSize) throw new Error('Archive exceeds 100 MB.');
      const { ZipReader, BlobReader, BlobWriter } = await import('@zip.js/zip.js');
      const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
      try {
        let count = 0;
        for await (const entry of reader.getEntriesGenerator()) {
          if (++count > 5000) throw new Error('Archive exceeds 5,000 entries.');
          if (!entry.directory) {
            const entryPath = normalizePath(entry.filename);
            await accept(entryPath, entry.uncompressedSize, () =>
              entry.getData(new BlobWriter(), { checkSignature: true }),
            );
          }
        }
      } finally {
        await reader.close();
      }
    } catch (error) {
      batch.errors.push(path + ' — ' + (error instanceof Error ? error.message : 'could not open archive'));
    }
  }
  return batch;
}

export function duplicateCount(workspace: Workspace, incoming: Intake) {
  const paths = new Set(workspace.docs.map((doc) => doc.path));
  const sources = new Set(workspace.docs.map((doc) => doc.source));
  let duplicates = 0;
  for (const doc of incoming.docs) {
    if (paths.has(doc.path) || sources.has(doc.source)) duplicates++;
    paths.add(doc.path);
    sources.add(doc.source);
  }
  return duplicates;
}

export function mergeIntake(workspace: Workspace, intake: Intake, policy: DuplicatePolicy) {
  const docs = [...workspace.docs];
  const assets = new Map(workspace.assets.map((asset) => [asset.path, asset]));
  const isolateCopy =
    policy === 'keep' &&
    (intake.assets.some((asset) => assets.has(asset.path) && assets.get(asset.path)?.data !== asset.data) ||
      (intake.docs.length > 1 && intake.docs.some((doc) => docs.some((existing) => existing.path === doc.path))));
  let copyFolder = '';
  if (isolateCopy) {
    const roots = new Set([...docs.map((doc) => doc.path), ...assets.keys()].map((path) => path.split('/')[0]));
    copyFolder = 'Imported copy';
    for (let i = 2; roots.has(copyFolder); i++) copyFolder = 'Imported copy ' + i;
    copyFolder += '/';
  }
  let count = 0;
  let selected = '';
  for (const doc of intake.docs) {
    const existing = docs.findIndex((candidate) => candidate.path === copyFolder + doc.path);
    const duplicate = docs.find((candidate) => candidate.source === doc.source);
    if (existing >= 0 && policy === 'update') {
      docs[existing] = preserveTitle(docs[existing], { ...doc, id: docs[existing].id });
      selected ||= docs[existing].id;
      count++;
    } else if ((existing >= 0 || duplicate) && policy !== 'keep') {
      continue;
    } else {
      const extension = /\.(?:md|markdown)$/i.exec(doc.path)?.[0] ?? '.md';
      const stem = copyFolder + doc.path.slice(0, -extension.length);
      let path = copyFolder + doc.path;
      for (let i = 2; docs.some((candidate) => candidate.path === path); i++)
        path = stem + ' (' + i + ')' + extension;
      docs.push({ ...doc, path });
      selected ||= doc.id;
      count++;
    }
  }
  for (const asset of intake.assets) {
    const path = copyFolder + asset.path;
    if (!assets.has(path) || policy === 'update') assets.set(path, { ...asset, path });
  }
  return {
    workspace: { ...workspace, docs, assets: [...assets.values()], selected: selected || workspace.selected },
    count,
  };
}
