import type { Sex, JobType, ActivityKind, Profile, Activity } from '../types';
import { daysBetween, addDays, ageFromDob } from './dates';

export const ACTIVITY_MULTIPLIERS: Record<JobType, number> = {
  desk: 1.25,
  light: 1.35,
  active: 1.45,
  very_active: 1.55,
};

export const KCAL_PER_KG = 7700;
export const MIN_DEFICIT = 300;

/** Mifflin-St Jeor BMR. Male: 10w + 6.25h - 5a + 5; Female: ... - 161 */
export function bmrMifflin(sex: Sex, weightKg: number, heightCm: number, ageYears: number): number {
  const base = 10 * weightKg + 6.25 * heightCm - 5 * ageYears;
  return Math.round(sex === 'male' ? base + 5 : base - 161);
}

/** Mean of weigh-ins in the 7 days ending onDate (inclusive); else latest on/before onDate; else null. */
export function trendWeight(weights: { date: string; kg: number }[], onDate: string): number | null {
  const valid = weights.filter((w) => Number.isFinite(w.kg) && w.kg > 0 && w.date <= onDate);
  if (valid.length === 0) return null;
  const from = addDays(onDate, -6);
  const win = valid.filter((w) => w.date >= from);
  if (win.length > 0) {
    return Math.round((win.reduce((s, w) => s + w.kg, 0) / win.length) * 100) / 100;
  }
  const latest = valid.reduce((a, b) => (b.date > a.date ? b : a));
  return latest.kg;
}

export function roundTo10(n: number): number {
  return Math.round(n / 10) * 10;
}

export type GoalPhase = 'milestone1' | 'milestone2' | 'maintain';

/**
 * Milestone 1 until onDate passes targetDate; then milestone 2 (if set) with its own date
 * or the post-milestone pace; otherwise maintain.
 */
export function activeTarget(
  p: Pick<Profile, 'targetWeightKg' | 'targetDate' | 'milestone2TargetKg' | 'milestone2Date'>,
  onDate: string
): { phase: GoalPhase; targetKg: number; targetDate: string | null } {
  if (!p.targetDate || onDate <= p.targetDate) {
    return { phase: 'milestone1', targetKg: p.targetWeightKg, targetDate: p.targetDate || null };
  }
  if (p.milestone2TargetKg !== null && p.milestone2TargetKg !== undefined && p.milestone2TargetKg > 0) {
    const d = p.milestone2Date && p.milestone2Date >= onDate ? p.milestone2Date : null;
    return { phase: 'milestone2', targetKg: p.milestone2TargetKg, targetDate: d };
  }
  return { phase: 'maintain', targetKg: p.targetWeightKg, targetDate: null };
}

export interface BudgetInput {
  profile: Profile;
  trendKg: number;
  onDate: string;
  tdeeOverride?: number | null;
}

export interface BudgetResult {
  bmr: number;
  tdee: number;
  deficit: number;
  base: number;
  deficitCapped: boolean;
  goalMaySlip: boolean;
  phase: GoalPhase;
  targetKg: number;
  kgToGo: number;
  daysLeft: number | null;
  kgPerWeekNeeded: number | null;
}

export function computeBaseBudget(i: BudgetInput): BudgetResult {
  const { profile, trendKg, onDate, tdeeOverride } = i;
  const age = profile.dob ? ageFromDob(profile.dob, onDate) : 35;
  const bmr = bmrMifflin(profile.sex, trendKg, profile.heightCm, age);
  const tdee = tdeeOverride != null && tdeeOverride > 0 ? Math.round(tdeeOverride) : Math.round(bmr * profile.activityMultiplier);
  const t = activeTarget(profile, onDate);
  const maxDef = profile.maxDeficitKcal > 0 ? profile.maxDeficitKcal : 900;
  const kgLeft = Math.round((trendKg - t.targetKg) * 100) / 100;

  let deficit = 0;
  let capped = false;
  let daysLeft: number | null = null;
  let kgPerWeekNeeded: number | null = null;

  if (t.phase !== 'maintain' && kgLeft > 0) {
    if (t.targetDate) {
      daysLeft = Math.max(1, daysBetween(onDate, t.targetDate));
      const raw = (kgLeft * KCAL_PER_KG) / daysLeft;
      kgPerWeekNeeded = Math.round((kgLeft / (daysLeft / 7)) * 100) / 100;
      if (raw > maxDef) {
        deficit = maxDef;
        capped = true;
      } else {
        deficit = Math.max(MIN_DEFICIT, raw);
      }
    } else {
      // milestone 2 without a (future) date: post-milestone pace
      const rate = profile.postMilestoneRateKgPerWeek > 0 ? profile.postMilestoneRateKgPerWeek : 0.3;
      deficit = Math.min(maxDef, (rate * KCAL_PER_KG) / 7);
      kgPerWeekNeeded = rate;
    }
  }
  deficit = Math.round(deficit);
  const floor = profile.kcalFloor > 0 ? profile.kcalFloor : profile.sex === 'female' ? 1300 : 1600;
  let base = Math.max(floor, roundTo10(tdee - deficit));
  if (profile.kcalBudgetOverride != null && profile.kcalBudgetOverride > 0) base = Math.round(profile.kcalBudgetOverride);

  return {
    bmr,
    tdee,
    deficit,
    base,
    deficitCapped: capped,
    goalMaySlip: capped,
    phase: t.phase,
    targetKg: t.targetKg,
    kgToGo: Math.max(0, kgLeft),
    daysLeft,
    kgPerWeekNeeded,
  };
}

