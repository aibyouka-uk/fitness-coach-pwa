import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE } from '../db/seed';
import type { Profile, WeekPlan } from '../types';
import { bmrMifflin, calibratedMaintenance, computeBaseBudget, macroTargets, trainingCredit, activeTarget, roundTo10 } from '../lib/calories';
import { buildWeekPlan, classifyBike, epley1RM, keyLiftDrop, liftKey, platesPerSide, rescheduleWeek, swapDays, bestEst1RM } from '../lib/training';
import { addDays, ageFromDob, dayIndexMon0, formatShort, mondayOf } from '../lib/dates';
import { csvCell, parseBackup, buildBackup } from '../db/backup';
import { CURRENT_SCHEMA_VERSION } from '../db/schema';
import { backupDue } from '../components/Banners';
import { qualifyingProteinMeals, leucineG } from '../lib/protein';
import { leanMassKg, targetWeightFor, waistToHeight, waistToHeightHealthy, lossRateFlag } from '../lib/bodyfat';
import { chunk, fitWithin, progressLabel, limitSelection } from '../lib/image';
import { remainingSec, startRest, addTime } from '../lib/restTimer';
import { dedupeActivities, fitbitToActivity } from '../lib/activities';
import { caffeineAfterCutoff, sumItems, summarizeDay } from '../lib/summary';
import { updatedLift } from '../train/WorkoutLogger';
import { mealToQuickItem } from '../food/MealParts';

const TODAY = '2026-12-14'; // Monday
const prof = (p: Partial<Profile> = {}): Profile => ({
  ...DEFAULT_PROFILE,
  sex: 'male',
  dob: '1986-06-01',
  heightCm: 180,
  startWeightKg: 98,
  activityMultiplier: 1.25,
  startDate: '2026-12-01',
  targetWeightKg: 90,
  targetDate: addDays(TODAY, 140),
  milestone2TargetKg: null,
  milestone2Date: null,
  kcalBudgetOverride: null,
  maxDeficitKcal: 900,
  kcalFloor: 1600,
  ...p,
});

describe('calories', () => {
  it('Mifflin-St Jeor', () => {
    expect(ageFromDob('1986-06-01', TODAY)).toBe(40);
    expect(bmrMifflin('male', 98, 180, 40)).toBe(1910);
    expect(bmrMifflin('female', 70, 165, 30)).toBe(Math.round(700 + 1031.25 - 150 - 161));
  });
  it('base budget = round10(TDEE - kg*7700/days)', () => {
    const b = computeBaseBudget({ profile: prof(), trendKg: 98, onDate: TODAY });
    expect(b.tdee).toBe(2388);
    expect(b.deficit).toBe(440);
    expect(b.base).toBe(1950);
    expect(b.goalMaySlip).toBe(false);
    expect(b.kgPerWeekNeeded).toBeCloseTo(0.4, 2);
  });
  it('caps deficit at max, flags slip and applies floor', () => {
    const b = computeBaseBudget({ profile: prof({ targetDate: addDays(TODAY, 40) }), trendKg: 98, onDate: TODAY });
    expect(b.deficit).toBe(900);
    expect(b.goalMaySlip).toBe(true);
    expect(b.base).toBe(1600);
  });
  it('minimum deficit 300 while above goal; none at goal', () => {
    expect(computeBaseBudget({ profile: prof({ targetDate: addDays(TODAY, 365) }), trendKg: 98, onDate: TODAY }).base).toBe(roundTo10(2388 - 300));
    expect(computeBaseBudget({ profile: prof(), trendKg: 89.5, onDate: TODAY }).deficit).toBe(0);
  });
  it('switches to milestone 2 pace after the first target date', () => {
    const p = prof({ targetDate: '2026-12-01', milestone2TargetKg: 85, milestone2Date: null, postMilestoneRateKgPerWeek: 0.3 });
    expect(activeTarget(p, TODAY).phase).toBe('milestone2');
    const b = computeBaseBudget({ profile: p, trendKg: 90, onDate: TODAY });
    expect(b.deficit).toBe(330);
    expect(b.targetKg).toBe(85);
  });
  it('training credit: 50% of training kcal only', () => {
    expect(trainingCredit([{ kind: 'gym', kcal: 400 }, { kind: 'commute', kcal: 300 }, { kind: 'walk', kcal: 100 }, { kind: 'pool', kcal: 200 }], 50)).toBe(300);
  });
  it('macros: protein 1.8 g/kg goal, fat %, fibre 30', () => {
    const m = macroTargets(2000, 90, 27);
    expect(m.proteinG).toBe(162);
    expect(m.fatG).toBe(60);
    expect(m.fibreG).toBe(30);
    expect(m.carbsG).toBe(203);
  });
  it('calibrated maintenance is above intake when losing', () => {
    const intakes = [];
    const weights = [];
    for (let i = 1; i <= 21; i++) {
      const d = addDays(TODAY, -i);
      intakes.push({ date: d, kcal: 2000 });
      weights.push({ date: d, kg: 95 + i * 0.05 });
    }
    intakes.push({ date: addDays(TODAY, -3), kcal: 100 }); // same day adds up; still >= 800
    const r = calibratedMaintenance([...intakes, { date: addDays(TODAY, -30), kcal: 500 }], weights, TODAY);
    expect(r).not.toBeNull();
    expect(r!.tdee).toBeGreaterThan(2350);
    expect(r!.tdee).toBeLessThan(2400);
    expect(calibratedMaintenance(intakes.slice(0, 10), weights, TODAY)).toBeNull();
  });
});

