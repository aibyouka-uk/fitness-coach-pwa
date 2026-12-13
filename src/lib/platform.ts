export function isMiBrowser(ua?: string): boolean {
  const u = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /MiuiBrowser/i.test(u);
}

export function isIOS(ua?: string, maxTouchPoints?: number): boolean {
  const u = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const touches = maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0);
  if (/iPhone|iPod|iPad/.test(u)) return true;
  return /Macintosh/.test(u) && touches > 1;
}

export function isAndroid(ua?: string): boolean {
  const u = ua ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Android/i.test(u);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true;
    if (window.matchMedia?.('(display-mode: fullscreen)').matches) return true;
  } catch {
    /* ignore */
  }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export type StorageStatus = 'persistent' | 'may be cleared' | 'unknown';

export async function requestPersistentStorage(): Promise<StorageStatus> {
  if (typeof navigator === 'undefined' || !navigator.storage) return 'unknown';
  try {
    if (navigator.storage.persisted && (await navigator.storage.persisted())) return 'persistent';
    if (!navigator.storage.persist) return 'unknown';
    return (await navigator.storage.persist()) ? 'persistent' : 'may be cleared';
  } catch {
    return 'unknown';
  }
}

export function storageStatusLabel(s: StorageStatus): string {
  return s === 'persistent' ? 'Storage: persistent' : s === 'may be cleared' ? 'Storage: may be cleared' : 'Storage: unknown';
}

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
let captureStarted = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((cb) => cb());

export function initInstallCapture(): void {
  if (captureStarted || typeof window === 'undefined') return;
  captureStarted = true;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

export function canInstall(): boolean {
  return deferred !== null && !installed && !isStandalone();
}

export function wasInstalled(): boolean {
  return installed || isStandalone();
}

export function subscribeInstall(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const ev = deferred;
  if (!ev) return 'unavailable';
  deferred = null; // a prompt event can only be used once
  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    if (choice.outcome === 'accepted') installed = true;
    return choice.outcome;
  } catch {
    return 'unavailable';
  } finally {
    emit();
  }
}

interface WakeLockSentinelLike {
  release(): Promise<void>;
}

/** Keeps the screen on; re-acquires when the page becomes visible again. Returns a release function. */
export async function acquireWakeLock(): Promise<() => void> {
  const wl = (typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }).wakeLock : undefined);
  if (!wl) return () => {};
  let sentinel: WakeLockSentinelLike | null = null;
  let released = false;
  const request = async () => {
    try {
      const s = await wl.request('screen');
      if (released) void s.release().catch(() => undefined);
      else sentinel = s;
    } catch {
      sentinel = null;
    }
  };
  const onVis = () => {
    if (!released && document.visibilityState === 'visible') void request();
  };
  await request();
  document.addEventListener('visibilitychange', onVis);
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', onVis);
    void sentinel?.release().catch(() => undefined);
    sentinel = null;
  };
}

export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}
