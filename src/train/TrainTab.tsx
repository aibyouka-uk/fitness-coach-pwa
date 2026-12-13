import { useState } from 'react';
import { ArrowLeftRight, Bot, Check, Play, Trash2 } from 'lucide-react';
import type { Activity, ActivityKind, DraftSession, Equipment, ExerciseLog, LiftRecord, WeekPlan, Workout } from '../types';
import type { WorkoutPlanResult } from '../lib/guards';
import { isWorkoutPlanResult } from '../lib/guards';
import { Banner, Button, Card, ConfirmDialog, EmptyState, ErrorText, IconButton, NumberInput, Select, Sheet, Spinner, TextInput, Toggle, cx, fmt, useToast } from '../components/ui';
import { QueuedItems, errorMessage } from '../components/Importers';
import { SESSION_LABEL } from '../components/ProfileForms';
import { WorkoutLogger, newDraft } from './WorkoutLogger';
import { useApp } from '../state/AppContext';
import { useRecord, useStore, useToday } from '../hooks/useData';
import { gymOn, lastGymDay, usePlan } from '../hooks/usePlan';
import { classifyBike, isGymSession, nextGymDay, swapDays } from '../lib/training';
import { DAY_NAMES, addDays, dayIndexMon0, formatShort, mondayOf } from '../lib/dates';
import { buildSession } from '../lib/gemini';
import { enqueueAI, isNetworkError, markConsumed } from '../lib/aiQueue';
import { deleteOne, newId, putOne } from '../db/db';