describe('training', () => {
  it('Epley 1RM <=12 reps, warm-ups excluded', () => {
    expect(epley1RM(100, 5)).toBe(116.7);
    expect(epley1RM(100, 13)).toBeNull();
    expect(bestEst1RM([{ weightKg: 200, reps: 3, warmup: true }, { weightKg: 100, reps: 5, warmup: false }])).toBe(116.7);
  });
  it('Smith and free bar never mix; plates per side', () => {
    expect(liftKey('bench_press', 'free')).toBe('bench_press_free');
    expect(liftKey('bench_press', 'smith')).toBe('bench_press');
    expect(platesPerSide(100, 20).perSide).toEqual([25, 15]);
    expect(platesPerSide(60, 15).perSide).toEqual([20, 2.5]);
  });
  it('bike classification', () => {
    expect(classifyBike(65, 100)).toBe('bike_long');
    expect(classifyBike(null, 130)).toBe('bike_long');
    expect(classifyBike(15, 60)).toBe('commute');
    expect(classifyBike(30, 45)).toBe('commute');
    expect(classifyBike(30, 70)).toBe('bike_training');
  });
  const tpl = { 0: { type: 'gymA' as const }, 2: { type: 'gymB' as const }, 4: { type: 'gymC' as const } };
  it('missed gym moves later in the week, never back-to-back, never into next week', () => {
    const plan = buildWeekPlan(tpl, TODAY, false);
    const moved = rescheduleWeek({ plan, todayIndex: 1, prevWeekSundayGym: false, nextWeekMondayGym: false });
    expect(moved.days[6].session?.type).toBe('gymA');
    expect(moved.days[6].movedFrom).toBe(0);
    const dropped = rescheduleWeek({ plan, todayIndex: 1, prevWeekSundayGym: false, nextWeekMondayGym: true });
    expect(dropped.days.filter((d) => d.session).length).toBe(2);
  });
  it('long ride only at the weekend; either/or fallback', () => {
    const plan = buildWeekPlan({ 1: { type: 'bike_long', alt: 'pool' } }, TODAY, false);
    const r = rescheduleWeek({ plan, todayIndex: 2, prevWeekSundayGym: false, nextWeekMondayGym: false });
    expect(r.days[5].session?.type).toBe('bike_long');
    const p2: WeekPlan = buildWeekPlan({ 6: { type: 'pool', alt: 'cardio' } }, TODAY, true);
    expect(p2.days[6].session?.type).toBe('cardio');
  });
  it('swap refuses back-to-back gym', () => {
    const plan = buildWeekPlan(tpl, TODAY, false);
    expect(swapDays(plan, 0, 1).ok).toBe(false);
    expect(swapDays(plan, 4, 5).ok).toBe(true);
    expect(swapDays(plan, 4, 6, false, true).ok).toBe(false);
  });
  it('key-lift drop >= 5% vs best of previous 6 weeks', () => {
    const h = [
      { date: addDays(TODAY, -30), est1RM: 100, topWeightKg: 90, topReps: 4 },
      { date: addDays(TODAY, -60), est1RM: 130, topWeightKg: 120, topReps: 2 },
      { date: TODAY, est1RM: 94, topWeightKg: 85, topReps: 4 },
    ];
    const r = keyLiftDrop(h, TODAY);
    expect(r?.flagged).toBe(true);
    expect(r?.dropPct).toBe(6);
  });
  it('lift history keeps the best point per day', () => {
    const ex = { exerciseFamily: 'squat', barType: 'smith' as const, sets: [{ weightKg: 100, reps: 5, warmup: false }] };
    const a = updatedLift(undefined, 'squat', ex, TODAY)!;
    const b = updatedLift(a, 'squat', { ...ex, sets: [{ weightKg: 80, reps: 5, warmup: false }] }, TODAY)!;
    expect(b.history).toHaveLength(1);
    expect(b.history[0].est1RM).toBe(116.7);
  });
});

