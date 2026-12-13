import { useMemo, useState } from 'react';
import { Activity as ActIcon, Dumbbell, Scale, Upload } from 'lucide-react';
import type { Activity, LiftRecord, Meal, Measurement, WeightEntry } from '../types';
import { Button, Card, EmptyState, NumberInput, ProgressBar, Sheet, Tile, Tiles, fmt, useToast } from '../components/ui';
import { TodayBanners } from '../components/Banners';
import { SupplementsChecklist } from '../components/SupplementsChecklist';
import { FitbitImporter, ScaleImporter } from '../components/Importers';
import { SESSION_LABEL } from '../components/ProfileForms';
import { useApp } from '../state/AppContext';
import { useNav } from '../state/nav';
import { useStore, useToday } from '../hooks/useData';
import { lastGymDay, usePlan } from '../hooks/usePlan';
import { summarizeDay, type DaySummary } from '../lib/summary';
import { planStatus, trendWeight } from '../lib/calories';
import { qualifyingProteinMeals } from '../lib/protein';
import { keyLiftDrop, nextGymDay } from '../lib/training';
import { lossRateFlag, weeklyLossPct } from '../lib/bodyfat';
import { addDays, formatShort, mondayOf } from '../lib/dates';
import { getOne, putOne } from '../db/db';

function WeightCard({ s, weights, today }: { s: DaySummary; weights: WeightEntry[]; today: string }) {
  const { profile, bump } = useApp();
  const toast = useToast();
  const [kg, setKg] = useState<number | null>(null);
  const [scaleOpen, setScaleOpen] = useState(false);
  const b = s.budget;
  const start = b.phase === 'milestone2' ? { kg: profile.targetWeightKg, date: profile.targetDate } : { kg: profile.startWeightKg, date: profile.startDate };
  const status = b.phase === 'maintain' || !b.daysLeft ? null : planStatus(s.trendKg, start.kg, start.date, b.targetKg, b.phase === 'milestone2' ? profile.milestone2Date ?? '' : profile.targetDate, today);
  const todays = weights.find((w) => w.date === today);
  const save = async () => {
    if (kg == null || kg < 30 || kg > 300) return;
    const prev = await getOne<WeightEntry>('weights', today);
    await putOne<WeightEntry>('weights', { ...prev, date: today, kg: Math.round(kg * 10) / 10, source: 'manual' });
    setKg(null);
    bump();
    toast.show('Weight saved');
  };
  return (
    <Card title="Weight" action={status && <span className={status === 'behind' ? 'text-sm font-semibold text-warn' : 'text-sm font-semibold text-accent'}>{status === 'on plan' ? 'On plan' : status === 'behind' ? 'Behind' : 'Ahead'}</span>}>
      <Tiles>
        <Tile label="Trend" value={fmt(s.trendKg, 1)} sub={s.hasWeights ? '7-day avg kg' : 'from profile'} />
        <Tile label="To go" value={fmt(b.kgToGo, 1)} sub={'kg to ' + fmt(b.targetKg, 1)} />
        <Tile label="Needed" value={b.kgPerWeekNeeded == null ? '–' : fmt(b.kgPerWeekNeeded, 2)} sub="kg/week" tone={b.goalMaySlip ? 'warn' : 'default'} />
      </Tiles>
      <div className="mt-[10px] grid grid-cols-[1fr_auto_auto] items-end gap-2">
        <NumberInput label={todays ? 'Today: ' + fmt(todays.kg, 1) + ' kg. Update' : "Today's weight"} suffix="kg" value={kg} min={30} max={300} onChange={setKg} />
        <Button variant="primary" disabled={kg == null} onClick={() => void save()}>
          Save
        </Button>
        <Button aria-label="Scale screenshot" icon={<Scale size={18} aria-hidden="true" />} onClick={() => setScaleOpen(true)} />
      </div>
      <Sheet open={scaleOpen} onClose={() => setScaleOpen(false)} title="Scale screenshot">
        <ScaleImporter bare max={4} />
      </Sheet>
    </Card>
  );
}

