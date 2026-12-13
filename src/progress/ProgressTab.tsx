import { useEffect, useMemo, useState } from 'react';
import { Bot } from 'lucide-react';
import type { Activity, LiftRecord, Meal, Measurement, Supplement, SupplementLogEntry, WeightEntry, Workout } from '../types';
import type { WeeklyReviewResult } from '../lib/guards';
import { isWeeklyReviewResult } from '../lib/guards';
import { Button, Card, EmptyState, ErrorText, NumberInput, Segmented, Select, Sheet, Spinner, Tile, Tiles, cx, fmt, useToast } from '../components/ui';
import { QueuedItems, ScaleImporter, errorMessage } from '../components/Importers';
import { coreSupplements } from '../components/SupplementsChecklist';
import { LineChartBox, Enlarge } from './Charts';
import { useApp } from '../state/AppContext';
import { useStore, useToday } from '../hooks/useData';
import { dailyIntakes, lastNDays, summarizeDay } from '../lib/summary';
import { TRAINING_KINDS, linearSlope, trendWeight } from '../lib/calories';
import { BF_TARGETS, leanMassKg, projectDate, targetWeights, waistToHeight, waistToHeightHealthy } from '../lib/bodyfat';
import { addDays, daysBetween, formatShort, mondayOf } from '../lib/dates';
import { weeklyReview } from '../lib/gemini';
import { enqueueAI, isNetworkError, markConsumed } from '../lib/aiQueue';
import { getMeta, putOne, setMeta } from '../db/db';

type Range = '2W' | '1M' | '3M' | '6M' | 'Goal' | 'All';
const RANGE_DAYS: Record<Range, number | null> = { '2W': 14, '1M': 30, '3M': 91, '6M': 182, Goal: null, All: null };

/** kg/week from the trend over the last 28 days (positive = losing). */
function lossRateKgWk(weights: WeightEntry[], today: string): number | null {
  const pts = weights.filter((w) => w.date > addDays(today, -28) && w.date <= today).map((w) => ({ x: daysBetween(today, w.date), y: w.kg }));
  if (pts.length < 4) return null;
  return -linearSlope(pts) * 7;
}

function WeightCard({ weights, today }: { weights: WeightEntry[]; today: string }) {
  const { profile } = useApp();
  const [range, setRange] = useState<Range>('1M');
  useEffect(() => {
    void getMeta<Range>('progressRange').then((r) => r && r in RANGE_DAYS && setRange(r));
  }, []);
  const pick = (r: Range) => {
    setRange(r);
    void setMeta('progressRange', r);
  };
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const first = sorted[0]?.date ?? today;
  const days = RANGE_DAYS[range];
  const from = range === 'Goal' && profile.startDate ? (profile.startDate < first ? profile.startDate : first) : days ? addDays(today, -days + 1) : first;
  type Pt = { date: string; kg?: number; trend?: number; plan?: number };
  const pts = new Map<string, Pt>();
  for (const w of sorted) if (w.date >= from) pts.set(w.date, { date: w.date, kg: w.kg, trend: trendWeight(sorted, w.date) ?? undefined });
  const goalLine = range === 'Goal' && profile.startDate && profile.targetDate > profile.startDate;
  if (goalLine) {
    pts.set(profile.startDate, { ...(pts.get(profile.startDate) ?? { date: profile.startDate }), plan: profile.startWeightKg });
    pts.set(profile.targetDate, { ...(pts.get(profile.targetDate) ?? { date: profile.targetDate }), plan: profile.targetWeightKg });
  }
  const merged = [...pts.values()].sort((a, b) => a.date.localeCompare(b.date));
  const data = merged.filter((p) => p.kg != null);
  const series = [
    { key: 'kg', name: 'Weigh-in', color: 'var(--muted)', dot: true },
    { key: 'trend', name: 'Trend', color: 'var(--accent)' },
    ...(goalLine ? [{ key: 'plan', name: 'Plan', color: 'var(--warn)', dashed: true }] : []),
  ];
  const refs = profile.targetWeightKg > 0 ? [{ y: profile.targetWeightKg, label: 'Goal ' + profile.targetWeightKg }] : [];
  return (
    <Card title="Weight" action={<Enlarge title="Weight">{(w) => <LineChartBox data={merged} series={series} refs={refs} height={Math.min(420, 200 + w / 8)} unit=" kg" />}</Enlarge>}>
      <Segmented<Range> label="Range" value={range} options={(['2W', '1M', '3M', '6M', 'Goal', 'All'] as Range[]).map((r) => ({ value: r, label: r === 'Goal' ? 'To goal' : r }))} onChange={pick} />
      {data.length < 2 ? <EmptyState text="Log a few weigh-ins to see the chart." /> : <LineChartBox data={merged} series={series} refs={refs} unit=" kg" />}
    </Card>
  );
}