describe('dates', () => {
  it('monday-based weeks and labels', () => {
    expect(mondayOf('2026-12-13')).toBe('2026-12-07');
    expect(dayIndexMon0('2026-12-13')).toBe(6);
    expect(formatShort('2026-12-14').startsWith('Mon')).toBe(true);
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // across BST change
  });
});

describe('backup', () => {
  it('neutralises CSV formulas', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell(5)).toBe('5');
    expect(csvCell(-5)).toBe('-5');
  });
  it('refuses newer backups, treats missing version as 1, strips API key', () => {
    const newer = parseBackup(JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, exportedAt: '', data: {} }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toBe('This backup is from a newer version of the app, update the app first');
    const old = parseBackup(JSON.stringify({ data: { weights: [{ date: '2026-01-01', kg: 90, source: 'manual' }] } }));
    expect(old.ok).toBe(true);
    expect(parseBackup('not json').ok).toBe(false);
    const b = buildBackup({ profile: [{ id: 'me', apiKey: 'secret' }], aiQueue: [{ id: 'q' }] });
    expect(JSON.stringify(b)).not.toContain('secret');
    expect(b.data.aiQueue).toEqual([]);
  });
  it('backup reminder after 7 days; snooze 24h; future dates still remind', () => {
    const now = new Date('2026-12-14T10:00:00Z');
    expect(backupDue(null, null, now)).toBe(true);
    expect(backupDue('2026-12-12T10:00:00Z', null, now)).toBe(false);
    expect(backupDue('2026-12-01T10:00:00Z', null, now)).toBe(true);
    expect(backupDue('2026-12-01T10:00:00Z', '2026-12-15T09:00:00Z', now)).toBe(false);
    expect(backupDue('2027-06-01T10:00:00Z', null, now)).toBe(true);
  });
});

describe('protein, body fat', () => {
  it('leucine by food type and 60-minute clusters', () => {
    expect(leucineG({ proteinG: 30, foodType: 'whey' })).toBeCloseTo(3.3, 5);
    const item = (proteinG: number, foodType: 'whey' | 'meat_fish_eggs' | 'collagen') => ({ name: 'x', kcal: 0, proteinG, fatG: 0, carbsG: 0, fibreG: 0, foodType });
    const meals = [
      { id: 'a', time: TODAY + 'T08:00:00', items: [item(30, 'whey')] },
      { id: 'b', time: TODAY + 'T08:40:00', items: [item(10, 'meat_fish_eggs')] },
      { id: 'c', time: TODAY + 'T13:00:00', items: [item(30, 'meat_fish_eggs')] },
      { id: 'd', time: TODAY + 'T18:00:00', items: [item(40, 'collagen')] },
    ];
    const q = qualifyingProteinMeals(meals, 90);
    expect(q.count).toBe(1);
    expect(q.target).toBe(4);
  });
  it('target weight = lean / (1 - bf)', () => {
    expect(targetWeightFor(76.5, 15)).toBeCloseTo(90, 1);
    const lean = leanMassKg([
      { date: '2026-12-01', kg: 100, bodyFatPct: 20 },
      { date: '2026-12-02', kg: 99, bodyFatPct: 20 },
      { date: '2026-12-03', kg: 98, bodyFatPct: 20 },
      { date: '2026-11-01', kg: 120, bodyFatPct: 30 },
    ]);
    expect(lean).toBeCloseTo(79.2, 1);
    expect(waistToHeightHealthy(waistToHeight(89, 180))).toBe(true);
    expect(waistToHeightHealthy(waistToHeight(95, 180))).toBe(false);
    expect(lossRateFlag(1.2)).toBe('too_fast');
    expect(lossRateFlag(0.1)).toBe('too_slow');
  });
});

