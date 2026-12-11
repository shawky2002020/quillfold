import { Capacitor } from '@capacitor/core';

export const isMobileApp = Capacitor.isNativePlatform();
export const isWindowsApp = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export function selectionFeedback() {
  if (!isMobileApp) return;
  void import('@capacitor/haptics')
    .then(({ Haptics, ImpactStyle }) => Haptics.impact({ style: ImpactStyle.Light }))
    .catch(() => undefined);
}

export async function shareFile(name: string, file: Blob) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1]);
    reader.onerror = () => reject(new Error('The export file could not be opened.'));
    reader.readAsDataURL(file);
  });
  const saved = await Filesystem.writeFile({
    directory: Directory.Cache,
    path: 'exports/' + name,
    data,
    recursive: true,
  });
  await Share.share({ title: name, files: [saved.uri], dialogTitle: 'Share or save a copy' });
}
