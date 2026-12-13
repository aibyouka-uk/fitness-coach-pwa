import type { Activity, Meal, MealItem, Profile, WeightEntry } from '../types';
import { calibratedMaintenance, computeBaseBudget, macroTargets, trainingCredit, trendWeight, type BudgetResult, type CalibratedResult, type Macros } from './calories';
import { addDays } from './dates';

export interface Totals {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fibreG: number;
  milkMl: number;
  caffeineMg: number;
  alcoholUnits: number;
  ultraProcessed: number;
}

export const ZERO_TOTALS: Totals = { kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, fibreG: 0, milkMl: 0, caffeineMg: 0, alcoholUnits: 0, ultraProcessed: 0 };

const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

export function sumItems(items: MealItem[]): Totals {
  const t = { ...ZERO_TOTALS };
  for (const it of items) {
    t.kcal += n(it.kcal);
    t.proteinG += n(it.proteinG);
    t.fatG += n(it.fatG);
    t.carbsG += n(it.carbsG);
    t.fibreG += n(it.fibreG);
    t.milkMl += n(it.milkMl);
    t.caffeineMg += n(it.caffeineMg);
    t.alcoholUnits += n(it.alcoholUnits);
    if (it.ultraProcessed) t.ultraProcessed += 1;
  }
  return t;
}

export function sumMeals(meals: Meal[]): Totals {
  return sumItems(meals.flatMap((m) => m.items));
}

/** Caffeine logged at or after 14:00 local time. */
export function caffeineAfterCutoff(meals: Meal[], cutoffHour = 14): number {
  let mg = 0;
  for (const m of meals) {
    const d = new Date(m.time);
    if (Number.isNaN(d.getTime())) continue;
    if (d.getHours() >= cutoffHour) mg += m.items.reduce((s, i) => s + n(i.caffeineMg), 0);
  }
  return mg;
}

export function dailyIntakes(meals: Meal[]): { date: string; kcal: number }[] {
  const by = new Map<string, number>();
  for (const m of meals) by.set(m.date, (by.get(m.date) ?? 0) + sumItems(m.items).kcal);
  return [...by.entries()].map(([date, kcal]) => ({ date, kcal })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface DaySummary {
  date: string;
  trendKg: number;
  hasWeights: boolean;
  budget: BudgetResult;
  calibrated: CalibratedResult | null;
  usingCalibrated: boolean;
  credit: number;
  dailyBudget: number;
  macros: Macros;
  totals: Totals;
}

export function summarizeDay(profile: Profile, weights: WeightEntry[], meals: Meal[], activities: Activity[], date: string): DaySummary {
  const tw = trendWeight(weights, date);
  const trendKg = tw ?? (profile.startWeightKg > 0 ? profile.startWeightKg : 80);
  const calibrated = calibratedMaintenance(dailyIntakes(meals), weights, date);
  const usingCalibrated = profile.useCalibratedMaintenance && calibrated !== null;
  const budget = computeBaseBudget({ profile, trendKg, onDate: date, tdeeOverride: usingCalibrated ? calibrated.tdee : null });
  const credit = trainingCredit(activities.filter((a) => a.date === date), profile.trainingKcalCreditPct);
  const dailyBudget = budget.base + credit;
  const goalKg = budget.targetKg > 0 ? budget.targetKg : trendKg;
  const macros = macroTargets(dailyBudget, goalKg, profile.fatPctOfKcal, profile.proteinTargetG);
  const totals = sumMeals(meals.filter((m) => m.date === date));
  return { date, trendKg, hasWeights: tw !== null, budget, calibrated, usingCalibrated, credit, dailyBudget, macros, totals };
}

/** Last n days ending at date (inclusive), oldest first. */
export function lastNDays(date: string, count: number): string[] {
  const out: string[] = [];
  for (let i = count - 1; i >= 0; i--) out.push(addDays(date, -i));
  return out;
}
