import { useCallback, useEffect, useState } from 'react';
import { getAll, getOne } from '../db/db';
import type { StoreName } from '../db/schema';
import { useApp } from '../state/AppContext';
import { todayISO } from '../lib/dates';

/** Reads a whole store; re-reads whenever app data changes (local writes, other tabs, resume). */
export function useStore<T>(store: StoreName): { data: T[]; loaded: boolean; reload: () => void } {
  const { dataVersion } = useApp();
  const [data, setData] = useState<T[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    getAll<T>(store)
      .then((d) => {
        if (alive) {
          setData(d);
          setLoaded(true);
        }
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [store, dataVersion, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loaded, reload };
}

export function useRecord<T>(store: StoreName, key: IDBValidKey): { value: T | undefined; loaded: boolean } {
  const { dataVersion } = useApp();
  const [value, setValue] = useState<T | undefined>(undefined);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    getOne<T>(store, key)
      .then((v) => {
        if (alive) {
          setValue(v);
          setLoaded(true);
        }
      })
      .catch(() => alive && setLoaded(true));
    return () => {
      alive = false;
    };
  }, [store, String(key), dataVersion]);
  return { value, loaded };
}

/** Today's local date; rolls over at midnight and on resume (sleep-safe). */
export function useToday(): string {
  const [today, setToday] = useState(todayISO);
  useEffect(() => {
    const check = () => setToday((t) => (t === todayISO() ? t : todayISO()));
    const id = window.setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, []);
  return today;
}
