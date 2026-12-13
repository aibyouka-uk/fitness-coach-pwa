import { useEffect, useRef, useState } from 'react';
import { Camera, Calculator, Lightbulb, Plus, Timer, Trash2 } from 'lucide-react';
import type { Activity, BarType, CardioLog, DraftSession, Equipment, ExerciseLog, LiftPoint, LiftRecord, SetEntry, Workout } from '../types';
import { BAR_TYPES } from '../types';
import { Button, Card, ConfirmDialog, ErrorText, IconButton, NumberInput, Select, Sheet, TextInput, Toggle, cx, fmt, useToast } from '../components/ui';
import { PhotoPicker } from '../components/PhotoPicker';
import { errorMessage } from '../components/Importers';
import { useApp } from '../state/AppContext';
import { leaveGuard, useNav } from '../state/nav';
import { useStore } from '../hooks/useData';
import { BAR_WEIGHT, bestEst1RM, liftKey, platesPerSide, suggestWeight, workingSets } from '../lib/training';
import { addTime, formatClock, remainingSec, startRest } from '../lib/restTimer';
import { acquireWakeLock, vibrate } from '../lib/platform';
import { DETAIL_MAX_EDGE, compressImage, makeThumbnail } from '../lib/image';
import { parseCardio } from '../lib/gemini';
import { isNetworkError } from '../lib/aiQueue';
import { deleteOne, getOne, newId, putMany, putOne } from '../db/db';

export function newDraft(date: string, gymDay: Workout['gymDay'], title: string, exercises: ExerciseLog[] = []): DraftSession {
  const now = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const today = now.getFullYear() + '-' + p(now.getMonth() + 1) + '-' + p(now.getDate());
  const startedAt = date === today ? now.toISOString() : new Date(date + 'T12:00:00').toISOString();
  return {
    id: 'current',
    workout: { id: newId('wo'), date, startedAt, endedAt: null, gymDay, title, exercises, cardio: [], notes: '' },
    restEndsAt: null,
    restDurationSec: 90,
    updatedAt: now.toISOString(),
  };
}

/** Upsert the lift history point for this exercise/date; keeps the best est. 1RM of the day. */
export function updatedLift(rec: LiftRecord | undefined, key: string, ex: ExerciseLog, date: string): LiftRecord | null {
  const est = bestEst1RM(ex.sets);
  const work = workingSets(ex.sets);
  if (est == null || work.length === 0) return null;
  const top = [...work].sort((a, b) => b.weightKg - a.weightKg || b.reps - a.reps)[0];
  const point: LiftPoint = { date, est1RM: est, topWeightKg: top.weightKg, topReps: top.reps };
  const hist = (rec?.history ?? []).filter((h) => h.date !== date || h.est1RM > est);
  if (!hist.some((h) => h.date === date)) hist.push(point);
  hist.sort((a, b) => a.date.localeCompare(b.date));
  return { exerciseFamily: key, history: hist };
}

