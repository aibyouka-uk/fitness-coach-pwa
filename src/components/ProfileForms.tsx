import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import type { GoalType, JobType, PlannedSession, Profile, SessionType, Supplement, WeekTemplate } from '../types';
import { SESSION_TYPES } from '../types';
import { Button, Chip, ErrorText, IconButton, NumberInput, Segmented, Select, TextArea, TextInput, Toggle, fmt, useToast } from './ui';
import { useApp } from '../state/AppContext';
import { useStore } from '../hooks/useData';
import { ACTIVITY_MULTIPLIERS, FAT_PCT_RANGE, computeBaseBudget, macroTargets } from '../lib/calories';
import { DAY_NAMES, todayISO } from '../lib/dates';
import { testApiKey } from '../lib/gemini';
import { deleteOne, newId, putMany, putOne } from '../db/db';

export const SESSION_LABEL: Record<SessionType, string> = {
  gymA: 'Gym A',
  gymB: 'Gym B',
  gymC: 'Gym C',
  gym: 'Gym (full body)',
  pool: 'Pool',
  bike_long: 'Long ride',
  bike_training: 'Training ride',
  cardio: 'Cardio',
  rest: 'Rest',
};

const JOB_OPTIONS: { value: JobType; label: string }[] = [
  { value: 'desk', label: 'Desk job (×1.25)' },
  { value: 'light', label: 'Light activity (×1.35)' },
  { value: 'active', label: 'On my feet (×1.45)' },
  { value: 'very_active', label: 'Physical job (×1.55)' },
];

type Up = (patch: Partial<Profile>) => void;
function useUp(): [Profile, Up] {
  const { profile, updateProfile } = useApp();
  return [profile, (patch) => void updateProfile(patch)];
}

export function BasicsForm() {
  const [p, up] = useUp();
  return (
    <div className="space-y-[10px]">
      <TextInput label="Name" value={p.name} onChange={(name) => up({ name })} autoComplete="given-name" />
      <Segmented label="Sex" value={p.sex} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }]} onChange={(sex) => up({ sex, kcalFloor: sex === 'female' ? Math.min(p.kcalFloor, 1300) || 1300 : Math.max(p.kcalFloor, 1600) })} />
      <TextInput label="Date of birth" type="date" value={p.dob} onChange={(dob) => up({ dob })} />
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Height" suffix="cm" value={p.heightCm || null} min={120} max={230} onChange={(v) => v != null && up({ heightCm: v })} />
        <NumberInput label="Current weight" suffix="kg" value={p.startWeightKg || null} min={30} max={300} onChange={(v) => v != null && up({ startWeightKg: v })} />
      </div>
    </div>
  );
}

export function LifestyleForm() {
  const [p, up] = useUp();
  return (
    <div className="space-y-[10px]">
      <Select label="Job type" value={p.jobType} options={JOB_OPTIONS} onChange={(jobType) => up({ jobType, activityMultiplier: ACTIVITY_MULTIPLIERS[jobType] })} />
      <NumberInput label="Daily steps" value={p.dailySteps} min={0} max={60000} inputMode="numeric" onChange={(v) => v != null && up({ dailySteps: v })} />
      <Toggle label="Regular walks" checked={p.regularWalks} onChange={(regularWalks) => up({ regularWalks })} />
      <Toggle label="Bike commute" checked={p.bikeCommute} onChange={(bikeCommute) => up({ bikeCommute })} hint="Commutes never count as training" />
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Sleep" suffix="h" value={p.sleepHours} min={3} max={14} onChange={(v) => v != null && up({ sleepHours: v })} />
        <NumberInput label="Alcohol" suffix="u/wk" value={p.alcoholUnitsPerWeek} min={0} max={100} onChange={(v) => v != null && up({ alcoholUnitsPerWeek: v })} />
      </div>
      <NumberInput label="Meals per day" value={p.mealsPerDay} min={1} max={10} inputMode="numeric" onChange={(v) => v != null && up({ mealsPerDay: v })} />
      <TextInput label="Usual breakfast" value={p.usualBreakfast} onChange={(usualBreakfast) => up({ usualBreakfast })} />
    </div>
  );
}

