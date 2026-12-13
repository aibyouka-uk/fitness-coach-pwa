import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import type { Activity, AIQueueItem, AIQueueKind, Equipment, EquipmentDay, Profile, WeightEntry, Workout } from '../types';
import { BAR_TYPES, EQUIPMENT_DAYS } from '../types';
import { Banner, Button, Card, Chip, ErrorText, IconButton, NumberInput, Select, Spinner, TextInput, useToast } from './ui';
import { PhotoPicker } from './PhotoPicker';
import { useApp } from '../state/AppContext';
import { useStore } from '../hooks/useData';
import { BATCH_MAX_EDGE, DETAIL_MAX_EDGE, MAX_BATCH_SCREENSHOTS, compressImage, makeThumbnail, processInChunks, progressLabel } from '../lib/image';
import { GeminiError, identifyMachines, parseFitbit, parseScale } from '../lib/gemini';
import { enqueueAI, isNetworkError, markConsumed, removeQueueItem } from '../lib/aiQueue';
import type { FitbitAI, MachineAI, ScaleAI } from '../lib/guards';
import { isFitbitParseResult, isMachineIdResult, isScaleParseResult } from '../lib/guards';
import { dedupeActivities, fitbitToActivity, linkWorkouts } from '../lib/activities';
import { getAll, newId, putMany } from '../db/db';

export function errorMessage(e: unknown): string {
  if (e instanceof GeminiError) return e.userMessage;
  if (e instanceof Error && e.message) return e.message;
  return 'Something went wrong';
}

/** Queue items of a kind that are waiting, failed or ready for review. */
export function QueuedItems<R>({ kind, fromResult, onReview }: { kind: AIQueueKind; fromResult: (r: unknown) => R[] | null; onReview: (items: R[], queueId: string) => void }) {
  const { data } = useStore<AIQueueItem>('aiQueue');
  const { bump } = useApp();
  const mine = data.filter((q) => q.kind === kind && q.status !== 'consumed').sort((a, b) => a.createdAt - b.createdAt);
  if (mine.length === 0) return null;
  return (
    <div className="space-y-2">
      {mine.map((q) => {
        const waiting = q.status === 'pending' || q.status === 'processing';
        const parsed = q.status === 'done' ? fromResult(q.result) : null;
        return (
          <Banner
            key={q.id}
            tone={q.status === 'failed' || (q.status === 'done' && !parsed) ? 'bad' : waiting ? 'warn' : 'info'}
            action={
              q.status === 'done' && parsed ? (
                <Button small variant="primary" onClick={() => onReview(parsed, q.id)}>
                  Review
                </Button>
              ) : undefined
            }
            onDismiss={async () => {
              await removeQueueItem(q.id);
              bump();
            }}
          >
            {waiting
              ? 'Waiting for signal' + (q.images.length ? ' (' + q.images.length + ' photo' + (q.images.length === 1 ? '' : 's') + ')' : '')
              : q.status === 'failed'
                ? 'AI request failed: ' + (q.error ?? 'unknown error')
                : parsed
                  ? 'AI result ready to review'
                  : MSG_MALFORMED}
          </Banner>
        );
      })}
    </div>
  );
}
const MSG_MALFORMED = 'The AI reply could not be read. Retry or enter it manually.';

export interface PhotoImportProps<R> {
  kind: AIQueueKind;
  title: string;
  hint?: ReactNode;
  max: number;
  maxEdge: number;
  chunkSize?: number;
  camera?: boolean;
  context?: Record<string, unknown>;
  call: (profile: Profile, images: string[]) => Promise<R[]>;
  fromResult: (r: unknown) => R[] | null;
  renderPreview: (items: R[], setItems: (r: R[]) => void) => ReactNode;
  onSave: (items: R[], thumbs: string[]) => Promise<string>;
  extra?: ReactNode;
  bare?: boolean;
}

/**
 * Generic photo -> Gemini -> editable preview -> save flow.
 * Max 4 images per call, chunks sent sequentially with "Reading X of Y"; partial failures keep results
 * and offer "Retry the remaining photos"; offline/network errors go to the AI queue ("Waiting for signal").
 */
