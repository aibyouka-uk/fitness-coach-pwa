import { useMemo } from 'react';
import type { Activity, PlannedSession, Profile, SessionType, WeekPlan, Workout } from '../types';
import { buildWeekPlan, isGymSession, rescheduleWeek } from '../lib/training';
import { addDays, dayIndexMon0, mondayOf } from '../lib/dates';
import { useStore } from './useData';

/** Did the activities/workouts of a date complete this planned session type? */
export function sessionDone(type: SessionType, date: string, workouts: Workout[], activities: Activity[]): boolean {
  const acts = activities.filter((a) => a.date === date);
  const wos = workouts.filter((w) => w.date === date);
  switch (type) {
    case 'gymA':
    case 'gymB':
    case 'gymC':
    case 'gym':
      return wos.some((w) => w.exercises.length > 0) || acts.some((a) => a.kind === 'gym');
    case 'pool':
      return acts.some((a) => a.kind === 'pool');
    case 'bike_long':
      return acts.some((a) => a.kind === 'bike_long');
    case 'bike_training':
      return acts.some((a) => a.kind === 'bike_training' || a.kind === 'bike_long');
    case 'cardio':
      return acts.some((a) => a.kind === 'cardio') || wos.some((w) => w.cardio.length > 0);
    default:
      return false;
  }
}

export function gymOn(date: string, workouts: Workout[], activities: Activity[]): boolean {
  return workouts.some((w) => w.date === date && w.exercises.length > 0) || activities.some((a) => a.date === date && a.kind === 'gym');
}

export function basePlan(profile: Profile, monday: string, stored: WeekPlan | undefined): WeekPlan {
  return stored ?? buildWeekPlan(profile.weeklyTemplate, monday, false);
}

/** Effective plan for the week containing 'today': stored base (swaps, no-pool) + completions + rescheduling. */
export function effectivePlan(profile: Profile, today: string, plans: WeekPlan[], workouts: Workout[], activities: Activity[]): { base: WeekPlan; plan: WeekPlan } {
  const monday = mondayOf(today);
  const base = basePlan(profile, monday, plans.find((p) => p.weekStartDate === monday));
  const withDone: WeekPlan = {
    ...base,
    days: base.days.map((d) =>
      // days before the plan started are not "missed": nothing to reschedule
      profile.startDate && d.date < profile.startDate
        ? { ...d, session: null, completed: false }
        : { ...d, completed: !!d.session && d.session.type !== 'rest' && sessionDone(d.session.type, d.date, workouts, activities) }
    ),
  };
  const prevSun = gymOn(addDays(monday, -1), workouts, activities);
  const nextMonTpl: PlannedSession | null = profile.weeklyTemplate[0] ?? null;
  const nextMonGym = isGymSession(nextMonTpl?.type ?? null);
  const plan = rescheduleWeek({ plan: withDone, todayIndex: dayIndexMon0(today), prevWeekSundayGym: prevSun, nextWeekMondayGym: nextMonGym });
  // a session done today but planned elsewhere still counts as done for today's card
  plan.days = plan.days.map((d) => (d.session && !d.completed ? { ...d, completed: sessionDone(d.session.type, d.date, workouts, activities) } : d));
  return { base, plan };
}

export function usePlan(profile: Profile, today: string) {
  const plans = useStore<WeekPlan>('plans');
  const workouts = useStore<Workout>('workouts');
  const activities = useStore<Activity>('activities');
  const res = useMemo(() => effectivePlan(profile, today, plans.data, workouts.data, activities.data), [profile, today, plans.data, workouts.data, activities.data]);
  return { ...res, workouts: workouts.data, activities: activities.data, loaded: plans.loaded && workouts.loaded && activities.loaded };
}

export function lastGymDay(workouts: Workout[]): 'A' | 'B' | 'C' | null {
  const tagged = workouts.filter((w) => w.gymDay).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return tagged[0]?.gymDay ?? null;
}