function SixPackCard({ weights, today }: { weights: WeightEntry[]; today: string }) {
  const lean = leanMassKg(weights);
  const trend = trendWeight(weights, today);
  const rate = lossRateKgWk(weights, today);
  if (lean == null || trend == null)
    return (
      <Card title="Road to a six pack">
        <EmptyState text="Needs smart scale readings with body fat %. Import screenshots below." />
      </Card>
    );
  const targets = targetWeights(lean);
  const data = [...weights].sort((a, b) => a.date.localeCompare(b.date)).slice(-60).map((w) => ({ date: w.date, trend: trendWeight(weights, w.date) }));
  return (
    <Card title="Road to a six pack">
      <p className="mb-2 text-sm text-muted">{'Lean mass ' + fmt(lean, 1) + ' kg (avg of last 3 scale readings)'}</p>
      <Tiles>
        {targets.map((t) => {
          const date = rate && rate > 0 ? projectDate(trend, t.kg, rate, today) : null;
          return <Tile key={t.bfPct} label={t.bfPct + '% body fat'} value={fmt(t.kg, 1) + ' kg'} sub={trend <= t.kg ? 'reached' : date ? formatShort(date) : 'no trend yet'} />;
        })}
      </Tiles>
      <LineChartBox data={data} series={[{ key: 'trend', name: 'Trend', color: 'var(--accent)' }]} refs={targets.map((t) => ({ y: t.kg, label: t.bfPct + '%' }))} yDomain={[Math.floor(Math.min(...targets.map((t) => t.kg)) - 1), 'auto']} unit=" kg" />
      <p className="text-xs text-muted">{'Targets: ' + BF_TARGETS.join('/') + '% = lean ÷ (1 − bf). Projection uses your 28-day trend' + (rate ? ' (' + fmt(rate, 2) + ' kg/wk).' : '.')}</p>
    </Card>
  );
}

function WaistCard({ today }: { today: string }) {
  const { profile, bump } = useApp();
  const toast = useToast();
  const meas = useStore<Measurement>('measurements');
  const [waist, setWaist] = useState<number | null>(null);
  const [hip, setHip] = useState<number | null>(null);
  const [chest, setChest] = useState<number | null>(null);
  const list = [...meas.data].sort((a, b) => a.date.localeCompare(b.date));
  const last = list.at(-1);
  const ratio = last && profile.heightCm ? waistToHeight(last.waistCm, profile.heightCm) : null;
  return (
    <Card title="Waist and health markers">
      {ratio != null && (
        <p className={cx('mb-2 text-sm', waistToHeightHealthy(ratio) ? 'text-accent' : 'text-warn')}>{'Waist-to-height ' + ratio.toFixed(2) + (waistToHeightHealthy(ratio) ? ' (healthy, under 0.5)' : ' (aim for under 0.5)')}</p>
      )}
      {list.length >= 2 && <LineChartBox height={150} data={list.map((m) => ({ date: m.date, waist: m.waistCm }))} series={[{ key: 'waist', name: 'Waist', color: 'var(--accent)', dot: true }]} unit=" cm" />}
      <div className="grid grid-cols-3 gap-2">
        <NumberInput label="Waist" suffix="cm" value={waist} min={40} max={250} onChange={setWaist} />
        <NumberInput label="Hip" suffix="cm" value={hip} min={40} max={250} onChange={setHip} />
        <NumberInput label="Chest" suffix="cm" value={chest} min={40} max={250} onChange={setChest} />
      </div>
      <Button
        className="mt-2 w-full"
        variant="primary"
        disabled={waist == null}
        onClick={async () => {
          if (waist == null) return;
          await putOne<Measurement>('measurements', { date: today, waistCm: waist, hipCm: hip ?? undefined, chestCm: chest ?? undefined });
          bump();
          setWaist(null);
          setHip(null);
          setChest(null);
          toast.show('Measurement saved');
        }}
      >
        Save measurement
      </Button>
    </Card>
  );
}