function RestTimer({ draft, save }: { draft: DraftSession; save: (d: DraftSession) => void }) {
  const [now, setNow] = useState(Date.now());
  const buzzed = useRef<number | null>(null);
  const state = draft.restEndsAt ? { startedAt: draft.restEndsAt - draft.restDurationSec * 1000, endsAt: draft.restEndsAt, durationSec: draft.restDurationSec } : null;
  const rem = state ? remainingSec(state, now) : 0;
  useEffect(() => {
    if (!draft.restEndsAt) return;
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [draft.restEndsAt]);
  useEffect(() => {
    if (state && rem === 0 && buzzed.current !== state.endsAt) {
      buzzed.current = state.endsAt;
      // only buzz if it ended recently (not when reopening an old draft hours later)
      if (Date.now() - state.endsAt < 60_000) vibrate([300, 150, 300]);
    }
  }, [rem, state]);
  return (
    <div className="flex items-center gap-2 rounded-tile bg-accent-soft p-[10px]">
      <Timer size={20} aria-hidden="true" />
      <span role="timer" aria-live="off" aria-label={'Rest ' + formatClock(rem)} className={cx('min-w-[4ch] text-xl font-semibold tabular-nums', state && rem === 0 && 'text-accent')}>
        {state ? (rem === 0 ? 'Go!' : formatClock(rem)) : formatClock(draft.restDurationSec)}
      </span>
      <div className="ml-auto flex gap-1">
        {state && rem > 0 && (
          <Button small onClick={() => save({ ...draft, ...(() => { const s = addTime(state, 30, Date.now()); return { restEndsAt: s.endsAt, restDurationSec: s.durationSec }; })() })}>
            +30s
          </Button>
        )}
        <Button
          small
          variant="primary"
          onClick={() => {
            const s = startRest(Date.now(), draft.restDurationSec > 0 && !state ? draft.restDurationSec : 90);
            setNow(Date.now());
            save({ ...draft, restEndsAt: s.endsAt, restDurationSec: s.durationSec });
          }}
        >
          {state ? 'Restart' : 'Start rest'}
        </Button>
        {state && (
          <Button small onClick={() => save({ ...draft, restEndsAt: null, restDurationSec: 90 })}>
            Stop
          </Button>
        )}
      </div>
    </div>
  );
}

function PlateCalc({ barType, initial }: { barType: BarType; initial: number }) {
  const [total, setTotal] = useState<number | null>(initial || null);
  const bar = barType === 'smith' ? BAR_WEIGHT.smith : BAR_WEIGHT.free;
  const r = total ? platesPerSide(total, bar) : null;
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">{(barType === 'smith' ? 'Smith machine bar ' : 'Free bar ') + bar + ' kg'}</p>
      <NumberInput label="Total weight" suffix="kg" value={total} min={0} max={500} onChange={setTotal} />
      {r && (
        <p className="text-sm">
          {r.perSide.length ? 'Per side: ' + r.perSide.join(' + ') + ' kg' : 'Just the bar'}
          {Math.abs(r.remainderKg) > 0.01 && <span className="text-warn">{' (loads ' + fmt(r.loadedKg, 2) + ' kg)'}</span>}
        </p>
      )}
    </div>
  );
}