function WeekView({ today }: { today: string }) {
  const { profile, bump } = useApp();
  const toast = useToast();
  const { base, plan, workouts, activities } = usePlan(profile, today);
  const [sel, setSel] = useState<number | null>(null);
  const monday = mondayOf(today);
  const ti = dayIndexMon0(today);
  const store = async (p: WeekPlan) => {
    await putOne('plans', p);
    bump();
  };
  const tap = async (i: number) => {
    if (i < ti) return;
    if (sel === null) return setSel(i);
    if (sel === i) return setSel(null);
    const prevSun = gymOn(addDays(monday, -1), workouts, activities);
    const nextMon = isGymSession(profile.weeklyTemplate[0]?.type ?? null);
    const r = swapDays(base, sel, i, prevSun, nextMon);
    setSel(null);
    if (!r.ok) return toast.show(r.reason ?? 'Can’t swap those days');
    await store(r.plan);
    toast.show('Swapped ' + DAY_NAMES[sel] + ' and ' + DAY_NAMES[i]);
  };
  return (
    <Card title="This week" action={<span className="text-xs text-muted">Tap two days to swap</span>}>
      <Toggle label="No pool this week" checked={plan.noPool} onChange={(noPool) => void store({ ...base, noPool })} />
      <ul className="mt-2 space-y-1">
        {plan.days.map((d, i) => {
          const s = d.session;
          const orig = base.days[i]?.session;
          const missedMoved = i < ti && orig && !d.completed && !s;
          return (
            <li key={d.date}>
              <button
                type="button"
                aria-pressed={sel === i}
                disabled={i < ti}
                onClick={() => void tap(i)}
                className={cx('flex min-h-12 w-full items-center gap-3 rounded-tile border px-3 text-left', sel === i ? 'border-accent bg-accent-soft' : 'border-line', d.date === today && 'font-semibold', i < ti && 'opacity-70')}
              >
                <span className="w-10 text-sm">{DAY_NAMES[i]}</span>
                <span className="min-w-0 flex-1 truncate">
                  {s ? SESSION_LABEL[s.type] : missedMoved ? <span className="text-muted line-through">{SESSION_LABEL[orig.type]}</span> : <span className="text-muted">Rest</span>}
                  {s?.alt && !d.completed && <span className="text-xs text-muted">{' / ' + SESSION_LABEL[s.alt]}</span>}
                  {d.movedFrom != null && <span className="text-xs text-muted">{' · from ' + DAY_NAMES[d.movedFrom]}</span>}
                </span>
                {d.completed && <Check size={18} className="text-accent" aria-label="Done" />}
                {sel === i && <ArrowLeftRight size={16} aria-hidden="true" />}
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-muted">Missed sessions move to the next free day this week. Never carried into next week.</p>
    </Card>
  );
}

function planToExercises(r: WorkoutPlanResult, equipment: Equipment[]): ExerciseLog[] {
  return r.exercises.map((e) => {
    const eq = equipment.find((x) => x.exerciseFamily === e.exerciseFamily);
    return { exerciseFamily: e.exerciseFamily, name: e.name, equipmentId: eq?.id, barType: eq?.barType ?? 'machine', sets: [], repsMin: e.repsMin, repsMax: e.repsMax };
  });
}

function CoachCard({ today, onStart }: { today: string; onStart: (title: string, ex: ExerciseLog[]) => void }) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const { plan, workouts } = usePlan(profile, today);
  const equipment = useStore<Equipment>('equipment');
  const lifts = useStore<LiftRecord>('lifts');
  const [res, setRes] = useState<WorkoutPlanResult | null>(null);
  const [qid, setQid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const gymDay = profile.split === 'abc' ? nextGymDay(lastGymDay(workouts)) : null;
  const ctx = () => ({
    date: today,
    plannedSession: plan.days.find((d) => d.date === today)?.session?.type ?? 'none',
    gymDay,
    split: profile.split,
    sessionMinutes: profile.sessionMinutes,
    injuries: profile.injuries,
    equipment: equipment.data.filter((e) => !gymDay || e.days.includes(gymDay)).map((e) => ({ name: e.name, exerciseFamily: e.exerciseFamily, barType: e.barType, muscleGroups: e.muscleGroups })),
    recentLifts: lifts.data.map((l) => ({ lift: l.exerciseFamily, last: l.history.at(-1) })).slice(0, 30),
  });
  const run = async () => {
    setErr('');
    const c = ctx();
    if (!online) {
      await enqueueAI('buildSession', [], c);
      bump();
      return toast.show('Saved. Waiting for signal');
    }
    if (!profile.apiKey) return setErr('Add your Gemini API key in Me first.');
    setBusy(true);
    try {
      setRes(await buildSession(profile, c));
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueAI('buildSession', [], c);
        bump();
        toast.show('Saved. Waiting for signal');
      } else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="AI coach" action={gymDay && <span className="text-sm text-muted">{'Next: Gym ' + gymDay}</span>}>
      <div className="space-y-[10px]">
        {!res && (
          <Button variant="primary" icon={<Bot size={18} aria-hidden="true" />} disabled={busy} onClick={() => void run()}>
            {"Build today's session"}
          </Button>
        )}
        {busy && <Spinner label="Building…" />}
        <ErrorText>{err}</ErrorText>
        {!res && <QueuedItems<WorkoutPlanResult> kind="buildSession" fromResult={(r) => (isWorkoutPlanResult(r) ? [r] : null)} onReview={(r, id) => { setRes(r[0] ?? null); setQid(id); }} />}
        {res && (
          <div className="space-y-2">
            <h3 className="font-semibold">{res.title}</h3>
            {res.warmup && <p className="text-sm text-muted">{'Warm-up: ' + res.warmup}</p>}
            <ol className="list-decimal space-y-1 pl-5 text-sm">
              {res.exercises.map((e, i) => (
                <li key={i}>
                  {e.name + ': ' + e.sets + ' × ' + e.repsMin + '–' + e.repsMax + (e.weightKg ? ' @ ' + e.weightKg + ' kg' : '')}
                  {e.notes && <span className="text-muted">{' · ' + e.notes}</span>}
                </li>
              ))}
            </ol>
            {res.notes && <p className="text-sm text-muted">{res.notes}</p>}
            <div className="grid grid-cols-2 gap-[10px]">
              <Button onClick={async () => { if (qid) { await markConsumed(qid); bump(); } setRes(null); setQid(null); }}>Discard</Button>
              <Button
                variant="primary"
                icon={<Play size={16} aria-hidden="true" />}
                onClick={async () => {
                  if (qid) await markConsumed(qid);
                  onStart(res.title, planToExercises(res, equipment.data));
                  setRes(null);
                  setQid(null);
                }}
              >
                Start
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

const KINDS: { value: ActivityKind; label: string }[] = [
  { value: 'pool', label: 'Pool' },
  { value: 'cardio', label: 'Cardio' },
  { value: 'bike_training', label: 'Bike ride' },
  { value: 'gym', label: 'Gym' },
  { value: 'walk', label: 'Walk' },
  { value: 'other', label: 'Other' },
];

function ManualActivity({ today }: { today: string }) {
  const { bump } = useApp();
  const toast = useToast();
  const [kind, setKind] = useState<ActivityKind>('pool');
  const [date, setDate] = useState(today);
  const [min, setMin] = useState<number | null>(null);
  const [kcal, setKcal] = useState<number | null>(null);
  const [km, setKm] = useState<number | null>(null);
  const finalKind: ActivityKind = kind === 'bike_training' ? classifyBike(km, min ?? 0) : kind;
  return (
    <div className="space-y-[10px]">
      <div className="grid grid-cols-2 gap-[10px]">
        <Select label="Activity" value={kind} options={KINDS} onChange={setKind} />
        <TextInput label="Date" type="date" value={date} onChange={(d) => d && setDate(d > today ? today : d)} />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <NumberInput label="Minutes" value={min} min={1} max={1440} inputMode="numeric" onChange={setMin} />
        <NumberInput label="kcal" value={kcal} min={0} max={10000} inputMode="numeric" onChange={setKcal} />
        <NumberInput label="km" value={km} min={0} max={500} onChange={setKm} />
      </div>
      {kind === 'bike_training' && min != null && <p className="text-xs text-muted">{'Counts as: ' + (finalKind === 'commute' ? 'commute (no training credit)' : finalKind === 'bike_long' ? 'long ride' : 'training ride')}</p>}
      <Button
        variant="primary"
        disabled={!min}
        onClick={async () => {
          const a: Activity = { id: newId('act'), source: 'manual', kind: finalKind, title: KINDS.find((k) => k.value === kind)?.label ?? 'Activity', date, start: date + 'T12:00:00', durationMin: min ?? 0, kcal: kcal ?? 0, distanceKm: km ?? undefined };
          await putOne('activities', a);
          bump();
          setMin(null);
          setKcal(null);
          setKm(null);
          toast.show('Activity saved', { label: 'Undo', onClick: async () => { await deleteOne('activities', a.id); bump(); } });
        }}
      >
        Log activity
      </Button>
    </div>
  );
}

function History() {
  const { bump } = useApp();
  const toast = useToast();
  const workouts = useStore<Workout>('workouts');
  const [del, setDel] = useState<Workout | null>(null);
  const [limit, setLimit] = useState(10);
  const list = [...workouts.data].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return (
    <Card title="History">
      {list.length === 0 ? (
        <EmptyState text="No sessions yet." />
      ) : (
        <ul className="divide-y divide-line">
          {list.slice(0, limit).map((w) => (
            <li key={w.id} className="flex items-center gap-2 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{w.title}</div>
                <div className="text-xs text-muted">{formatShort(w.date) + ' · ' + w.exercises.length + ' exercises' + (w.cardio.length ? ' · ' + w.cardio.length + ' cardio' : '')}</div>
              </div>
              <Select<string>
                label={'Gym day for ' + w.title}
                value={w.gymDay ?? 'none'}
                options={[{ value: 'none', label: '–' }, { value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' }]}
                onChange={async (v) => {
                  await putOne('workouts', { ...w, gymDay: v === 'none' ? null : (v as 'A' | 'B' | 'C') });
                  bump();
                }}
              />
              <IconButton label={'Delete ' + w.title} icon={<Trash2 size={16} />} onClick={() => setDel(w)} />
            </li>
          ))}
        </ul>
      )}
      {list.length > limit && <Button small variant="ghost" onClick={() => setLimit((l) => l + 20)}>Show more</Button>}
      <ConfirmDialog
        open={!!del}
        title="Delete session?"
        message={del ? del.title + ' on ' + formatShort(del.date) + '. Lift history points stay.' : ''}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          const w = del;
          setDel(null);
          if (!w) return;
          await deleteOne('workouts', w.id);
          bump();
          toast.show('Session deleted', { label: 'Undo', onClick: async () => { await putOne('workouts', w); bump(); } });
        }}
      />
    </Card>
  );
}

export function TrainTab() {
  const { profile, bump } = useApp();
  const today = useToday();
  const draft = useRecord<DraftSession>('draftSession', 'current');
  const { workouts } = usePlan(profile, today);
  const [startOpen, setStartOpen] = useState(false);
  const [date, setDate] = useState(today);
  const [gymDay, setGymDay] = useState<string>('auto');
  const [manual, setManual] = useState(false);
  const rot = profile.split === 'abc' ? nextGymDay(lastGymDay(workouts)) : null;
  const start = async (title: string, ex: ExerciseLog[] = [], d = today, g: 'A' | 'B' | 'C' | null = rot) => {
    await putOne('draftSession', newDraft(d, g, title, ex));
    bump();
  };
  if (!draft.loaded) return <Spinner label="Loading…" />;
  if (draft.value) return <WorkoutLogger draft={draft.value} />;
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">Train</h1>
      <WeekView today={today} />
      {rot && <Banner>{'Gym rotation: next is Day ' + rot}</Banner>}
      <CoachCard today={today} onStart={(t, ex) => void start(t, ex)} />
      <Card title="Log a session">
        <div className="grid grid-cols-2 gap-[10px]">
          <Button variant="primary" icon={<Play size={16} aria-hidden="true" />} onClick={() => { setDate(today); setStartOpen(true); }}>
            Start workout
          </Button>
          <Button onClick={() => setManual(true)}>Log activity</Button>
        </div>
      </Card>
      <History />
      <Sheet open={startOpen} onClose={() => setStartOpen(false)} title="Start workout">
        <TextInput label="Date (backdate if needed)" type="date" value={date} onChange={(d) => d && setDate(d > today ? today : d)} />
        <Select<string>
          label="Gym day"
          value={gymDay}
          options={[{ value: 'auto', label: rot ? 'Auto (Day ' + rot + ')' : 'Untagged' }, { value: 'A', label: 'Day A' }, { value: 'B', label: 'Day B' }, { value: 'C', label: 'Day C' }]}
          onChange={setGymDay}
        />
        <Button
          variant="primary"
          onClick={async () => {
            const g = gymDay === 'auto' ? rot : (gymDay as 'A' | 'B' | 'C');
            setStartOpen(false);
            await start(g ? 'Gym ' + g : 'Workout', [], date, g);
          }}
        >
          Start
        </Button>
      </Sheet>
      <Sheet open={manual} onClose={() => setManual(false)} title="Log activity">
        <ManualActivity today={today} />
      </Sheet>
      <p className="text-center text-xs text-muted">{fmt(workouts.length) + ' sessions logged'}</p>
    </div>
  );
}

export default TrainTab;