export function GoalForm() {
  const [p, up] = useUp();
  const err = p.targetDate && p.startDate && p.targetDate <= p.startDate ? 'Target date must be after the start date' : p.milestone2Date && p.targetDate && p.milestone2Date <= p.targetDate ? 'Milestone 2 date must be after the first target date' : '';
  return (
    <div className="space-y-[10px]">
      <Segmented<GoalType> label="Goal" value={p.goalType} options={[{ value: 'lose', label: 'Lose fat' }, { value: 'maintain', label: 'Maintain' }, { value: 'gain', label: 'Gain' }]} onChange={(goalType) => up({ goalType })} />
      <TextInput label="Start date" type="date" value={p.startDate} onChange={(startDate) => startDate && up({ startDate })} />
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Target weight" suffix="kg" value={p.targetWeightKg || null} min={30} max={300} onChange={(v) => v != null && up({ targetWeightKg: v })} />
        <TextInput label="Target date" type="date" value={p.targetDate} onChange={(targetDate) => up({ targetDate })} />
      </div>
      <p className="text-sm font-medium">Milestone 2 (optional)</p>
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Weight" suffix="kg" value={p.milestone2TargetKg} min={30} max={300} onChange={(v) => up({ milestone2TargetKg: v })} />
        <TextInput label="Date" type="date" value={p.milestone2Date ?? ''} onChange={(d) => up({ milestone2Date: d || null })} />
      </div>
      <NumberInput label="Pace after milestone 1" suffix="kg/wk" value={p.postMilestoneRateKgPerWeek} min={0.05} max={1} onChange={(v) => v != null && up({ postMilestoneRateKgPerWeek: v })} hint="Default 0.3 kg a week" />
      <ErrorText>{err}</ErrorText>
    </div>
  );
}

export function WeekTemplateEditor() {
  const [p, up] = useUp();
  const set = (i: number, s: PlannedSession | null) => {
    const t: WeekTemplate = { ...p.weeklyTemplate, [i]: s };
    up({ weeklyTemplate: t });
  };
  const opts = [{ value: 'none', label: 'Nothing planned' }, ...SESSION_TYPES.filter((t) => t !== 'rest').map((t) => ({ value: t, label: SESSION_LABEL[t] }))];
  return (
    <div className="space-y-2">
      {DAY_NAMES.map((d, i) => {
        const s = p.weeklyTemplate[i] ?? null;
        return (
          <div key={d} className="grid grid-cols-[3rem_1fr_1fr] items-end gap-2">
            <span className="pb-3 text-sm font-medium">{d}</span>
            <Select label={d + ' session'} value={s?.type ?? 'none'} options={opts} onChange={(v) => set(i, v === 'none' ? null : { type: v as SessionType, alt: s?.alt })} />
            <Select
              label="Or (fallback)"
              value={s?.alt ?? 'none'}
              options={[{ value: 'none', label: 'No fallback' }, ...opts.slice(1)]}
              onChange={(v) => s && set(i, { ...s, alt: v === 'none' ? undefined : (v as SessionType) })}
            />
          </div>
        );
      })}
      <p className="text-xs text-muted">Long rides only on Sat/Sun. Gym days are never back to back, including Sun to Mon.</p>
    </div>
  );
}

const OTHER = ['Walking', 'Cycling', 'Swimming', 'Running', 'Football', 'Yoga', 'Climbing'];

