import { openDB, type IDBPDatabase } from 'idb';
import type { StoreName } from './schema';
import { CURRENT_SCHEMA_VERSION, runDbMigrations, STORE_NAMES } from './schema';
import { SEED_QUICK_ITEMS, SEED_SUPPLEMENTS, normalizeProfile } from './seed';
import type { Profile } from '../types';

const DB_NAME = 'coach-db';
let dbPromise: Promise<IDBPDatabase> | null = null;

let channel: BroadcastChannel | null = null;
function getChannel(): BroadcastChannel | null {
  if (channel) return channel;
  try {
    if (typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel('coach-sync');
  } catch {
    channel = null;
  }
  return channel;
}

export function getDB(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, CURRENT_SCHEMA_VERSION, {
      upgrade(db, oldVersion, newVersion, tx) {
        runDbMigrations(db as unknown as IDBDatabase, oldVersion, newVersion ?? CURRENT_SCHEMA_VERSION);
        if (oldVersion === 0) {
          const qi = tx.objectStore('quickItems');
          for (const item of SEED_QUICK_ITEMS) void qi.put(item);
          const sup = tx.objectStore('supplements');
          for (const s of SEED_SUPPLEMENTS) void sup.put(s);
        }
      },
      blocking() {
        // Another tab wants a newer schema: close so it can upgrade, reopen lazily.
        void dbPromise?.then((db) => db.close());
        dbPromise = null;
      },
      terminated() {
        dbPromise = null;
      },
    });
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

export function notifyChange(): void {
  try {
    getChannel()?.postMessage({ type: 'changed', at: Date.now() });
  } catch {
    /* ignore */
  }
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await getDB();
  return (await db.getAll(store)) as T[];
}

export async function getOne<T>(store: StoreName, key: IDBValidKey): Promise<T | undefined> {
  const db = await getDB();
  return (await db.get(store, key)) as T | undefined;
}

export async function putOne<T>(store: StoreName, value: T): Promise<void> {
  const db = await getDB();
  await db.put(store, value);
  notifyChange();
}

export async function putMany<T>(store: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await getDB();
  const tx = db.transaction(store, 'readwrite');
  await Promise.all([...values.map((v) => tx.store.put(v)), tx.done]);
  notifyChange();
}

export async function deleteOne(store: StoreName, key: IDBValidKey): Promise<void> {
  const db = await getDB();
  await db.delete(store, key);
  notifyChange();
}

export async function clearStore(store: StoreName): Promise<void> {
  const db = await getDB();
  await db.clear(store);
  notifyChange();
}

export async function getByDate<T>(store: 'meals' | 'workouts' | 'activities', date: string): Promise<T[]> {
  const db = await getDB();
  return (await db.getAllFromIndex(store, 'date', date)) as T[];
}

export async function getProfile(): Promise<Profile> {
  try {
    const stored = (await getOne<Profile>('profile', 'me')) ?? null;
    return normalizeProfile(stored);
  } catch {
    return normalizeProfile(null);
  }
}

/** Read-modify-write in ONE transaction so concurrent tabs never drop each other's fields. */
export async function saveProfile(patch: Partial<Profile>): Promise<Profile> {
  const db = await getDB();
  const tx = db.transaction('profile', 'readwrite');
  const current = normalizeProfile((await tx.store.get('me')) as Profile | undefined);
  const next: Profile = normalizeProfile({
    ...current,
    ...patch,
    models: { ...current.models, ...(patch.models ?? {}) },
    id: 'me',
  });
  await tx.store.put(next);
  await tx.done;
  notifyChange();
  return next;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  try {
    const entry = await getOne<{ key: string; value: unknown }>('settingsMeta', key);
    return entry?.value as T | undefined;
  } catch {
    return undefined;
  }
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getDB();
  await db.put('settingsMeta', { key, value });
}

export async function exportAllData(): Promise<Record<StoreName, unknown[]>> {
  const db = await getDB();
  const tx = db.transaction([...STORE_NAMES], 'readonly');
  const out = {} as Record<StoreName, unknown[]>;
  for (const name of STORE_NAMES) out[name] = await tx.objectStore(name).getAll();
  await tx.done;
  return out;
}

function isKeyed(store: StoreName, v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const keyPath: Record<string, string> = { weights: 'date', measurements: 'date', supplementLog: 'date', lifts: 'exerciseFamily', plans: 'weekStartDate', settingsMeta: 'key' };
  const k = (v as Record<string, unknown>)[keyPath[store] ?? 'id'];
  return typeof k === 'string' || typeof k === 'number';
}

export async function replaceAllData(data: Record<string, unknown[]>): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([...STORE_NAMES], 'readwrite');
  for (const name of STORE_NAMES) {
    const store = tx.objectStore(name);
    await store.clear();
    for (const item of data[name] ?? []) if (isKeyed(name, item)) await store.put(item);
  }
  await tx.done;
  notifyChange();
}

export async function mergeAllData(data: Record<string, unknown[]>): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([...STORE_NAMES], 'readwrite');
  for (const name of STORE_NAMES) {
    const store = tx.objectStore(name);
    for (const item of data[name] ?? []) if (isKeyed(name, item)) await store.put(item);
  }
  await tx.done;
  notifyChange();
}

export async function resetAllData(): Promise<void> {
  const db = await getDB();
  const tx = db.transaction([...STORE_NAMES], 'readwrite');
  for (const name of STORE_NAMES) await tx.objectStore(name).clear();
  for (const item of SEED_QUICK_ITEMS) await tx.objectStore('quickItems').put(item);
  for (const s of SEED_SUPPLEMENTS) await tx.objectStore('supplements').put(s);
  await tx.done;
  notifyChange();
}

export function newId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return prefix + '-' + crypto.randomUUID();
  } catch {
    /* fall through */
  }
  return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
