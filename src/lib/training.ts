import { addDays, dayIndexMon0 } from './dates';
import type {
  ActivityKind,
  BarType,
  DayPlan,
  LiftPoint,
  PlannedSession,
  SessionType,
  SetEntry,
  WeekPlan,
  WeekTemplate,
} from '../types';

/**
 * Classify a bike activity based on distance and duration.
 */
export function classifyBike(distanceKm: number | null, durationMin: number): 'bike_long' | 'bike_training' | 'commute' {
  // long if distance >= 60 or duration >= 120
  if (distanceKm !== null && distanceKm >= 60) return 'bike_long';
  if (durationMin >= 120) return 'bike_long';

  // commute if duration < 50 or (distance !== null and distance < 20)
  if (durationMin < 50) return 'commute';
  if (distanceKm !== null && distanceKm < 20) return 'commute';

  // else training
  return 'bike_training';
}

/**
 * Check if a session type is a gym session.
 */
export function isGymSession(t: SessionType | null): boolean {
  return t === 'gym' || t === 'gymA' || t === 'gymB' || t === 'gymC';
}

/**
 * Input interface for rescheduling logic.
 */
export interface RescheduleInput {
  plan: WeekPlan;
  todayIndex: number; // 0=Mon..6=Sun
  prevWeekSundayGym: boolean;
  nextWeekMondayGym: boolean;
}

/**
 * Move missed (past, not completed) sessions to the earliest free day later in the SAME week.
 * Max 1 session/day, never back-to-back gym (incl. Sun->Mon across weeks), long bike Sat/Sun only,
 * Either/Or fallback to alt, pool skipped when noPool, never carried into next week.
 */
export function rescheduleWeek(i: RescheduleInput): WeekPlan {
  const { plan, todayIndex, prevWeekSundayGym, nextWeekMondayGym } = i;
  const days: DayPlan[] = plan.days.map((d) => ({ ...d, session: d.session ? { ...d.session } : null }));
  const toMove: { dayIndex: number; session: PlannedSession }[] = [];

  if (plan.noPool) {
    for (let d = 0; d < 7; d++) {
      const day = days[d];
      if (day && !day.completed && day.session?.type === 'pool') {
        day.session = day.session.alt && day.session.alt !== 'pool' ? { type: day.session.alt } : null;
      }
    }
  }

  for (let d = 0; d < Math.min(todayIndex, 7); d++) {
    const day = days[d];
    if (!day || day.completed || !day.session || day.session.type === 'rest') continue;
    toMove.push({ dayIndex: d, session: day.session });
    day.session = null;
  }

  const sessionsOnly = () => days.map((d) => d?.session ?? null);

  for (const move of toMove) {
    const candidates: SessionType[] = [move.session.type];
    if (move.session.alt) candidates.push(move.session.alt);
    let placed = false;
    for (const type of candidates) {
      if (type === 'pool' && plan.noPool) continue;
      for (let x = Math.max(todayIndex, move.dayIndex + 1); x < 7 && !placed; x++) {
        const day = days[x];
        if (!day || day.session !== null || day.completed) continue;
        if (!isValidPlacement(sessionsOnly(), x, type, prevWeekSundayGym, nextWeekMondayGym)) continue;
        days[x] = { ...day, session: { type }, movedFrom: move.dayIndex };
        placed = true;
      }
      if (placed) break;
    }
    // not placed => dropped (never carried to next week)
  }
  return { ...plan, days };
}

function isValidPlacement(
  sessions: (PlannedSession | null)[],
  d: number,
  type: SessionType,
  prevWeekSundayGym: boolean,
  nextWeekMondayGym: boolean
): boolean {
  if (type === 'bike_long' && d !== 5 && d !== 6) return false;
  if (isGymSession(type)) {
    const prevGym = d > 0 ? isGymSession(sessions[d - 1]?.type ?? null) : prevWeekSundayGym;
    const nextGym = d < 6 ? isGymSession(sessions[d + 1]?.type ?? null) : nextWeekMondayGym;
    if (prevGym || nextGym) return false;
  }
  return true;
}