function ExerciseEditor({ draft, save, workouts, equipment }: { draft: DraftSession; save: (d: DraftSession) => void; workouts: Workout[]; equipment: Equipment[] }) {
  const { bump } = useApp();
  const toast = useToast();
  const blank = (): ExerciseLog => ({ exerciseFamily: '', name: '', barType: 'machine', sets: [], repsMin: 8, repsMax: 12 });
  const [ex, setEx] = useState<ExerciseLog>(blank);
  const [w, setW] = useState<number | null>(null);
  const [reps, setReps] = useState<number | null>(null);
  const [warm, setWarm] = useState(false);
  const [calc, setCalc] = useState(false);
  const [hint, setHint] = useState('');
  const key = ex.exerciseFamily ? liftKey(ex.exerciseFamily, ex.barType) : '';
  const last = key
    ? [...workouts]
        .filter((wo) => wo.id !== draft.workout.id)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
        .flatMap((wo) => wo.exercises.filter((e) => liftKey(e.exerciseFamily, e.barType) === key).map((e) => ({ wo, e })))[0]
    : undefined;
  const pick = (id: string) => {
    const eq = equipment.find((e) => e.id === id);
    if (eq) setEx({ ...ex, equipmentId: eq.id, exerciseFamily: eq.exerciseFamily, name: eq.name, barType: eq.barType });
  };
  const addSet = () => {
    if (w == null || reps == null || reps < 1) return;
    setEx({ ...ex, sets: [...ex.sets, { weightKg: w, reps, warmup: warm }] });
    setWarm(false);
  };
  const saveExercise = async () => {
    if (!ex.exerciseFamily.trim() || ex.sets.length === 0) return;
    const fam = ex.exerciseFamily.trim().toLowerCase().replace(/\s+/g, '_');
    const done: ExerciseLog = { ...ex, exerciseFamily: fam, name: ex.name?.trim() || fam.replace(/_/g, ' '), savedAt: new Date().toISOString() };
    const next = { ...draft, workout: { ...draft.workout, exercises: [...draft.workout.exercises, done] } };
    save(next);
    const k = liftKey(fam, done.barType);
    const rec = updatedLift(await getOne<LiftRecord>('lifts', k), k, done, draft.workout.date);
    if (rec) await putOne('lifts', rec);
    bump();
    toast.show('Saved ' + done.name);
    setEx(blank());
    setW(null);
    setReps(null);
    setHint('');
  };
  return (
    <Card title="Add exercise">
      <div className="space-y-[10px]">
        {equipment.length > 0 && (
          <Select label="Machine" value={ex.equipmentId ?? ''} options={[{ value: '', label: 'Choose a machine…' }, ...equipment.map((e) => ({ value: e.id, label: e.name }))]} onChange={pick} />
        )}
        <div className="grid grid-cols-2 gap-[10px]">
          <TextInput label="Exercise" value={ex.exerciseFamily} onChange={(exerciseFamily) => setEx({ ...ex, exerciseFamily, equipmentId: undefined })} placeholder="e.g. bench_press" />
          <Select label="Bar / type" value={ex.barType} options={BAR_TYPES.map((b) => ({ value: b, label: b === 'smith' ? 'Smith (15 kg)' : b === 'free' ? 'Free bar (20 kg)' : b }))} onChange={(barType) => setEx({ ...ex, barType })} />
        </div>
        {last && <p className="text-sm text-muted">{'Last time (' + last.wo.date + '): ' + workingSets(last.e.sets).map((s) => s.weightKg + '×' + s.reps).join(', ')}</p>}
        <div className="grid grid-cols-2 gap-[10px]">
          <NumberInput label="Rep range min" value={ex.repsMin} min={1} max={30} inputMode="numeric" onChange={(v) => v != null && setEx({ ...ex, repsMin: v })} />
          <NumberInput label="Rep range max" value={ex.repsMax} min={1} max={50} inputMode="numeric" onChange={(v) => v != null && setEx({ ...ex, repsMax: v })} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            small
            icon={<Lightbulb size={16} aria-hidden="true" />}
            disabled={!last}
            onClick={() => {
              if (!last) return;
              const s = suggestWeight({ lastSets: last.e.sets, repsMin: ex.repsMin ?? 8, repsMax: ex.repsMax ?? 12, barType: ex.barType });
              setW(s.weightKg);
              setReps(s.targetReps);
              setHint(s.weightKg + ' kg × ' + s.targetReps + ': ' + s.reason);
            }}
          >
            Suggest weight
          </Button>
          {(ex.barType === 'smith' || ex.barType === 'free') && (
            <Button small icon={<Calculator size={16} aria-hidden="true" />} onClick={() => setCalc(true)}>
              Plates
            </Button>
          )}
        </div>
        {hint && <p className="text-sm text-accent">{hint}</p>}
        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
          <NumberInput label="Weight" suffix="kg" value={w} min={0} max={500} onChange={setW} />
          <NumberInput label="Reps" value={reps} min={1} max={100} inputMode="numeric" onChange={setReps} />
          <IconButton label="Add set" icon={<Plus size={22} />} className="bg-accent text-white" disabled={w == null || reps == null} onClick={addSet} />
        </div>
        <Toggle label="Warm-up set" hint="Excluded from progress and 1RM" checked={warm} onChange={setWarm} />
        {ex.sets.length > 0 && (
          <ol className="space-y-1 text-sm">
            {ex.sets.map((s, i) => (
              <li key={i} className="flex items-center justify-between rounded-tile border border-line px-3">
                <span className={s.warmup ? 'text-muted' : ''}>{'Set ' + (i + 1) + ': ' + s.weightKg + ' kg × ' + s.reps + (s.warmup ? ' (warm-up)' : '')}</span>
                <IconButton label={'Remove set ' + (i + 1)} icon={<Trash2 size={16} />} onClick={() => setEx({ ...ex, sets: ex.sets.filter((_, j) => j !== i) })} />
              </li>
            ))}
          </ol>
        )}
        <Button variant="primary" disabled={!ex.exerciseFamily.trim() || ex.sets.length === 0} onClick={() => void saveExercise()}>
          Save exercise
        </Button>
      </div>
      <Sheet open={calc} onClose={() => setCalc(false)} title="Plate calculator">
        <PlateCalc barType={ex.barType} initial={w ?? 0} />
      </Sheet>
    </Card>
  );
}

