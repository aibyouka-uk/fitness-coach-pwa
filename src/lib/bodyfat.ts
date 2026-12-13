import { addDays } from './dates';

export const BF_TARGETS = [15, 12, 10] as const;

/**
 * Average of kg*(1-bf/100) over the LAST 3 readings by date that have bodyFatPct.
 * Returns null if none.
 */
export function leanMassKg(readings: { date: string; kg: number; bodyFatPct?: number }[]): number | null {
  const withBf = readings.filter((r): r is typeof readings[0] & { bodyFatPct: number } => !!r.bodyFatPct);
  if (withBf.length === 0) return null;

  // Sort descending by date
  const sorted = [...withBf].sort((a, b) => {
    const da = new Date(a.date).getTime();
    const db = new Date(b.date).getTime();
    return db - da;
  });

  const lastThree = sorted.slice(0, 3);
  const sum = lastThree.reduce((acc, r) => acc + r.kg * (1 - r.bodyFatPct / 100), 0);
  return sum / lastThree.length;
}

/**
 * Round to 1 decimal of leanKg / (1 - bfPct/100)
 */
export function targetWeightFor(leanKg: number, bfPct: number): number {
  const val = leanKg / (1 - bfPct / 100);
  return Math.round(val * 10) / 10;
}

/**
 * Return an array of {bfPct, kg} for BF_TARGETS
 */
export function targetWeights(leanKg: number): { bfPct: number; kg: number }[] {
  return BF_TARGETS.map((bf) => ({ bfPct: bf, kg: targetWeightFor(leanKg, bf) }));
}

/**
 * Project date to reach targetKg from currentKg at ratePerWeekKg.
 * Returns null if rate <= 0. Returns fromIso if already at/below target.
 */
export function projectDate(currentKg: number, targetKg: number, ratePerWeekKg: number, fromIso: string): string | null {
  if (ratePerWeekKg <= 0) return null;
  if (currentKg <= targetKg) return fromIso;

  const kgDiff = currentKg - targetKg;
  const weeks = kgDiff / ratePerWeekKg;
  const days = Math.ceil(weeks * 7);
  return addDays(fromIso, days);
}

/**
 * Waist-to-height ratio (2 decimals)
 */
export function waistToHeight(waistCm: number, heightCm: number): number {
  if (heightCm <= 0) return 0;
  const ratio = waistCm / heightCm;
  return Math.round(ratio * 100) / 100;
}

/**
 * Healthy if < 0.5
 */
export function waistToHeightHealthy(ratio: number): boolean {
  return ratio < 0.5;
}

/**
 * Weekly loss % from trendNow vs trendWeekAgo.
 */
export function weeklyLossPct(trendNow: number, trendWeekAgo: number): number {
  if (trendWeekAgo === 0) return 0;
  const diff = trendWeekAgo - trendNow;
  return (diff / trendWeekAgo) * 100;
}

/**
 * Loss rate flag:
 * > 1% per week -> 'too_fast'
 * < 0.2% per week -> 'too_slow'
 * else 'ok'
 */
export function lossRateFlag(pctPerWeek: number): 'too_fast' | 'too_slow' | 'ok' {
  if (pctPerWeek > 1) return 'too_fast';
  if (pctPerWeek < 0.2) return 'too_slow';
  return 'ok';
}
