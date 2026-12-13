import { classifyBike } from './training';
import type { Activity, Workout, ExerciseLog, ActivityKind } from '../types';

export function activityKey(a: Pick<Activity, 'sourceId' | 'source' | 'start' | 'kind' | 'durationMin'>): string {
  if (a.sourceId) {
    return a.sourceId;
  }
  // Fallback key for manual or Fitbit without sourceId
  return `${a.source}|${a.start}|${a.kind}|${a.durationMin}`;
}

export function dedupeActivities(existing: Activity[], incoming: Activity[]): { added: Activity[]; duplicates: Activity[] } {
  const existingKeys = new Set(existing.map(activityKey));
  const seen = new Set<string>();
  const added: Activity[] = [];
  const duplicates: Activity[] = [];

  for (const item of incoming) {
    const key = activityKey(item);
    if (seen.has(key)) {
      // Duplicate within the incoming batch
      duplicates.push(item);
    } else if (existingKeys.has(key)) {
      // Already exists in DB
      duplicates.push(item);
    } else {
      seen.add(key);
      added.push(item);
    }
  }

  return { added, duplicates };
}

export function overlaps(aStart: string, aMin: number, bStart: string, bMin: number, slackMin = 15): boolean {
  const aEndMs = new Date(aStart).getTime() + aMin * 60_000;
  const bStartMs = new Date(bStart).getTime();
  const bEndMs = bStartMs + bMin * 60_000;

  // Allow slack on both ends
  return aEndMs + slackMin * 60_000 > bStartMs - slackMin * 60_000 && bEndMs + slackMin * 60_000 > new Date(aStart).getTime() - slackMin * 60_000;
}

export function linkWorkouts(activities: Activity[], workouts: Workout[]): { activities: Activity[]; links: { workoutId: string; activityId: string; title: string; exercises: ExerciseLog[]; durationMin: number; kcal: number }[] } {
  const linkedActivities: Activity[] = [];
  const links: { workoutId: string; activityId: string; title: string; exercises: ExerciseLog[]; durationMin: number; kcal: number }[] = [];

  // Build a map of workout start times for quick lookup
  const gymCardioWorkouts = workouts.filter(
    (w) => w.exercises.length > 0 || w.cardio.some((c) => c.durationMin > 0)
  );

  for (const activity of activities) {
    if (
      activity.source !== 'fitbit' ||
      (activity.kind !== 'gym' && activity.kind !== 'cardio')
    ) {
      linkedActivities.push(activity);
      continue;
    }

    let bestMatch: { workout: Workout; diffMin: number } | null = null;

    for (const workout of gymCardioWorkouts) {
      const workoutStart = new Date(workout.startedAt).getTime();
      const workoutEnd =
        workout.endedAt ? new Date(workout.endedAt).getTime() : workoutStart + 60 * 60_000; // default 1h

      const activityStart = new Date(activity.start).getTime();
      const activityEnd = activityStart + activity.durationMin * 60_000;

      // Check overlap with slack
      if (
        activityEnd > workoutStart - 15 * 60_000 &&
        workoutEnd > activityStart - 15 * 60_000
      ) {
        const diffMin = Math.abs(activityStart - workoutStart);
        if (!bestMatch || diffMin < bestMatch.diffMin) {
          bestMatch = { workout, diffMin };
        }
      }
    }

    if (bestMatch && !links.some((l) => l.workoutId === bestMatch?.workout.id)) {
      const linkedActivity: Activity = {
        ...activity,
        linkedWorkoutId: bestMatch.workout.id,
      };
      linkedActivities.push(linkedActivity);

      links.push({
        workoutId: bestMatch.workout.id,
        activityId: activity.id,
        title: bestMatch.workout.title,
        exercises: bestMatch.workout.exercises,
        durationMin: activity.durationMin,
        kcal: activity.kcal,
      });
    } else {
      linkedActivities.push(activity);
    }
  }

  return { activities: linkedActivities, links };
}

export function fitbitToActivity(a: { sourceId?: string | null; date: string; startTime: string; title: string; kind: ActivityKind; durationMin: number; kcal: number; distanceKm?: number | null; steps?: number | null }, id: string): Activity {
  let kind: ActivityKind = a.kind;

  // Reclassify bike kinds based on distance/duration
  if (a.kind === 'bike_long' || a.kind === 'bike_training') {
    const reclassified = classifyBike(a.distanceKm ?? null, a.durationMin);
    kind = reclassified;
  }

  return {
    id,
    sourceId: a.sourceId ?? undefined,
    source: 'fitbit',
    kind,
    title: a.title,
    date: a.date,
    start: /^\d{1,2}:\d{2}/.test(a.startTime) ? a.date + 'T' + a.startTime.padStart(5, '0').slice(0, 5) : a.startTime || a.date + 'T00:00',
    durationMin: a.durationMin,
    kcal: a.kcal,
    distanceKm: a.distanceKm ?? undefined,
    steps: a.steps ?? undefined,
  };
}
