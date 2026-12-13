import { getAll, getOne, putOne, deleteOne, newId } from '../db/db';
import type { AIQueueItem, AIQueueKind, Meal, MealItem, Profile } from '../types';
import { chunk } from './image';
import {
  GeminiError,
  parseMealPhotos,
  parseMealText,
  splitMeal,
  parseFitbit,
  parseScale,
  parseCardio,
  identifyMachines,
  buildSession,
  weeklyReview,
} from './gemini';

export function isNetworkError(e: unknown): boolean {
  if (e instanceof GeminiError) return e.kind === 'network';
  if (e instanceof TypeError) return true;
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export async function enqueueAI(kind: AIQueueKind, images: string[], context: Record<string, unknown>): Promise<AIQueueItem> {
  const item: AIQueueItem = { id: newId('q'), kind, createdAt: Date.now(), images, context, status: 'pending' };
  await putOne('aiQueue', item);
  return item;
}

export function listQueue(): Promise<AIQueueItem[]> {
  return getAll<AIQueueItem>('aiQueue');
}

export async function pendingCount(kind?: AIQueueKind): Promise<number> {
  const items = await listQueue();
  return items.filter((i) => (i.status === 'pending' || i.status === 'processing') && (!kind || i.kind === kind)).length;
}

export async function markConsumed(id: string): Promise<void> {
  const item = await getOne<AIQueueItem>('aiQueue', id);
  if (item) await putOne('aiQueue', { ...item, status: 'consumed', images: [] });
}

export function removeQueueItem(id: string): Promise<void> {
  return deleteOne('aiQueue', id);
}

async function chunked<R>(images: string[], fn: (c: string[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (const c of chunk(images, 4)) out.push(...(await fn(c)));
  return out;
}

export async function runQueueItem(profile: Profile, item: AIQueueItem): Promise<unknown> {
  const ctx = item.context ?? {};
  switch (item.kind) {
    case 'mealPhotos': {
      const mode = ctx.mode === 'one' ? 'one' : 'separate';
      if (mode === 'one') return parseMealPhotos(profile, item.images.slice(0, 4), 'one');
      return { meals: await chunked(item.images, async (c) => (await parseMealPhotos(profile, c, 'separate')).meals) };
    }
    case 'mealText':
      return parseMealText(profile, String(ctx.text ?? ''));
    case 'splitMeal':
      return splitMeal(profile, { title: String(ctx.title ?? 'Meal'), items: (Array.isArray(ctx.items) ? ctx.items : []) as MealItem[] } as Pick<Meal, 'title' | 'items'>);
    case 'fitbit':
      return { activities: await chunked(item.images, async (c) => (await parseFitbit(profile, c)).activities) };
    case 'scale':
      return { readings: await chunked(item.images, async (c) => (await parseScale(profile, c)).readings) };
    case 'cardio':
      return parseCardio(profile, item.images[0] ?? '');
    case 'machines':
      return { machines: await chunked(item.images, async (c) => (await identifyMachines(profile, c)).machines) };
    case 'buildSession':
      return buildSession(profile, ctx);
    case 'weeklyReview':
      return weeklyReview(profile, ctx);
    default:
      throw new Error('Unknown queue item');
  }
}

let inFlight: Promise<number> | null = null;

async function processAll(profile: Profile): Promise<number> {
  let done = 0;
  const items = (await listQueue()).filter((i) => i.status === 'pending').sort((a, b) => a.createdAt - b.createdAt);
  for (const it of items) {
    const current = await getOne<AIQueueItem>('aiQueue', it.id);
    if (!current || current.status !== 'pending') continue;
    await putOne('aiQueue', { ...current, status: 'processing' });
    try {
      const result = await runQueueItem(profile, current);
      await putOne('aiQueue', { ...current, status: 'done', result, error: undefined });
      done++;
    } catch (e) {
      if (isNetworkError(e)) {
        await putOne('aiQueue', { ...current, status: 'pending' });
        break; // still offline: stop and wait for the next 'online' event
      }
      await putOne('aiQueue', { ...current, status: 'failed', error: e instanceof GeminiError ? e.userMessage : e instanceof Error ? e.message : 'Failed' });
    }
  }
  return done;
}

/** Process pending items once; safe across tabs (Web Locks) and within a tab (in-flight promise). */
export function processQueue(profile: Profile): Promise<number> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return Promise.resolve(0);
  if (!profile.apiKey) return Promise.resolve(0);
  if (inFlight) return inFlight;
  const run = async (): Promise<number> => {
    const locks = (typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined);
    if (locks && typeof locks.request === 'function') {
      return locks.request('coach-ai-queue', { ifAvailable: true }, async (lock) => (lock ? processAll(profile) : 0));
    }
    return processAll(profile);
  };
  inFlight = run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

/** Items left in 'processing' by a killed tab are put back to pending on startup (only when no other tab holds the lock). */
async function recoverStale(): Promise<void> {
  const items = await listQueue();
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const it of items) {
    if (it.status === 'processing' && it.createdAt < cutoff) await putOne('aiQueue', { ...it, status: 'pending' });
  }
}

export function startQueueAutoProcessing(getProfile: () => Promise<Profile>, onDone?: () => void): () => void {
  const once = async () => {
    try {
      const n = await processQueue(await getProfile());
      if (n > 0) onDone?.();
    } catch {
      /* ignore */
    }
  };
  void recoverStale().then(once, () => undefined);
  const onOnline = () => void once();
  const onVisible = () => document.visibilityState === 'visible' && void once();
  window.addEventListener('online', onOnline);
  document.addEventListener('visibilitychange', onVisible);
  // flaky connections can fail while navigator.onLine stays true: retry pending items every 2 minutes
  const timer = window.setInterval(() => void pendingCount().then((n) => { if (n > 0) void once(); }), 120_000);
  return () => {
    window.removeEventListener('online', onOnline);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
  };
}
