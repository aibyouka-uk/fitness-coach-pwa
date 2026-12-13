import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Profile } from '../types';
import { getDB, getProfile, saveProfile, notifyChange } from '../db/db';
import { normalizeProfile } from '../db/seed';
import {
  canInstall as canInstallNow,
  initInstallCapture,
  promptInstall,
  requestPersistentStorage,
  subscribeInstall,
  wasInstalled,
  type StorageStatus,
} from '../lib/platform';
import { startQueueAutoProcessing } from '../lib/aiQueue';

export interface AppState {
  profile: Profile;
  ready: boolean;
  updateProfile: (patch: Partial<Profile>) => Promise<void>;
  reloadProfile: () => Promise<void>;
  dataVersion: number;
  bump: () => void;
  storageStatus: StorageStatus;
  requestStorage: () => Promise<void>;
  online: boolean;
  canInstall: boolean;
  installed: boolean;
  install: () => Promise<void>;
  isDark: boolean;
  dbError: boolean;
}

export const AppContext = createContext<AppState | null>(null);

function systemDark(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-color-scheme: dark)').matches;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(() => normalizeProfile(null));
  const [ready, setReady] = useState(false);
  const [dataVersion, setDataVersion] = useState(0);
  const [storageStatus, setStorageStatus] = useState<StorageStatus>('unknown');
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  const [canInstall, setCanInstall] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [sysDark, setSysDark] = useState(systemDark);
  const [dbError, setDbError] = useState(false);
  const writeSeq = useRef(0);

  const reloadProfile = useCallback(async () => {
    const seq = writeSeq.current;
    const p = await getProfile().catch(() => null);
    if (!p) return;
    if (seq === writeSeq.current) setProfile(p); // ignore stale reads that raced a local write
  }, []);

  const updateProfile = useCallback(async (patch: Partial<Profile>) => {
    const mine = ++writeSeq.current;
    setProfile((p) => normalizeProfile({ ...p, ...patch, models: { ...p.models, ...(patch.models ?? {}) } }));
    try {
      const saved = await saveProfile(patch);
      if (mine === writeSeq.current) setProfile(saved);
    } catch {
      setDbError(true);
    } // a newer local edit wins; avoids caret jumps while typing
  }, []);

  const bump = useCallback(() => {
    setDataVersion((v) => v + 1);
    notifyChange();
  }, []);

  const requestStorage = useCallback(async () => {
    setStorageStatus(await requestPersistentStorage());
  }, []);

  useEffect(() => {
    let alive = true;
    const timeout = setTimeout(() => {
      // IndexedDB blocked or hanging (private mode, sandbox): run in memory instead of spinning forever
      if (alive) {
        setDbError(true);
        setReady(true);
      }
    }, 6000);
    Promise.resolve()
      .then(getDB)
      .catch(() => alive && setDbError(true));
    getProfile()
      .then((p) => {
        if (!alive) return;
        setProfile(p);
        setReady(true);
      })
      .catch(() => {
        if (!alive) return;
        setDbError(true);
        setReady(true);
      })
      .finally(() => clearTimeout(timeout));
    void requestStorage();
    initInstallCapture();
    const syncInstall = () => {
      setCanInstall(canInstallNow());
      const inst = wasInstalled();
      setInstalled(inst);
      if (inst) void requestStorage();
    };
    syncInstall();
    const unsubInstall = subscribeInstall(syncInstall);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    let ch: BroadcastChannel | null = null;
    try {
      ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('coach-sync') : null;
      if (ch) {
        ch.onmessage = () => {
          void reloadProfile();
          setDataVersion((v) => v + 1);
        };
      }
    } catch {
      ch = null;
    }
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        void reloadProfile();
        setDataVersion((v) => v + 1);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onMq = () => setSysDark(systemDark());
    mq?.addEventListener?.('change', onMq);
    let stopQueue = () => {};
    try {
      stopQueue = startQueueAutoProcessing(getProfile, () => setDataVersion((v) => v + 1));
    } catch {
      /* storage unavailable */
    }
    return () => {
      alive = false;
      unsubInstall();
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      ch?.close();
      document.removeEventListener('visibilitychange', onVis);
      mq?.removeEventListener?.('change', onMq);
      stopQueue();
    };
  }, [reloadProfile, requestStorage]);

  const isDark = profile.theme === 'dark' || (profile.theme === 'system' && sysDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.style.colorScheme = isDark ? 'dark' : 'light';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      m.setAttribute('content', isDark ? '#111316' : '#f5f5f2');
      m.removeAttribute('media');
    });
  }, [isDark]);

  const install = useCallback(async () => {
    const r = await promptInstall();
    setCanInstall(canInstallNow());
    if (r === 'accepted') {
      setInstalled(true);
      void requestStorage();
    }
  }, [requestStorage]);

  const value = useMemo<AppState>(
    () => ({ profile, ready, updateProfile, reloadProfile, dataVersion, bump, storageStatus, requestStorage, online, canInstall, installed, install, isDark, dbError }),
    [profile, ready, updateProfile, reloadProfile, dataVersion, bump, storageStatus, requestStorage, online, canInstall, installed, install, isDark, dbError]
  );
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

export default AppProvider;
