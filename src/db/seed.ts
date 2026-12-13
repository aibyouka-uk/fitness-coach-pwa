import type { QuickItem, MealItem, Supplement , Profile, Sex} from '../types';

export const SEED_QUICK_ITEMS: QuickItem[] = [
  {
    id: 'qi-cappuccino-skim',
    name: 'Cappuccino skimmed',
    order: 1,
    item: {
      name: 'Cappuccino skimmed',
      kcal: 70,
      proteinG: 7,
      fatG: 2,
      carbsG: 6,
      fibreG: 0,
      foodType: 'dairy',
      milkMl: 200,
      caffeineMg: 75,
    },
  },
  {
    id: 'qi-latte-skim',
    name: 'Latte skimmed',
    order: 2,
    item: {
      name: 'Latte skimmed',
      kcal: 90,
      proteinG: 8,
      fatG: 3,
      carbsG: 8,
      fibreG: 0,
      foodType: 'dairy',
      milkMl: 250,
      caffeineMg: 75,
    },
  },
  {
    id: 'qi-latte-whole',
    name: 'Latte whole milk',
    order: 3,
    item: {
      name: 'Latte whole milk',
      kcal: 120,
      proteinG: 8,
      fatG: 6,
      carbsG: 9,
      fibreG: 0,
      foodType: 'dairy',
      milkMl: 250,
      caffeineMg: 75,
    },
  },
  {
    id: 'qi-americano-black',
    name: 'Americano/black coffee',
    order: 4,
    item: {
      name: 'Americano/black coffee',
      kcal: 5,
      proteinG: 0,
      fatG: 0,
      carbsG: 1,
      fibreG: 0,
      foodType: 'other',
      caffeineMg: 75,
    },
  },
  {
    id: 'qi-collagen-coffee',
    name: 'Collagen coffee YourBrew Strength One 22g',
    order: 5,
    item: {
      name: 'Collagen coffee YourBrew Strength One 22g',
      kcal: 70,
      proteinG: 17,
      fatG: 0,
      carbsG: 2,
      fibreG: 0,
      foodType: 'collagen',
      caffeineMg: 65,
    },
  },
  {
    id: 'qi-whey-30g',
    name: 'Whey isolate 30g in water',
    order: 6,
    item: {
      name: 'Whey isolate 30g in water',
      kcal: 110,
      proteinG: 25,
      fatG: 1,
      carbsG: 2,
      fibreG: 0,
      foodType: 'whey',
    },
  },
  {
    id: 'qi-protein-shake',
    name: 'Protein shake',
    order: 7,
    item: {
      name: 'Protein shake',
      kcal: 130,
      proteinG: 24,
      fatG: 2,
      carbsG: 3,
      fibreG: 0,
      foodType: 'whey',
    },
  },
  {
    id: 'qi-kefir-250ml',
    name: 'Kefir 250ml',
    order: 8,
    item: {
      name: 'Kefir 250ml',
      kcal: 130,
      proteinG: 7,
      fatG: 4,
      carbsG: 12,
      fibreG: 0,
      foodType: 'dairy',
      milkMl: 250,
    },
  },
  {
    id: 'qi-whole-milk-100ml',
    name: 'Whole milk 100ml',
    order: 9,
    item: {
      name: 'Whole milk 100ml',
      kcal: 65,
      proteinG: 3,
      fatG: 4,
      carbsG: 5,
      fibreG: 0,
      foodType: 'dairy',
      milkMl: 100,
    },
  },
  {
    id: 'qi-huel-black-90g',
    name: 'Huel Black Banana 90g',
    order: 10,
    item: {
      name: 'Huel Black Banana 90g',
      kcal: 400,
      proteinG: 40,
      fatG: 17,
      carbsG: 19,
      fibreG: 8.2,
      foodType: 'plant',
      ultraProcessed: true,
    },
  },
  {
    id: 'qi-huel-black-rtd-500ml',
    name: 'Huel Black RTD 500ml',
    order: 11,
    item: {
      name: 'Huel Black RTD 500ml',
      kcal: 420,
      proteinG: 40,
      fatG: 18,
      carbsG: 36,
      fibreG: 7,
      foodType: 'plant',
      ultraProcessed: true,
    },
  },
  {
    id: 'qi-beer-1pint',
    name: 'Beer 1 pint (568ml)',
    order: 12,
    item: {
      name: 'Beer 1 pint (568ml)',
      kcal: 230,
      proteinG: 2,
      fatG: 0,
      carbsG: 24,
      fibreG: 0,
      foodType: 'other',
      alcoholUnits: 2.3,
    },
  },
  {
    id: 'qi-wine-175ml',
    name: 'Wine 175ml',
    order: 13,
    item: {
      name: 'Wine 175ml',
      kcal: 140,
      proteinG: 0,
      fatG: 0,
      carbsG: 4,
      fibreG: 0,
      foodType: 'other',
      alcoholUnits: 2.1,
    },
  },
];