export function TrainingForm() {
  const [p, up] = useUp();
  return (
    <div className="space-y-[10px]">
      <NumberInput label="Training days per week" value={p.trainingDaysPerWeek} min={0} max={7} inputMode="numeric" onChange={(v) => v != null && up({ trainingDaysPerWeek: v })} />
      <div>
        <p className="mb-1 text-sm font-medium">Preferred days</p>
        <div role="group" aria-label="Preferred days" className="flex flex-wrap gap-2">
          {DAY_NAMES.map((d, i) => (
            <Chip key={d} label={d} pressed={p.preferredDays.includes(i)} onClick={() => up({ preferredDays: p.preferredDays.includes(i) ? p.preferredDays.filter((x) => x !== i) : [...p.preferredDays, i].sort() })} />
          ))}
        </div>
      </div>
      <p className="text-sm font-medium">Weekly template</p>
      <WeekTemplateEditor />
      <NumberInput label="Session length" suffix="min" value={p.sessionMinutes} min={15} max={240} inputMode="numeric" onChange={(v) => v != null && up({ sessionMinutes: v })} />
      <Segmented label="Split" value={p.split} options={[{ value: 'fullbody', label: 'Full body' }, { value: 'abc', label: 'A / B / C' }]} onChange={(split) => up({ split })} />
      <Segmented label="Equipment" value={p.equipmentMode} options={[{ value: 'gym', label: 'Gym' }, { value: 'home', label: 'Home' }, { value: 'mixed', label: 'Mixed' }]} onChange={(equipmentMode) => up({ equipmentMode })} />
      <div>
        <p className="mb-1 text-sm font-medium">Other activities</p>
        <div role="group" aria-label="Other activities" className="flex flex-wrap gap-2">
          {OTHER.map((o) => (
            <Chip key={o} label={o} pressed={p.otherActivities.includes(o)} onClick={() => up({ otherActivities: p.otherActivities.includes(o) ? p.otherActivities.filter((x) => x !== o) : [...p.otherActivities, o] })} />
          ))}
        </div>
      </div>
      <TextArea label="Injuries and limits" value={p.injuries} onChange={(injuries) => up({ injuries })} placeholder="e.g. left shoulder, no overhead pressing" />
    </div>
  );
}

export function NutritionForm() {
  const [p, up] = useUp();
  const today = todayISO();
  const b = computeBaseBudget({ profile: { ...p, kcalBudgetOverride: null }, trendKg: p.startWeightKg || 80, onDate: today });
  const goalKg = p.targetWeightKg > 0 ? p.targetWeightKg : p.startWeightKg;
  const m = macroTargets(p.kcalBudgetOverride ?? b.base, goalKg, p.fatPctOfKcal);
  return (
    <div className="space-y-[10px]">
      <Toggle label="Track food" checked={p.foodTracking} onChange={(foodTracking) => up({ foodTracking })} />
      <div className="grid grid-cols-3 gap-[10px] text-sm">
        <div className="rounded-tile bg-accent-soft p-[10px]">
          <div className="text-xs text-muted">BMR</div>
          <div className="font-semibold">{fmt(b.bmr)}</div>
        </div>
        <div className="rounded-tile bg-accent-soft p-[10px]">
          <div className="text-xs text-muted">{'TDEE ×' + p.activityMultiplier}</div>
          <div className="font-semibold">{fmt(b.tdee)}</div>
        </div>
        <div className="rounded-tile bg-accent-soft p-[10px]">
          <div className="text-xs text-muted">Auto budget</div>
          <div className="font-semibold">{fmt(b.base)}</div>
        </div>
      </div>
      {b.goalMaySlip && <p className="text-sm text-warn">Deficit capped at {p.maxDeficitKcal} kcal: goal date may slip.</p>}
      <NumberInput label="Daily kcal budget (leave empty for auto)" suffix="kcal" value={p.kcalBudgetOverride} min={1000} max={6000} inputMode="numeric" placeholder={String(b.base)} onChange={(v) => up({ kcalBudgetOverride: v })} />
      <NumberInput label="Protein target" suffix="g" value={p.proteinTargetG} min={0} max={400} inputMode="numeric" onChange={(v) => v != null && up({ proteinTargetG: v })} hint={'Floor 1.8 g/kg goal weight = ' + Math.round(1.8 * goalKg) + ' g. Using ' + m.proteinG + ' g.'} />
      <NumberInput label="Fat" suffix="% kcal" value={p.fatPctOfKcal} min={FAT_PCT_RANGE.min} max={FAT_PCT_RANGE.max} inputMode="numeric" onChange={(v) => v != null && up({ fatPctOfKcal: v })} hint="Range 20–30%" />
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Milk limit" suffix="ml" value={p.milkLimitMl} min={0} max={3000} inputMode="numeric" onChange={(v) => v != null && up({ milkLimitMl: v })} />
        <NumberInput label="Caffeine limit" suffix="mg" value={p.caffeineLimitMg} min={0} max={1000} inputMode="numeric" onChange={(v) => v != null && up({ caffeineLimitMg: v })} />
      </div>
    </div>
  );
}