function CaloriesCard({ s }: { s: DaySummary }) {
  const { profile } = useApp();
  const { go } = useNav();
  const left = s.dailyBudget - s.totals.kcal;
  if (!profile.foodTracking) return null;
  const m = s.macros;
  const row = (label: string, v: number, max: number, unit = 'g') => (
    <div>
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="tabular-nums text-muted">{fmt(v) + ' / ' + fmt(max) + ' ' + unit}</span>
      </div>
      <ProgressBar size="sm" label={label} value={v} max={max} tone={label === 'Protein' || label === 'Fibre' ? 'accent' : undefined} />
    </div>
  );
  return (
    <Card title="Calories" action={<Button small variant="ghost" onClick={() => go('food')}>Log food</Button>}>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-2xl font-semibold tabular-nums">{fmt(s.totals.kcal)}</span>
        <span className="text-sm text-muted">{'of ' + fmt(s.dailyBudget) + ' kcal · ' + (left >= 0 ? fmt(left) + ' left' : fmt(-left) + ' over')}</span>
      </div>
      <ProgressBar label="Calories" value={s.totals.kcal} max={s.dailyBudget} />
      <p className="mt-1 text-xs text-muted">
        {'Base ' + fmt(s.budget.base)}
        {s.credit > 0 && <span className="font-medium text-accent">{' · Training +' + fmt(s.credit) + ' kcal'}</span>}
        {s.usingCalibrated && ' · calibrated'}
      </p>
      {s.budget.goalMaySlip && <p className="text-xs text-warn">Deficit capped: goal date may slip.</p>}
      <div className="mt-[10px] space-y-2">
        {row('Protein', s.totals.proteinG, m.proteinG)}
        {row('Fat', s.totals.fatG, m.fatG)}
        {row('Carbs', s.totals.carbsG, m.carbsG)}
        {row('Fibre', s.totals.fibreG, m.fibreG)}
      </div>
    </Card>
  );
}

function MuscleCard({ s, meals, weights, today }: { s: DaySummary; meals: Meal[]; weights: WeightEntry[]; today: string }) {
  const lifts = useStore<LiftRecord>('lifts');
  const meas = useStore<Measurement>('measurements');
  const q = qualifyingProteinMeals(meals.filter((m) => m.date === today), s.trendKg);
  const drops = lifts.data
    .map((l) => ({ name: l.exerciseFamily.replace(/_free$/, ' (free bar)').replace(/_/g, ' '), r: keyLiftDrop(l.history, today) }))
    .filter((x) => x.r?.flagged);
  const weekAgo = trendWeight(weights, addDays(today, -7));
  const lossPct = s.hasWeights && weekAgo ? Math.round(weeklyLossPct(s.trendKg, weekAgo) * 100) / 100 : null;
  const flag = lossPct == null ? null : lossRateFlag(lossPct);
  const ws = [...meas.data].sort((a, b) => a.date.localeCompare(b.date));
  const waistNow = ws.at(-1);
  const waistPrev = ws.length > 1 ? ws.at(-2) : undefined;
  return (
    <Card title="Muscle retention">
      <ul className="space-y-2 text-sm">
        <li className="flex justify-between gap-2">
          <span>{'Protein meals (≥' + Math.round(0.4 * s.trendKg) + ' g, ~2.5 g leucine)'}</span>
          <span className={q.count >= q.target ? 'font-semibold text-accent' : 'font-semibold'}>{q.count + '/' + q.target}</span>
        </li>
        <li className="flex justify-between gap-2">
          <span>Key lifts</span>
          <span className={drops.length ? 'font-semibold text-warn' : 'text-muted'}>{drops.length ? drops.map((d) => d.name + ' ' + d.r?.dropPct + '%').join(', ') : 'No drop ≥5%'}</span>
        </li>
        <li className="flex justify-between gap-2">
          <span>Rate of loss</span>
          <span className={flag && flag !== 'ok' ? 'font-semibold text-warn' : 'text-muted'}>
            {lossPct == null ? 'Need more weigh-ins' : fmt(lossPct, 2) + '%/wk' + (flag === 'too_fast' ? ' · too fast (>1%)' : flag === 'too_slow' ? ' · slow (<0.2%)' : '')}
          </span>
        </li>
        <li className="flex justify-between gap-2">
          <span>Waist</span>
          <span className="text-muted">
            {waistNow ? fmt(waistNow.waistCm, 1) + ' cm' + (waistPrev ? ' (' + (waistNow.waistCm - waistPrev.waistCm >= 0 ? '+' : '') + fmt(waistNow.waistCm - waistPrev.waistCm, 1) + ')' : '') : 'Not measured'}
          </span>
        </li>
      </ul>
    </Card>
  );
}