/** Swap two days' sessions. Refuses back-to-back gym or long bike off the weekend. */
export function swapDays(
  plan: WeekPlan,
  a: number,
  b: number,
  prevWeekSundayGym?: boolean,
  nextWeekMondayGym?: boolean
): { ok: boolean; plan: WeekPlan; reason?: string } {
  if (a === b) return { ok: true, plan };
  const dayA = plan.days[a];
  const dayB = plan.days[b];
  if (!dayA || !dayB) return { ok: false, plan, reason: 'Invalid day' };
  const days = plan.days.map((d) => ({ ...d }));
  days[a] = { ...dayA, session: dayB.session, movedFrom: undefined };
  days[b] = { ...dayB, session: dayA.session, movedFrom: undefined };
  if (hasBackToBackGym(days.map((d) => d.session), prevWeekSundayGym, nextWeekMondayGym)) {
    return { ok: false, plan, reason: 'That swap would put gym sessions on back-to-back days.' };
  }
  for (const idx of [a, b]) {
    if (days[idx]?.session?.type === 'bike_long' && idx !== 5 && idx !== 6) {
      return { ok: false, plan, reason: 'Long rides can only be on Saturday or Sunday.' };
    }
  }
  return { ok: true, plan: { ...plan, days } };
}

export function hasBackToBackGym(days: (PlannedSession | null)[], prevSun?: boolean, nextMon?: boolean): boolean {
  for (let d = 0; d < 7; d++) {
    if (!isGymSession(days[d]?.type ?? null)) continue;
    const prevGym = d > 0 ? isGymSession(days[d - 1]?.type ?? null) : prevSun === true;
    const nextGym = d < 6 ? isGymSession(days[d + 1]?.type ?? null) : nextMon === true;
    if (prevGym || nextGym) return true;
  }
  return false;
}

/**
 * Build a week plan from the template and current Monday date.
 */
export function buildWeekPlan(template: WeekTemplate, mondayIso: string, noPool: boolean): WeekPlan {
  const days: DayPlan[] = [];
  for (let i = 0; i < 7; i++) {
    const iso = addDays(mondayIso, i);
    const dayIndex = dayIndexMon0(iso);
    const sessionTemplate = template[dayIndex] ?? null;
    let session: PlannedSession | null = sessionTemplate;

    // If noPool and session is pool, replace with alt or remove
    if (noPool && session?.type === 'pool') {
      session = session.alt ? { type: session.alt } : null;
    }

    days.push({
      dayIndex,
      date: iso,
      session,
      completed: false,
    });
  }
  return { weekStartDate: mondayIso, days, noPool };
}

/**
 * Get the next gym day in sequence A -> B -> C -> A.
 */
export function nextGymDay(last: 'A' | 'B' | 'C' | null): 'A' | 'B' | 'C' {
  if (last === null) return 'A';
  if (last === 'A') return 'B';
  if (last === 'B') return 'C';
  return 'A';
}

/**
 * Bar weights in kg.
 */
export const BAR_WEIGHT = { smith: 15, free: 20 };

/**
 * Default plates for calculation.
 */
export const DEFAULT_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

/**
 * Compute plates per side using a greedy algorithm.
 */
export function platesPerSide(
  totalKg: number,
  barKg: number,
  plates: number[] = DEFAULT_PLATES
): { perSide: number[]; loadedKg: number; remainderKg: number } {
  if (totalKg <= barKg) {
    return { perSide: [], loadedKg: barKg, remainderKg: totalKg - barKg };
  }

  const target = (totalKg - barKg) / 2;
  let remaining = target;
  const perSide: number[] = [];

  for (const p of plates) {
    while (remaining >= p) {
      perSide.push(p);
      remaining -= p;
    }
  }

  // Round to nearest 0.5 kg
  remaining = Math.round(remaining * 2) / 2;

  const loadedKg = barKg + 2 * perSide.reduce((sum, v) => sum + v, 0);
  const remainderKg = totalKg - loadedKg;

  return { perSide, loadedKg, remainderKg };
}