export const TRAINING_KINDS: ActivityKind[] = ['gym', 'pool', 'cardio', 'bike_long', 'bike_training'];

/** Credit = pct% of kcal from training activities (gym, pool, cardio, training/long rides). Commutes, walks, steps add 0. */
export function trainingCredit(activities: Pick<Activity, 'kind' | 'kcal'>[], pct: number): number {
  const total = activities
    .filter((a) => TRAINING_KINDS.includes(a.kind) && Number.isFinite(a.kcal) && a.kcal > 0)
    .reduce((s, a) => s + a.kcal, 0);
  return Math.round((total * Math.max(0, pct)) / 100);
}

export interface Macros {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fibreG: number;
  fatPct: number;
}

export const FAT_PCT_RANGE = { min: 20, max: 30 };

export function macroTargets(kcal: number, goalWeightKg: number, fatPct: number, proteinOverrideG?: number): Macros {
  const proteinG = Math.max(Math.round(1.8 * goalWeightKg), proteinOverrideG ?? 0);
  const pct = Math.min(FAT_PCT_RANGE.max, Math.max(FAT_PCT_RANGE.min, Number.isFinite(fatPct) ? fatPct : 27));
  const fatG = Math.round((kcal * pct) / 100 / 9);
  const carbsG = Math.max(0, Math.round((kcal - proteinG * 4 - fatG * 9) / 4));
  return { kcal, proteinG, fatG, carbsG, fibreG: 30, fatPct: pct };
}

export function linearSlope(points: { x: number; y: number }[]): number {
  const n = points.length;
  if (n < 2) return 0;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) * (p.x - mx);
  }
  return den === 0 ? 0 : num / den;
}

export interface CalibratedResult {
  tdee: number;
  avgIntake: number;
  slopeKgPerDay: number;
  days: number;
}

/**
 * Rolling 21 days up to yesterday; ignore intake days < 800 kcal; needs >= 14 logged days and >= 14 weigh-ins.
 * Maintenance = avg intake - slope(kg/day) * 7700 (losing weight => maintenance above intake).
 */
export function calibratedMaintenance(
  intakes: { date: string; kcal: number }[],
  weights: { date: string; kg: number }[],
  today: string
): CalibratedResult | null {
  const end = addDays(today, -1);
  const start = addDays(end, -20);
  const inWin = (d: string) => d >= start && d <= end;
  const byDay = new Map<string, number>();
  for (const it of intakes) if (inWin(it.date)) byDay.set(it.date, (byDay.get(it.date) ?? 0) + it.kcal);
  const valid = [...byDay.values()].filter((k) => k >= 800);
  const ws = weights.filter((w) => inWin(w.date) && w.kg > 0);
  if (valid.length < 14 || ws.length < 14) return null;
  const avgIntake = valid.reduce((s, k) => s + k, 0) / valid.length;
  const slope = linearSlope(ws.map((w) => ({ x: daysBetween(start, w.date), y: w.kg })));
  return {
    tdee: roundTo10(avgIntake - slope * KCAL_PER_KG),
    avgIntake: Math.round(avgIntake),
    slopeKgPerDay: slope,
    days: valid.length,
  };
}

export function planStatus(
  trendKg: number,
  startKg: number,
  startDate: string,
  targetKg: number,
  targetDate: string,
  onDate: string,
  toleranceKg = 0.5
): 'on plan' | 'behind' | 'ahead' {
  if (!startDate || !targetDate) return 'on plan';
  const total = daysBetween(startDate, targetDate);
  if (total <= 0) return 'on plan';
  const elapsed = Math.min(total, Math.max(0, daysBetween(startDate, onDate)));
  const expected = startKg - ((startKg - targetKg) * elapsed) / total;
  const losing = startKg >= targetKg;
  const diff = trendKg - expected;
  if (Math.abs(diff) <= toleranceKg) return 'on plan';
  return (losing ? diff > 0 : diff < 0) ? 'behind' : 'ahead';
}

export { addDays };