describe('images, timers, activities, summary', () => {
  it('image limits and chunking', () => {
    expect(fitWithin(4000, 3000, 1024)).toEqual({ width: 1024, height: 768 });
    expect(fitWithin(500, 300, 1024)).toEqual({ width: 500, height: 300 });
    expect(chunk([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).map((c) => c.length)).toEqual([4, 4, 2]);
    expect(progressLabel(5, 8)).toBe('Reading 5 of 8');
    expect(limitSelection([1, 2, 3, 4, 5], 4)).toEqual({ kept: [1, 2, 3, 4], dropped: 1 });
  });
  it('rest timer is timestamp based (sleep-safe)', () => {
    const s = startRest(0, 90);
    expect(remainingSec(s, 30_000)).toBe(60);
    expect(remainingSec(s, 10 * 60_000)).toBe(0); // phone slept for 10 minutes
    expect(remainingSec(addTime(s, 30, 30_000), 30_000)).toBe(90);
  });
  it('dedupes on sourceId and classifies Fitbit rides', () => {
    const a = fitbitToActivity({ sourceId: 'x1', date: TODAY, startTime: '07:00', title: 'Ride', kind: 'bike_training', durationMin: 30, kcal: 200, distanceKm: 10 }, 'id1');
    expect(a.kind).toBe('commute');
    expect(a.start).toBe(TODAY + 'T07:00');
    const r = dedupeActivities([a], [{ ...a, id: 'id2' }]);
    expect(r.added).toHaveLength(0);
    expect(r.duplicates).toHaveLength(1);
  });
  it('day summary: commute adds nothing; caffeine after 14:00', () => {
    const p = prof();
    const meal = (time: string, caffeineMg: number) => ({ id: time, date: TODAY, time: TODAY + 'T' + time, title: 'c', source: 'manual' as const, items: [{ name: 'c', kcal: 100, proteinG: 5, fatG: 1, carbsG: 10, fibreG: 0, foodType: 'dairy' as const, caffeineMg, milkMl: 150 }] });
    const meals = [meal('09:00:00', 100), meal('15:30:00', 80)];
    expect(caffeineAfterCutoff(meals)).toBe(80);
    expect(sumItems(meals.flatMap((m) => m.items)).milkMl).toBe(300);
    const acts = [
      { id: '1', source: 'fitbit' as const, kind: 'commute' as const, title: 'c', date: TODAY, start: TODAY + 'T08:00', durationMin: 20, kcal: 150 },
      { id: '2', source: 'fitbit' as const, kind: 'gym' as const, title: 'g', date: TODAY, start: TODAY + 'T18:00', durationMin: 60, kcal: 300 },
    ];
    const s = summarizeDay(p, [{ date: TODAY, kg: 98, source: 'manual' }], meals, acts, TODAY);
    expect(s.credit).toBe(150);
    expect(s.dailyBudget).toBe(s.budget.base + 150);
    expect(s.totals.kcal).toBe(200);
  });
  it('save as one-tap merges items', () => {
    const q = mealToQuickItem({ title: 'Breakfast', items: [
      { name: 'a', kcal: 100, proteinG: 20, fatG: 1, carbsG: 2, fibreG: 0, foodType: 'whey' },
      { name: 'b', kcal: 50.4, proteinG: 2, fatG: 1, carbsG: 9, fibreG: 1, foodType: 'plant' },
    ] }, 1);
    expect(q.item.kcal).toBe(150);
    expect(q.item.proteinG).toBe(22);
    expect(q.item.foodType).toBe('whey');
  });
});