/**
 * Compute Epley 1RM estimate.
 */
export function epley1RM(weightKg: number, reps: number): number | null {
  if (reps < 1 || reps > 12 || weightKg <= 0) return null;
  if (reps === 1) return weightKg;
  const est = weightKg * (1 + reps / 30);
  return Math.round(est * 10) / 10;
}

/**
 * Build a lift key that distinguishes Smith and free bar.
 */
export function liftKey(exerciseFamily: string, barType: BarType): string {
  if (barType === 'free') return `${exerciseFamily}_free`;
  return exerciseFamily;
}

/**
 * Filter out warmup sets.
 */
export function workingSets(sets: SetEntry[]): SetEntry[] {
  return sets.filter((s) => !s.warmup);
}

/**
 * Get best Epley 1RM from working sets only.
 */
export function bestEst1RM(sets: SetEntry[]): number | null {
  const work = workingSets(sets);
  if (work.length === 0) return null;
  let best: number | null = null;
  for (const s of work) {
    const est = epley1RM(s.weightKg, s.reps);
    if (est !== null && (best === null || est > best)) {
      best = est;
    }
  }
  return best;
}

/**
 * Get increment size for a bar type.
 */
export function incrementFor(barType: BarType): number {
  switch (barType) {
    case 'smith':
    case 'free':
      return 2.5;
    case 'dumbbell':
      return 2;
    case 'machine':
    case 'cable':
      return 5;
    case 'bodyweight':
      return 0;
    default:
      return 2.5;
  }
}

/**
 * Suggest next weight using double progression logic.
 */
export function suggestWeight(i: {
  lastSets: SetEntry[];
  repsMin: number;
  repsMax: number;
  barType: BarType;
}): { weightKg: number; targetReps: number; reason: string } {
  const work = workingSets(i.lastSets);
  if (work.length === 0) {
    return { weightKg: 0, targetReps: i.repsMin, reason: 'No working sets yet' };
  }

  // Find top working weight
  let topWeight = 0;
  for (const s of work) {
    if (s.weightKg > topWeight) topWeight = s.weightKg;
  }

  // Check if all sets at top weight reached repsMax
  const topSets = work.filter((s) => s.weightKg === topWeight);
  const allAtMax = topSets.every((s) => s.reps >= i.repsMax);

  if (allAtMax) {
    const inc = incrementFor(i.barType);
    return {
      weightKg: Math.round((topWeight + inc) * 10) / 10,
      targetReps: i.repsMin,
      reason: 'All sets at top weight reached reps max; increase weight',
    };
  }

  // Otherwise, same weight and target = min(repsMax, lowest rep count + 1)
  const lowestRep = Math.min(...work.map((s) => s.reps));
  return {
    weightKg: topWeight,
    targetReps: Math.min(i.repsMax, lowestRep + 1),
    reason: 'Increase reps to reach new target',
  };
}

/** Latest est. 1RM vs the best of the previous 6 weeks (42 days before the latest point). Flag at >= 5% drop. */
export function keyLiftDrop(history: LiftPoint[], today: string): { dropPct: number; flagged: boolean } | null {
  const pts = history.filter((p) => p.date <= today && Number.isFinite(p.est1RM) && p.est1RM > 0);
  if (pts.length < 2) return null;
  const sorted = [...pts].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const latest = sorted[0]!;
  const from = addDays(latest.date, -42);
  const prev = sorted.slice(1).filter((p) => p.date >= from && p.date < latest.date);
  if (prev.length === 0) return null;
  const best = Math.max(...prev.map((p) => p.est1RM));
  const dropPct = Math.round(((best - latest.est1RM) / best) * 1000) / 10;
  return { dropPct, flagged: dropPct >= 5 };
}