function CardioAdd({ draft, save }: { draft: DraftSession; save: (d: DraftSession) => void }) {
  const { profile, online } = useApp();
  const [c, setC] = useState<CardioLog>({ machine: '', durationMin: 0, kcal: 0 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const onPhoto = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setErr('');
    setBusy(true);
    try {
      const thumb = await makeThumbnail(f);
      setC((x) => ({ ...x, photoThumb: thumb }));
      if (!online || !profile.apiKey) {
        setErr(!online ? 'Offline: enter the numbers from the display.' : 'Add your API key in Me to read the display, or type it.');
        return;
      }
      const img = await compressImage(f, DETAIL_MAX_EDGE);
      const r = await parseCardio(profile, img);
      setC((x) => ({ ...x, machine: r.machine, durationMin: r.durationMin, kcal: r.kcal, distanceKm: r.distanceKm ?? undefined }));
    } catch (e) {
      setErr(isNetworkError(e) ? 'No signal: enter the numbers from the display.' : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Cardio machine">
      <div className="space-y-[10px]">
        <PhotoPicker max={1} onPick={(f) => void onPhoto(f)} disabled={busy} label="photo" />
        {busy && <p className="text-sm text-muted">Reading display…</p>}
        <ErrorText>{err}</ErrorText>
        <TextInput label="Machine" value={c.machine} onChange={(machine) => setC({ ...c, machine })} placeholder="e.g. Cross trainer" />
        <div className="grid grid-cols-3 gap-2">
          <NumberInput label="Minutes" value={c.durationMin || null} min={1} max={600} inputMode="numeric" onChange={(v) => setC({ ...c, durationMin: v ?? 0 })} />
          <NumberInput label="kcal" value={c.kcal || null} min={0} max={5000} inputMode="numeric" onChange={(v) => setC({ ...c, kcal: v ?? 0 })} />
          <NumberInput label="km" value={c.distanceKm} min={0} max={300} onChange={(v) => setC({ ...c, distanceKm: v ?? undefined })} />
        </div>
        <Button
          variant="primary"
          disabled={!c.machine.trim() || c.durationMin <= 0}
          onClick={() => {
            save({ ...draft, workout: { ...draft.workout, cardio: [...draft.workout.cardio, { ...c, machine: c.machine.trim() }] } });
            setC({ machine: '', durationMin: 0, kcal: 0 });
          }}
        >
          Add cardio
        </Button>
      </div>
    </Card>
  );
}

export function WorkoutLogger({ draft }: { draft: DraftSession }) {
  const { bump } = useApp();
  const { go } = useNav();
  const toast = useToast();
  const workouts = useStore<Workout>('workouts');
  const equipment = useStore<Equipment>('equipment');
  const [leave, setLeave] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [d, setD] = useState(draft);
  const writing = useRef(Promise.resolve());
  // adopt newer copies written by another tab (BroadcastChannel -> re-read) so tabs don't clobber each other
  useEffect(() => {
    setD((cur) => (cur.workout.id !== draft.workout.id || draft.updatedAt > cur.updatedAt ? draft : cur));
  }, [draft]);
  const [completing, setCompleting] = useState(false);
  const save = (next: DraftSession) => {
    const stamped = { ...next, updatedAt: new Date().toISOString() };
    setD(stamped);
    // serialise draft writes so a slow write can't land after a newer one
    writing.current = writing.current.then(() => putOne('draftSession', stamped)).catch(() => undefined);
  };
  useEffect(() => {
    let release: (() => void) | null = null;
    let cancelled = false;
    void acquireWakeLock().then((r) => (cancelled ? r() : (release = r)));
    return () => {
      cancelled = true;
      release?.();
    };
  }, []);
  // Android back: never leave mid-workout without the prompt (App's back handler consults this guard)
  useEffect(() => {
    leaveGuard.current = () => setLeave(true);
    return () => {
      leaveGuard.current = null;
    };
  }, []);
  const w = d.workout;
  const complete = async () => {
    if (completing) return;
    setCompleting(true);
    await writing.current;
    const endedAt = new Date(w.date === new Date().toISOString().slice(0, 10) ? Date.now() : Date.parse(w.startedAt) + 60 * 60_000).toISOString();
    const done: Workout = { ...w, endedAt, title: w.title.trim() || (w.gymDay ? 'Gym ' + w.gymDay : 'Workout') };
    const acts: Activity[] = w.cardio
      .filter((c) => c.kcal > 0 || c.durationMin > 0)
      .map((c, i) => ({ id: newId('act'), sourceId: done.id + ':cardio:' + i, source: 'app', kind: 'cardio', title: c.machine, date: w.date, start: w.startedAt, durationMin: c.durationMin, kcal: c.kcal, distanceKm: c.distanceKm, linkedWorkoutId: done.id }));
    await putOne('workouts', done);
    if (acts.length) await putMany('activities', acts);
    await deleteOne('draftSession', 'current');
    bump();
    toast.show('Session saved');
  };
  return (
    <div className="space-y-[10px]">
      <Card title="Active session">
        <div className="space-y-[10px]">
          <div className="grid grid-cols-2 gap-[10px]">
            <TextInput label="Title" value={w.title} onChange={(title) => save({ ...d, workout: { ...w, title } })} />
            <TextInput
              label="Date"
              type="date"
              value={w.date}
              onChange={(date) => {
                if (!date) return;
                save({ ...d, workout: { ...w, date, startedAt: date === w.date ? w.startedAt : new Date(date + 'T12:00:00').toISOString() } });
              }}
            />
          </div>
          <Select<string>
            label="Gym day"
            value={w.gymDay ?? 'none'}
            options={[{ value: 'none', label: 'Untagged' }, { value: 'A', label: 'Day A' }, { value: 'B', label: 'Day B' }, { value: 'C', label: 'Day C' }]}
            onChange={(v) => save({ ...d, workout: { ...w, gymDay: v === 'none' ? null : (v as 'A' | 'B' | 'C') } })}
          />
          <RestTimer draft={d} save={save} />
          {w.exercises.length > 0 && (
            <ul className="divide-y divide-line text-sm">
              {w.exercises.map((e, i) => (
                <li key={i} className="flex items-center justify-between py-1">
                  <span>
                    <span className="font-medium">{e.name || e.exerciseFamily}</span>
                    <span className="text-muted">{' · ' + workingSets(e.sets).map((s: SetEntry) => s.weightKg + '×' + s.reps).join(', ')}</span>
                  </span>
                  <IconButton label={'Remove ' + (e.name || e.exerciseFamily)} icon={<Trash2 size={16} />} onClick={() => save({ ...d, workout: { ...w, exercises: w.exercises.filter((_, j) => j !== i) } })} />
                </li>
              ))}
            </ul>
          )}
          {w.cardio.map((c, i) => (
            <p key={i} className="text-sm">{c.machine + ' · ' + c.durationMin + ' min · ' + c.kcal + ' kcal'}</p>
          ))}
        </div>
      </Card>
      <ExerciseEditor draft={d} save={save} workouts={workouts.data} equipment={equipment.data} />
      <CardioAdd draft={d} save={save} />
      <div className="grid grid-cols-2 gap-[10px]">
        <Button variant="danger" onClick={() => setDiscard(true)}>
          Discard
        </Button>
        <Button variant="primary" disabled={completing || (w.exercises.length === 0 && w.cardio.length === 0)} onClick={() => void complete()}>
          Session completed
        </Button>
      </div>
      <p className="flex items-center gap-1 text-xs text-muted"><Camera size={12} aria-hidden="true" /> Everything is saved as a draft as you go.</p>
      <ConfirmDialog
        open={leave}
        title="Leave session?"
        message="It's saved as a draft. You can continue it from Train."
        confirmLabel="Leave"
        onCancel={() => setLeave(false)}
        onConfirm={() => {
          setLeave(false);
          go('today');
        }}
      />
      <ConfirmDialog
        open={discard}
        title="Discard this session?"
        message="The exercises in this draft will be lost. Saved lift history stays."
        confirmLabel="Discard"
        destructive
        onCancel={() => setDiscard(false)}
        onConfirm={async () => {
          setDiscard(false);
          await writing.current;
          await deleteOne('draftSession', 'current');
          bump();
        }}
      />
    </div>
  );
}