export const SEED_SUPPLEMENTS: Supplement[] = [
  {
    id: 'sup-creatine',
    name: 'Creatine monohydrate',
    dose: '5g',
    situational: false,
    optional: false,
    active: true,
    order: 1,
  },
  {
    id: 'sup-d3-k2',
    name: 'Vitamin D3+K2',
    dose: '2000IU/100mcg',
    situational: false,
    optional: false,
    active: true,
    order: 2,
  },
  {
    id: 'sup-magnesium',
    name: 'Magnesium glycinate',
    dose: '400mg',
    situational: false,
    optional: false,
    active: true,
    order: 3,
  },
  {
    id: 'sup-turmeric',
    name: 'Turmeric',
    dose: '500mg',
    situational: false,
    optional: false,
    active: true,
    order: 4,
  },
  {
    id: 'sup-whey-situational',
    name: 'Whey isolate situational',
    dose: '30g',
    situational: true,
    optional: false,
    quickItemId: 'qi-whey-30g',
    active: true,
    order: 5,
  },
  {
    id: 'sup-electrolytes',
    name: 'Electrolytes situational',
    dose: '1 serving',
    situational: true,
    optional: false,
    active: true,
    order: 6,
  },
  {
    id: 'sup-omega3',
    name: 'Omega-3 optional',
    dose: '2g EPA/DHA',
    situational: false,
    optional: true,
    active: true,
    order: 7,
  },
  {
    id: 'sup-collagen-coffee',
    name: 'Collagen coffee',
    dose: '22g',
    situational: true,
    optional: false,
    quickItemId: 'qi-collagen-coffee',
    active: true,
    order: 8,
  },
];

export function defaultKcalFloor(sex: 'male' | 'female'): number {
  return sex === 'male' ? 1600 : 1300;
}

export const DEFAULT_MODELS = { vision: 'gemini-3.5-flash-lite', coach: 'gemini-3.8-flash' } as const;

export const DEFAULT_PROFILE: Profile = {
  id: 'me',
  name: '',
  sex: 'male',
  dob: '',
  heightCm: 0,
  startWeightKg: 0,
  jobType: 'light',
  activityMultiplier: 1.35,
  dailySteps: 8000,
  regularWalks: false,
  bikeCommute: false,
  sleepHours: 7,
  alcoholUnitsPerWeek: 0,
  mealsPerDay: 3,
  usualBreakfast: '',
  goalType: 'lose',
  startDate: '',
  targetWeightKg: 0,
  targetDate: '',
  milestone2TargetKg: null,
  milestone2Date: null,
  postMilestoneRateKgPerWeek: 0.3,
  trainingDaysPerWeek: 4,
  preferredDays: [0, 2, 4, 5],
  weeklyTemplate: {
    0: { type: 'gymA' },
    1: null,
    2: { type: 'gymB', alt: 'pool' },
    3: null,
    4: { type: 'gymC' },
    5: { type: 'bike_long' },
    6: { type: 'pool' },
  },
  sessionMinutes: 60,
  split: 'abc',
  equipmentMode: 'gym',
  otherActivities: [],
  injuries: '',
  foodTracking: true,
  kcalBudgetOverride: null,
  proteinTargetG: 0,
  milkLimitMl: 400,
  caffeineLimitMg: 400,
  fatPctOfKcal: 27,
  maxDeficitKcal: 900,
  kcalFloor: 1600,
  trainingKcalCreditPct: 50,
  useCalibratedMaintenance: false,
  apiKey: '',
  models: { ...DEFAULT_MODELS },
  theme: 'system',
  onboardingStep: 0,
  onboardingComplete: false,
  lastBackupAt: null,
  backupSnoozeUntil: null,
};

/** Merge a stored (possibly older/partial) profile over the defaults. */
export function normalizeProfile(stored: Partial<Profile> | undefined | null): Profile {
  const src = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>;
  const clean: Record<string, unknown> = {};
  const def = DEFAULT_PROFILE as unknown as Record<string, unknown>;
  const NULLABLE = new Set(['milestone2TargetKg', 'milestone2Date', 'kcalBudgetOverride', 'lastBackupAt', 'backupSnoozeUntil']);
  // type-check every field against the default so corrupted or hostile imports can't crash the UI
  for (const k of Object.keys(def)) {
    if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
    const v = src[k];
    const d = def[k];
    if (v === null) {
      if (NULLABLE.has(k)) clean[k] = null;
      continue;
    }
    if (NULLABLE.has(k) && (typeof v === 'number' ? Number.isFinite(v) : typeof v === 'string')) clean[k] = v;
    else if (Array.isArray(d)) {
      if (Array.isArray(v)) clean[k] = v.filter((x) => typeof x === typeof (d[0] ?? x));
    } else if (typeof d === 'number') {
      if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
    } else if (typeof d === 'object' && d !== null) {
      if (typeof v === 'object' && !Array.isArray(v)) clean[k] = v;
    } else if (typeof v === typeof d) clean[k] = v;
  }
  const p = { ...DEFAULT_PROFILE, ...clean } as Profile;
  p.id = 'me';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(p.startDate)) {
    const n = new Date();
    p.startDate = n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0');
  }
  if (!['system', 'light', 'dark'].includes(p.theme)) p.theme = 'system';
  if (!['male', 'female'].includes(p.sex)) p.sex = 'male';
  const m = (clean.models ?? {}) as Record<string, unknown>;
  p.models = { vision: typeof m.vision === 'string' && m.vision ? m.vision : DEFAULT_MODELS.vision, coach: typeof m.coach === 'string' && m.coach ? m.coach : DEFAULT_MODELS.coach };
  if (!p.models.vision) p.models.vision = DEFAULT_MODELS.vision;
  if (!p.models.coach) p.models.coach = DEFAULT_MODELS.coach;
  p.weeklyTemplate = { ...((clean.weeklyTemplate as Profile['weeklyTemplate']) || DEFAULT_PROFILE.weeklyTemplate) };
  return p;
}