function BodyCompCard({ weights }: { weights: WeightEntry[] }) {
  const [open, setOpen] = useState<WeightEntry | null>(null);
  const scale = weights.filter((w) => w.bodyFatPct != null).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  return (
    <Card title="Body composition">
      <ScaleImporter bare />
      {scale.length > 0 && (
        <div className="mt-[10px] grid grid-cols-2 gap-2">
          {scale.map((w) => (
            <button key={w.date} type="button" onClick={() => setOpen(w)} className="rounded-tile bg-accent-soft p-[10px] text-left">
              <div className="text-xs text-muted">{formatShort(w.date)}</div>
              <div className="font-semibold tabular-nums">{fmt(w.kg, 1) + ' kg · ' + fmt(w.bodyFatPct, 1) + '%'}</div>
            </button>
          ))}
        </div>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open ? 'Scale reading ' + formatShort(open.date) : ''}>
        {open && (
          <dl className="grid grid-cols-2 gap-2 text-sm">
            {(
              [
                ['Weight', fmt(open.kg, 1) + ' kg'],
                ['Body fat', open.bodyFatPct != null ? fmt(open.bodyFatPct, 1) + '%' : '–'],
                ['Muscle', open.muscleKg != null ? fmt(open.muscleKg, 1) + ' kg' : '–'],
                ['Water', open.waterPct != null ? fmt(open.waterPct, 1) + '%' : '–'],
                ['Visceral fat', open.visceralFat != null ? fmt(open.visceralFat, 0) : '–'],
                ['Bone', open.boneKg != null ? fmt(open.boneKg, 1) + ' kg' : '–'],
                ['Lean mass', open.bodyFatPct != null ? fmt(open.kg * (1 - open.bodyFatPct / 100), 1) + ' kg' : '–'],
              ] as [string, string][]
            ).map(([k, v]) => (
              <div key={k} className="rounded-tile border border-line p-2">
                <dt className="text-xs text-muted">{k}</dt>
                <dd className="font-semibold">{v}</dd>
              </div>
            ))}
          </dl>
        )}
      </Sheet>
    </Card>
  );
}

function CalibratedCard({ weights, meals, acts, today }: { weights: WeightEntry[]; meals: Meal[]; acts: Activity[]; today: string }) {
  const { profile, updateProfile } = useApp();
  const s = summarizeDay({ ...profile, useCalibratedMaintenance: false }, weights, meals, acts, today);
  const c = s.calibrated;
  const intakes = new Map(dailyIntakes(meals).map((d) => [d.date, d.kcal]));
  const data = lastNDays(addDays(today, -1), 21).map((d) => ({ date: d, intake: (intakes.get(d) ?? 0) >= 800 ? intakes.get(d) : undefined, formula: s.budget.tdee, calibrated: c?.tdee }));
  return (
    <Card title="Maintenance">
      <Tiles>
        <Tile label="Formula TDEE" value={fmt(s.budget.tdee)} sub="BMR × activity" />
        <Tile label="Calibrated" value={c ? fmt(c.tdee) : '–'} sub={c ? c.days + ' days logged' : 'needs 14 days'} />
        <Tile label="Avg intake" value={c ? fmt(c.avgIntake) : '–'} sub={c ? (c.slopeKgPerDay * 7 >= 0 ? '+' : '') + fmt(c.slopeKgPerDay * 7, 2) + ' kg/wk' : ''} />
      </Tiles>
      {data.every((d) => d.intake == null) ? (
        <EmptyState text="Log food for a few days to compare intake with maintenance." />
      ) : (
      <LineChartBox
        height={160}
        data={data}
        yDomain={['auto', 'auto']}
        series={[
          { key: 'intake', name: 'Intake', color: 'var(--muted)', dot: true },
          { key: 'formula', name: 'Formula', color: 'var(--warn)', dashed: true },
          ...(c ? [{ key: 'calibrated', name: 'Calibrated', color: 'var(--accent)' }] : []),
        ]}
        unit=" kcal"
      />
      )}
      <p className="text-xs text-muted">Calibrated = average logged intake + weight-loss rate × 7700 kcal/kg, over the 21 days to yesterday (days under 800 kcal ignored). Losing weight means maintenance is above intake.</p>
      {c && (
        <Button small variant="ghost" onClick={() => void updateProfile({ useCalibratedMaintenance: !profile.useCalibratedMaintenance })}>
          {profile.useCalibratedMaintenance ? 'Stop using calibrated maintenance' : 'Use calibrated maintenance'}
        </Button>
      )}
    </Card>
  );
}

function StrengthCard() {
  const lifts = useStore<LiftRecord>('lifts');
  const list = lifts.data.filter((l) => l.history.length > 0).sort((a, b) => a.exerciseFamily.localeCompare(b.exerciseFamily));
  const [sel, setSel] = useState('');
  const cur = list.find((l) => l.exerciseFamily === sel) ?? list[0];
  const label = (k: string) => k.replace(/_free$/, ' (free bar)').replace(/_/g, ' ');
  return (
    <Card title="Strength (est. 1RM)">
      {!cur ? (
        <EmptyState text="Save exercises in a workout to see strength trends." />
      ) : (
        <>
          <Select label="Exercise" value={cur.exerciseFamily} options={list.map((l) => ({ value: l.exerciseFamily, label: label(l.exerciseFamily) }))} onChange={setSel} />
          <LineChartBox height={170} data={cur.history.map((h) => ({ date: h.date, est: h.est1RM }))} series={[{ key: 'est', name: 'Est. 1RM', color: 'var(--accent)', dot: true }]} unit=" kg" />
          <p className="text-xs text-muted">Epley formula, working sets of 12 reps or fewer.</p>
        </>
      )}
    </Card>
  );
}

function WeeklyTables({ meals, acts, today }: { meals: Meal[]; acts: Activity[]; today: string }) {
  const intakes = dailyIntakes(meals);
  const mon = mondayOf(today);
  const weeks = [0, 1, 2, 3].map((i) => addDays(mon, -7 * i));
  return (
    <>
      <Card title="Average intake">
        <ul className="divide-y divide-line text-sm">
          {weeks.map((w) => {
            const end = w === mon ? today : addDays(w, 6);
            const days = intakes.filter((d) => d.date >= w && d.date <= end && d.kcal >= 800);
            const avg = days.length ? days.reduce((s, d) => s + d.kcal, 0) / days.length : null;
            return (
              <li key={w} className="flex justify-between py-1.5">
                <span>{'Week of ' + formatShort(w)}</span>
                <span className="tabular-nums">{avg == null ? '–' : fmt(avg) + ' kcal · ' + days.length + ' days'}</span>
              </li>
            );
          })}
        </ul>
      </Card>
      <Card title="Weekly tracker totals">
        <ul className="divide-y divide-line text-sm">
          {weeks.map((w) => {
            const end = addDays(w, 6);
            const a = acts.filter((x) => x.date >= w && x.date <= end);
            const train = a.filter((x) => TRAINING_KINDS.includes(x.kind));
            return (
              <li key={w} className="flex justify-between py-1.5">
                <span>{'Week of ' + formatShort(w)}</span>
                <span className="tabular-nums">{train.length + ' sessions · ' + fmt(train.reduce((s, x) => s + x.durationMin, 0)) + ' min · ' + fmt(train.reduce((s, x) => s + x.kcal, 0)) + ' kcal'}</span>
              </li>
            );
          })}
        </ul>
        <p className="mt-1 text-xs text-muted">Training only: gym, pool, cardio and training/long rides.</p>
      </Card>
    </>
  );
}

function SupplementGrid({ today }: { today: string }) {
  const supps = useStore<Supplement>('supplements');
  const log = useStore<SupplementLogEntry>('supplementLog');
  const days = lastNDays(today, 14);
  const by = new Map(log.data.map((l) => [l.date, new Set(l.taken)]));
  const list = supps.data.filter((s) => s.active).sort((a, b) => a.order - b.order);
  const core = new Set(coreSupplements(supps.data).map((s) => s.id));
  return (
    <Card title="Supplements, last 14 days">
      {list.length === 0 ? (
        <EmptyState text="No active supplements." />
      ) : (
        <div className="space-y-1">
          {list.map((s) => (
            <div key={s.id} className="flex items-center gap-2">
              <span className={cx('w-24 shrink-0 truncate text-xs', !core.has(s.id) && 'text-muted')}>{s.name}</span>
              <div className="grid flex-1 grid-cols-[repeat(14,minmax(0,1fr))] gap-[3px]" role="img" aria-label={s.name + ': taken ' + days.filter((d) => by.get(d)?.has(s.id)).length + ' of 14 days'}>
                {days.map((d) => (
                  <span key={d} className={cx('aspect-square rounded-full', by.get(d)?.has(s.id) ? 'bg-accent' : 'bg-line')} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

function ReviewCard({ weights, meals, acts, today }: { weights: WeightEntry[]; meals: Meal[]; acts: Activity[]; today: string }) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const workouts = useStore<Workout>('workouts');
  const [res, setRes] = useState<WeeklyReviewResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const ctx = () => {
    const from = addDays(today, -6);
    const s = summarizeDay(profile, weights, meals, acts, today);
    return {
      week: from + ' to ' + today,
      goal: { targetKg: s.budget.targetKg, targetDate: profile.targetDate, kgToGo: s.budget.kgToGo },
      trendNow: s.trendKg,
      trendWeekAgo: trendWeight(weights, from),
      budget: s.budget.base,
      proteinTarget: s.macros.proteinG,
      dailyIntake: dailyIntakes(meals).filter((d) => d.date >= from),
      workouts: workouts.data.filter((w) => w.date >= from).map((w) => ({ date: w.date, title: w.title, exercises: w.exercises.length })),
      activities: acts.filter((a) => a.date >= from).map((a) => ({ date: a.date, kind: a.kind, min: a.durationMin, kcal: a.kcal })),
    };
  };
  const run = async () => {
    setErr('');
    const c = ctx();
    if (!online) {
      await enqueueAI('weeklyReview', [], c);
      bump();
      return toast.show('Saved. Waiting for signal');
    }
    if (!profile.apiKey) return setErr('Add your Gemini API key in Me first.');
    setBusy(true);
    try {
      setRes(await weeklyReview(profile, c));
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueAI('weeklyReview', [], c);
        bump();
        toast.show('Saved. Waiting for signal');
      } else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Weekly review">
      {!res && (
        <Button variant="primary" icon={<Bot size={18} aria-hidden="true" />} disabled={busy} onClick={() => void run()}>
          Review my week
        </Button>
      )}
      {busy && <Spinner label="Reviewing…" />}
      <ErrorText>{err}</ErrorText>
      {!res && <QueuedItems<WeeklyReviewResult> kind="weeklyReview" fromResult={(r) => (isWeeklyReviewResult(r) ? [r] : null)} onReview={async (r, id) => { setRes(r[0] ?? null); await markConsumed(id); bump(); }} />}
      {res && (
        <div className="space-y-2 text-sm">
          <p>{res.summary}</p>
          {(
            [
              ['Wins', res.wins],
              ['Watch', res.issues],
              ['Next week', res.actions],
            ] as [string, string[]][]
          ).map(([h, xs]) =>
            xs.length ? (
              <div key={h}>
                <h3 className="font-semibold">{h}</h3>
                <ul className="list-disc pl-5">
                  {xs.map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
            ) : null
          )}
          <Button small onClick={() => setRes(null)}>
            Close
          </Button>
        </div>
      )}
    </Card>
  );
}

export function ProgressTab() {
  const today = useToday();
  const weights = useStore<WeightEntry>('weights');
  const meals = useStore<Meal>('meals');
  const acts = useStore<Activity>('activities');
  const w = useMemo(() => weights.data.filter((x) => x.kg > 0), [weights.data]);
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">Progress</h1>
      <WeightCard weights={w} today={today} />
      <SixPackCard weights={w} today={today} />
      <WaistCard today={today} />
      <BodyCompCard weights={w} />
      <CalibratedCard weights={w} meals={meals.data} acts={acts.data} today={today} />
      <StrengthCard />
      <WeeklyTables meals={meals.data} acts={acts.data} today={today} />
      <SupplementGrid today={today} />
      <ReviewCard weights={w} meals={meals.data} acts={acts.data} today={today} />
    </div>
  );
}

export default ProgressTab;
