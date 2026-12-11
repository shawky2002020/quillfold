import { isMobileApp, isWindowsApp } from './native';

type InstallPrompt = Event & {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let available: InstallPrompt | undefined;
const subscribers = new Set<() => void>();
const mode = window.matchMedia('(display-mode: standalone)');

export const isDesktop = isWindowsApp || mode.matches;
export const desktopInstallStatus = () =>
  isDesktop || isMobileApp ? 'installed' : available ? 'available' : 'browser';
export function subscribeToInstall(listener: () => void) {
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

function requestDurableStorage() {
  void navigator.storage?.persist?.().catch(() => undefined);
}

if (mode.matches) requestDurableStorage();

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  available = event as InstallPrompt;
  for (const listener of subscribers) listener();
});

window.addEventListener('appinstalled', () => {
  available = undefined;
  requestDurableStorage();
  for (const listener of subscribers) listener();
});

export async function installDesktop() {
  const prompt = available;
  if (!prompt) return;
  available = undefined;
  for (const listener of subscribers) listener();
  await prompt.prompt();
}
