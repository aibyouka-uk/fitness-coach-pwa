import { useEffect, useState } from 'react';
import type { Measurement, WeightEntry } from '../types';
import { BasicsForm, GoalForm, LifestyleForm } from '../components/ProfileForms';
import { NumberInput } from '../components/ui';
import { getOne, putOne } from '../db/db';
import { todayISO } from '../lib/dates';
import { useApp } from '../state/AppContext';

/** Step 1: basics + optional scale stats and waist, stored as today's weigh-in / measurement. */
export function StepBasics() {
  const { profile, bump } = useApp();
  const today = todayISO();
  const [bf, setBf] = useState<number | null>(null);
  const [muscle, setMuscle] = useState<number | null>(null);
  const [waist, setWaist] = useState<number | null>(null);
  useEffect(() => {
    void getOne<WeightEntry>('weights', today).then((w) => {
      if (w) {
        setBf(w.bodyFatPct ?? null);
        setMuscle(w.muscleKg ?? null);
      }
    });
    void getOne<Measurement>('measurements', today).then((m) => m && setWaist(m.waistCm));
  }, [today]);
  const saveWeight = async (patch: Partial<WeightEntry>) => {
    if (!(profile.startWeightKg > 0)) return;
    const prev = await getOne<WeightEntry>('weights', today);
    await putOne<WeightEntry>('weights', { date: today, source: 'manual', ...prev, kg: prev?.kg ?? profile.startWeightKg, ...patch });
    bump();
  };
  // keep today's weigh-in in sync with "current weight"
  useEffect(() => {
    if (profile.startWeightKg > 0) void saveWeight({ kg: profile.startWeightKg });
  }, [profile.startWeightKg]);
  return (
    <div className="space-y-[10px]">
      <BasicsForm />
      <p className="pt-2 text-sm font-medium">Optional: scale stats and waist</p>
      <div className="grid grid-cols-3 gap-[10px]">
        <NumberInput label="Body fat" suffix="%" value={bf} min={2} max={70} onChange={(v) => { setBf(v); void saveWeight({ bodyFatPct: v ?? undefined }); }} />
        <NumberInput label="Muscle" suffix="kg" value={muscle} min={10} max={150} onChange={(v) => { setMuscle(v); void saveWeight({ muscleKg: v ?? undefined }); }} />
        <NumberInput
          label="Waist"
          suffix="cm"
          value={waist}
          min={40}
          max={250}
          onChange={async (v) => {
            setWaist(v);
            if (v != null) {
              await putOne<Measurement>('measurements', { date: today, waistCm: v });
              bump();
            }
          }}
        />
      </div>
    </div>
  );
}

export function StepLifestyle() {
  return <LifestyleForm />;
}

export function StepGoal() {
  return <GoalForm />;
}