function SessionCard({ today }: { today: string }) {
  const { profile } = useApp();
  const { go } = useNav();
  const { plan, workouts, activities } = usePlan(profile, today);
  const d = plan.days.find((x) => x.date === today);
  const s = d?.session;
  const isGym = s && (s.type === 'gym' || s.type.startsWith('gym'));
  const rot = profile.split === 'abc' ? nextGymDay(lastGymDay(workouts)) : null;
  const monday = mondayOf(today);
  const weekActs = activities.filter((a) => a.date >= monday && a.date <= today);
  const weekWos = workouts.filter((w) => w.date >= monday && w.date <= today);
  const gymCount = new Set([...weekWos.filter((w) => w.exercises.length).map((w) => w.date), ...weekActs.filter((a) => a.kind === 'gym').map((a) => a.date)]).size;
  return (
    <>
      <Card title="Today's session" action={<Button small variant="ghost" onClick={() => go('train')}>Train</Button>}>
        {s ? (
          <div className="flex items-center gap-3">
            <Dumbbell aria-hidden="true" className="text-gym" />
            <div>
              <div className="font-semibold">{SESSION_LABEL[s.type] + (isGym && rot ? ' · next in rotation: ' + rot : '')}</div>
              <div className="text-sm text-muted">{d?.completed ? 'Done' : d?.movedFrom != null ? 'Moved from ' + formatShort(plan.days[d.movedFrom]?.date ?? today) : s.alt ? 'Or ' + SESSION_LABEL[s.alt] : 'Planned'}</div>
            </div>
          </div>
        ) : (
          <EmptyState text="Rest day. Nothing planned." />
        )}
      </Card>
      <Card title="This week">
        <Tiles>
          <Tile label="Gym" value={gymCount} />
          <Tile label="Pool" value={weekActs.filter((a) => a.kind === 'pool').length} />
          <Tile label="Rides" value={weekActs.filter((a) => a.kind === 'bike_long' || a.kind === 'bike_training').length} sub="commutes excluded" />
        </Tiles>
      </Card>
    </>
  );
}

function RecentActivities({ activities }: { activities: Activity[] }) {
  const [open, setOpen] = useState(false);
  const recent = [...activities].sort((a, b) => b.start.localeCompare(a.start)).slice(0, 5);
  return (
    <Card title="Recent activities" action={<Button small variant="ghost" icon={<Upload size={16} aria-hidden="true" />} onClick={() => setOpen(true)}>Fitbit</Button>}>
      {recent.length === 0 ? (
        <EmptyState text="No tracker activities yet. Import Fitbit screenshots." />
      ) : (
        <ul className="divide-y divide-line">
          {recent.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2">
              <ActIcon size={18} aria-hidden="true" className="text-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate">{a.title}</div>
                <div className="text-xs text-muted">{formatShort(a.date) + ' · ' + a.durationMin + ' min' + (a.kind === 'commute' ? ' · commute' : '')}</div>
              </div>
              <span className="tabular-nums text-sm">{fmt(a.kcal) + ' kcal'}</span>
            </li>
          ))}
        </ul>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title="Fitbit import">
        <FitbitImporter bare />
      </Sheet>
    </Card>
  );
}

export function TodayTab() {
  const { profile } = useApp();
  const today = useToday();
  const weights = useStore<WeightEntry>('weights');
  const meals = useStore<Meal>('meals');
  const acts = useStore<Activity>('activities');
  const s = useMemo(() => summarizeDay(profile, weights.data, meals.data, acts.data, today), [profile, weights.data, meals.data, acts.data, today]);
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">{(profile.name ? 'Hi ' + profile.name : 'Today') + ' · ' + formatShort(today)}</h1>
      <TodayBanners today={today} />
      <WeightCard s={s} weights={weights.data} today={today} />
      <CaloriesCard s={s} />
      <MuscleCard s={s} meals={meals.data} weights={weights.data} today={today} />
      <SessionCard today={today} />
      <SupplementsChecklist today={today} />
      <RecentActivities activities={acts.data} />
    </div>
  );
}

export default TodayTab;