export function AdvancedNutritionForm() {
  const [p, up] = useUp();
  return (
    <div className="space-y-[10px]">
      <div className="grid grid-cols-2 gap-[10px]">
        <NumberInput label="Max deficit" suffix="kcal" value={p.maxDeficitKcal} min={300} max={1500} inputMode="numeric" onChange={(v) => v != null && up({ maxDeficitKcal: v })} />
        <NumberInput label="kcal floor" suffix="kcal" value={p.kcalFloor} min={1000} max={3000} inputMode="numeric" onChange={(v) => v != null && up({ kcalFloor: v })} />
      </div>
      <NumberInput label="Training credit" suffix="%" value={p.trainingKcalCreditPct} min={0} max={100} inputMode="numeric" onChange={(v) => v != null && up({ trainingKcalCreditPct: v })} />
      <Toggle label="Use calibrated maintenance" checked={p.useCalibratedMaintenance} onChange={(useCalibratedMaintenance) => up({ useCalibratedMaintenance })} hint="Needs 14 days of food logs and weigh-ins" />
    </div>
  );
}

export function ApiKeyForm() {
  const [p, up] = useUp();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div className="space-y-[10px]">
      <p className="text-sm text-muted">
        Get a free key at{' '}
        <a className="text-accent underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noopener noreferrer">
          Google AI Studio
        </a>
        . It stays on this phone and is only sent to Google.
      </p>
      <TextInput label="Gemini API key" type={show ? 'text' : 'password'} value={p.apiKey} onChange={(apiKey) => { setRes(null); up({ apiKey: apiKey.trim() }); }} autoComplete="off" />
      <div className="grid grid-cols-2 gap-[10px]">
        <Button onClick={() => setShow((s) => !s)}>{show ? 'Hide key' : 'Show key'}</Button>
        <Button
          variant="primary"
          disabled={!p.apiKey || busy}
          onClick={async () => {
            setBusy(true);
            setRes(await testApiKey(p.apiKey, p.models.vision));
            setBusy(false);
          }}
        >
          {busy ? 'Testing…' : 'Test key'}
        </Button>
      </div>
      {res && (
        <p role="status" className={res.ok ? 'text-sm text-accent' : 'text-sm text-bad'}>
          {res.message}
        </p>
      )}
    </div>
  );
}

export function SupplementsEditor() {
  const { data } = useStore<Supplement>('supplements');
  const { bump } = useApp();
  const toast = useToast();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const list = [...data].sort((a, b) => a.order - b.order);
  const save = async (s: Supplement) => {
    await putOne('supplements', s);
    bump();
  };
  const move = async (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const a = list[i];
    const b = list[j];
    await putMany('supplements', [{ ...a, order: b.order }, { ...b, order: a.order }]);
    bump();
  };
  return (
    <div className="space-y-2">
      {list.map((s, i) => (
        <div key={s.id} className="flex items-center gap-1 rounded-tile border border-line p-2">
          <div className="min-w-0 flex-1">
            <Toggle label={s.name + (s.situational ? ' (situational)' : s.optional ? ' (optional)' : '')} hint={s.dose} checked={s.active} onChange={(active) => void save({ ...s, active })} />
          </div>
          <IconButton label={'Move ' + s.name + ' up'} icon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => void move(i, -1)} />
          <IconButton label={'Move ' + s.name + ' down'} icon={<ArrowDown size={16} />} disabled={i === list.length - 1} onClick={() => void move(i, 1)} />
          <IconButton
            label={'Delete ' + s.name}
            icon={<Trash2 size={16} />}
            onClick={async () => {
              await deleteOne('supplements', s.id);
              bump();
              toast.show('Deleted ' + s.name, { label: 'Undo', onClick: () => void save(s) });
            }}
          />
        </div>
      ))}
      <div className="grid grid-cols-2 gap-[10px]">
        <TextInput label="Add supplement" value={name} onChange={setName} placeholder="e.g. Zinc" />
        <TextInput label="Dose" value={dose} onChange={setDose} placeholder="e.g. 15 mg" />
      </div>
      <Button
        icon={<Plus size={18} aria-hidden="true" />}
        disabled={!name.trim()}
        onClick={async () => {
          await save({ id: newId('sup'), name: name.trim(), dose: dose.trim(), situational: false, optional: false, active: true, order: (list.at(-1)?.order ?? 0) + 1 });
          setName('');
          setDose('');
        }}
      >
        Add supplement
      </Button>
    </div>
  );
}