export function PhotoImport<R>(p: PhotoImportProps<R>) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [items, setItems] = useState<R[] | null>(null);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [failed, setFailed] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [queueId, setQueueId] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const run = async (images: string[], keep: R[]) => {
    setBusy(true);
    setError('');
    setFailed([]);
    try {
      if (!online) {
        await enqueueAI(p.kind, images, p.context ?? {});
        bump();
        toast.show('Saved. Waiting for signal');
        if (alive.current) setItems(keep.length ? keep : null);
        return;
      }
      if (!profile.apiKey) {
        setError('Add your Gemini API key in Me first, or enter it manually.');
        return;
      }
      const size = p.chunkSize ?? 4;
      setProgress(progressLabel(Math.min(size, images.length), images.length));
      const out = await processInChunks<string, R>(
        images,
        (c) => p.call(profile, c),
        (done, total) => alive.current && setProgress(done < total ? progressLabel(Math.min(done + size, total), total) : ''),
        size
      );
      if (!alive.current) return;
      const merged = [...keep, ...out.results];
      if (out.failed.length && out.failed.length === images.length && navigator.onLine === false) {
        await enqueueAI(p.kind, images, p.context ?? {});
        bump();
        toast.show('Saved. Waiting for signal');
        setItems(keep.length ? keep : null);
        return;
      }
      setItems(merged);
      setFailed(out.failed);
      if (out.errors.length) setError(out.errors[0]);
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueAI(p.kind, images, p.context ?? {});
        bump();
        toast.show('Saved. Waiting for signal');
      } else setError(errorMessage(e));
    } finally {
      if (alive.current) {
        setBusy(false);
        setProgress('');
      }
    }
  };

  const onPick = async (files: File[]) => {
    setBusy(true);
    setProgress('Preparing photos…');
    try {
      const imgs: string[] = [];
      const th: string[] = [];
      for (const f of files) {
        imgs.push(await compressImage(f, p.maxEdge));
        th.push(await makeThumbnail(f));
      }
      setThumbs(th);
      await run(imgs, []);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
      setProgress('');
    }
  };

  const reset = () => {
    setItems(null);
    setThumbs([]);
    setFailed([]);
    setError('');
    setQueueId(null);
  };

  const body = (
    <div className="space-y-[10px]">
      {p.hint && <p className="text-sm text-muted">{p.hint}</p>}
      {p.extra}
      {items === null && <PhotoPicker max={p.max} camera={p.camera} onPick={(f) => void onPick(f)} disabled={busy} />}
      {busy && <Spinner label={progress || 'Reading…'} />}
      <ErrorText>{error}</ErrorText>
      {failed.length > 0 && !busy && (
        <Button onClick={() => void run(failed, items ?? [])}>{'Retry the remaining photos (' + failed.length + ')'}</Button>
      )}
      {items !== null && (
        <div className="space-y-[10px]">
          {items.length === 0 ? <p className="text-sm text-muted">Nothing found. Try clearer photos or enter it manually.</p> : p.renderPreview(items, setItems)}
          <div className="grid grid-cols-2 gap-[10px]">
            <Button onClick={reset}>Discard</Button>
            <Button
              variant="primary"
              disabled={busy || items.length === 0}
              onClick={async () => {
                setBusy(true);
                try {
                  const msg = await p.onSave(items, thumbs);
                  if (queueId) await markConsumed(queueId);
                  bump();
                  toast.show(msg);
                  reset();
                } catch (e) {
                  setError(errorMessage(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save
            </Button>
          </div>
        </div>
      )}
      {items === null && (
        <QueuedItems<R>
          kind={p.kind}
          fromResult={p.fromResult}
          onReview={(r, id) => {
            setItems(r);
            setThumbs([]);
            setQueueId(id);
          }}
        />
      )}
    </div>
  );
  if (p.bare) return body;
  return <Card title={p.title}>{body}</Card>;
}

/* ---------- Fitbit ---------- */

function RemoveBtn({ onClick, label }: { onClick: () => void; label: string }) {
  return <IconButton label={label} icon={<Trash2 size={18} />} onClick={onClick} />;
}

export async function saveFitbitActivities(items: FitbitAI[]): Promise<string> {
  const [existing, workouts] = await Promise.all([getAll<Activity>('activities'), getAll<Workout>('workouts')]);
  const incoming = items.map((a) => fitbitToActivity(a, newId('act')));
  const { added, duplicates } = dedupeActivities(existing, incoming);
  const { activities, links } = linkWorkouts(added, workouts);
  await putMany('activities', activities);
  return 'Saved ' + added.length + ' activit' + (added.length === 1 ? 'y' : 'ies') + (duplicates.length ? ', skipped ' + duplicates.length + ' duplicate' + (duplicates.length === 1 ? '' : 's') : '') + (links.length ? ', linked ' + links.length + ' to workouts' : '');
}

export function FitbitImporter({ bare }: { bare?: boolean }) {
  return (
    <PhotoImport<FitbitAI>
      kind="fitbit"
      title="Import Fitbit screenshots"
      hint="Pick screenshots of your Fitbit exercise list. Duplicates are skipped and gym sessions are linked to your workouts."
      max={MAX_BATCH_SCREENSHOTS}
      maxEdge={DETAIL_MAX_EDGE}
      camera={false}
      bare={bare}
      call={async (p, imgs) => (await parseFitbit(p, imgs)).activities}
      fromResult={(r) => (isFitbitParseResult(r) ? r.activities : null)}
      onSave={(items) => saveFitbitActivities(items)}
      renderPreview={(items, set) => (
        <ul className="space-y-2">
          {items.map((a, i) => (
            <li key={i} className="rounded-tile border border-line p-[10px]">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-medium">{a.title}</div>
                  <div className="text-xs text-muted">{a.date + ' ' + a.startTime + ' · ' + a.kind.replace('_', ' ')}</div>
                </div>
                <RemoveBtn label={'Remove ' + a.title} onClick={() => set(items.filter((_, j) => j !== i))} />
              </div>
              <div className="mt-2 grid grid-cols-2 gap-[10px]">
                <NumberInput label="Minutes" value={a.durationMin} min={1} max={1440} inputMode="numeric" onChange={(v) => v != null && set(items.map((x, j) => (j === i ? { ...x, durationMin: v } : x)))} />
                <NumberInput label="kcal" value={a.kcal} min={0} max={10000} inputMode="numeric" onChange={(v) => v != null && set(items.map((x, j) => (j === i ? { ...x, kcal: v } : x)))} />
              </div>
            </li>
          ))}
        </ul>
      )}
    />
  );
}

/* ---------- Smart scale ---------- */

export async function saveScaleReadings(items: ScaleAI[]): Promise<string> {
  const valid = items.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.weightKg > 20 && r.weightKg < 400);
  const entries: WeightEntry[] = valid.map((r) => ({
    date: r.date,
    kg: Math.round(r.weightKg * 10) / 10,
    bodyFatPct: r.bodyFatPct ?? undefined,
    muscleKg: r.muscleKg ?? undefined,
    waterPct: r.waterPct ?? undefined,
    visceralFat: r.visceralFat ?? undefined,
    boneKg: r.boneKg ?? undefined,
    source: 'scale',
  }));
  await putMany('weights', entries);
  return 'Saved ' + entries.length + ' scale reading' + (entries.length === 1 ? '' : 's');
}

export function ScaleImporter({ bare, title = 'Import smart scale screenshots', max = MAX_BATCH_SCREENSHOTS }: { bare?: boolean; title?: string; max?: number }) {
  return (
    <PhotoImport<ScaleAI>
      kind="scale"
      title={title}
      hint="Screenshots from your scale app. One reading per date; a new reading replaces that day's weight."
      max={max}
      maxEdge={DETAIL_MAX_EDGE}
      camera={false}
      bare={bare}
      call={async (p, imgs) => (await parseScale(p, imgs)).readings}
      fromResult={(r) => (isScaleParseResult(r) ? r.readings : null)}
      onSave={(items) => saveScaleReadings(items)}
      renderPreview={(items, set) => (
        <ul className="space-y-2">
          {items.map((r, i) => (
            <li key={i} className="rounded-tile border border-line p-[10px]">
              <div className="flex items-center justify-between">
                <span className="font-medium">{r.date}</span>
                <RemoveBtn label={'Remove reading ' + r.date} onClick={() => set(items.filter((_, j) => j !== i))} />
              </div>
              <div className="grid grid-cols-2 gap-[10px]">
                <NumberInput label="Weight" suffix="kg" value={r.weightKg} min={20} max={400} onChange={(v) => v != null && set(items.map((x, j) => (j === i ? { ...x, weightKg: v } : x)))} />
                <NumberInput label="Body fat" suffix="%" value={r.bodyFatPct} min={2} max={70} onChange={(v) => set(items.map((x, j) => (j === i ? { ...x, bodyFatPct: v } : x)))} />
              </div>
            </li>
          ))}
        </ul>
      )}
    />
  );
}

/* ---------- Gym machines ---------- */

export function machineToEquipment(m: MachineAI): Equipment {
  return {
    id: newId('eq'),
    name: m.name.slice(0, 80),
    exerciseFamily: m.exerciseFamily.trim().toLowerCase().replace(/\s+/g, '_').slice(0, 60) || 'exercise',
    barType: m.barType,
    muscleGroups: m.muscleGroups.slice(0, 6),
    days: m.days.length ? m.days : ['A'],
  };
}

export function MachineFields({ m, onChange }: { m: MachineAI; onChange: (m: MachineAI) => void }) {
  return (
    <div className="space-y-2">
      <TextInput label="Name" value={m.name} onChange={(name) => onChange({ ...m, name })} />
      <TextInput label="Exercise family" value={m.exerciseFamily} onChange={(exerciseFamily) => onChange({ ...m, exerciseFamily })} hint="Same family = same strength history, e.g. chest_press" />
      <Select label="Bar / type" value={m.barType} options={BAR_TYPES.map((b) => ({ value: b, label: b }))} onChange={(barType) => onChange({ ...m, barType })} />
      <div role="group" aria-label="Days" className="flex flex-wrap gap-2">
        {EQUIPMENT_DAYS.map((d: EquipmentDay) => (
          <Chip key={d} label={d === 'Cardio' ? 'Cardio' : 'Day ' + d} pressed={m.days.includes(d)} onClick={() => onChange({ ...m, days: m.days.includes(d) ? m.days.filter((x) => x !== d) : [...m.days, d] })} />
        ))}
      </div>
    </div>
  );
}

export function MachineImporter({ bare }: { bare?: boolean }) {
  return (
    <PhotoImport<MachineAI>
      kind="machines"
      title="Add machines by photo"
      hint="Photograph each machine (or its label). Up to 20 photos, read 4 at a time."
      max={MAX_BATCH_SCREENSHOTS}
      maxEdge={BATCH_MAX_EDGE}
      bare={bare}
      call={async (p, imgs) => (await identifyMachines(p, imgs)).machines}
      fromResult={(r) => (isMachineIdResult(r) ? r.machines : null)}
      onSave={async (items, thumbs) => {
        const eq = items.map((m, i) => ({ ...machineToEquipment(m), photoThumb: thumbs.length === items.length ? thumbs[i] : undefined }));
        await putMany('equipment', eq);
        return 'Saved ' + eq.length + ' machine' + (eq.length === 1 ? '' : 's');
      }}
      renderPreview={(items, set) => (
        <ul className="space-y-2">
          {items.map((m, i) => (
            <li key={i} className="rounded-tile border border-line p-[10px]">
              <div className="flex justify-end">
                <RemoveBtn label={'Remove ' + m.name} onClick={() => set(items.filter((_, j) => j !== i))} />
              </div>
              <MachineFields m={m} onChange={(nm) => set(items.map((x, j) => (j === i ? nm : x)))} />
            </li>
          ))}
        </ul>
      )}
    />
  );
}
