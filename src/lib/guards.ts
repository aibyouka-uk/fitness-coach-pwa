import type {
  MealItem,
  ActivityKind,
  EquipmentDay,
  BarType,
} from '../types';

// AI Result Interfaces

export interface MealAI {
  title: string;
  items: MealItem[];
}

export interface MealParseResult {
  meals: MealAI[];
}

export interface FitbitAI {
  sourceId: string | null;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  title: string;
  kind: ActivityKind;
  durationMin: number;
  kcal: number;
  distanceKm: number | null;
  steps: number | null;
}

export interface FitbitParseResult {
  activities: FitbitAI[];
}

export interface ScaleAI {
  date: string; // YYYY-MM-DD
  weightKg: number;
  bodyFatPct: number | null;
  muscleKg: number | null;
  waterPct: number | null;
  visceralFat: number | null;
  boneKg: number | null;
}

export interface ScaleParseResult {
  readings: ScaleAI[];
}

export interface CardioParseResult {
  machine: string;
  durationMin: number;
  kcal: number;
  distanceKm: number | null;
}

export interface MachineAI {
  name: string;
  exerciseFamily: string;
  barType: BarType;
  muscleGroups: string[];
  days: EquipmentDay[];
}

export interface MachineIdResult {
  machines: MachineAI[];
}

export interface PlanExerciseAI {
  name: string;
  exerciseFamily: string;
  sets: number;
  repsMin: number;
  repsMax: number;
  weightKg: number | null;
  notes: string;
}

export interface WorkoutPlanResult {
  title: string;
  warmup: string;
  exercises: PlanExerciseAI[];
  notes: string;
}

export interface WeeklyReviewResult {
  summary: string;
  wins: string[];
  issues: string[];
  actions: string[];
}

// Coercion

export function coerceItem(item: MealItem): MealItem {
  return {
    name: String(item.name),
    kcal: Math.round(item.kcal * 10) / 10,
    proteinG: Math.round(item.proteinG * 10) / 10,
    fatG: Math.round(item.fatG * 10) / 10,
    carbsG: Math.round(item.carbsG * 10) / 10,
    fibreG: Math.round(item.fibreG * 10) / 10,
    foodType: item.foodType,
    milkMl: item.milkMl != null ? Math.round(item.milkMl) : undefined,
    caffeineMg:
      item.caffeineMg != null ? Math.round(item.caffeineMg) : undefined,
    alcoholUnits:
      item.alcoholUnits != null
        ? Math.round(item.alcoholUnits * 10) / 10
        : undefined,
    ultraProcessed: Boolean(item.ultraProcessed),
  };
}

// Guards

export function isMealItem(x: unknown): x is MealItem {
  if (typeof x !== 'object' || x === null) return false;

  const item = x as Record<string, unknown>;

  // Required fields
  if (typeof item.name !== 'string') return false;
  if (typeof item.kcal !== 'number' || !Number.isFinite(item.kcal)) return false;
  if (typeof item.proteinG !== 'number' || !Number.isFinite(item.proteinG)) return false;
  if (typeof item.fatG !== 'number' || !Number.isFinite(item.fatG)) return false;
  if (typeof item.carbsG !== 'number' || !Number.isFinite(item.carbsG)) return false;
  if (typeof item.fibreG !== 'number' || !Number.isFinite(item.fibreG)) return false;

  // Enum validation
  const validFoodTypes: string[] = [
    'whey',
    'dairy',
    'meat_fish_eggs',
    'collagen',
    'plant',
    'other',
  ];
  if (typeof item.foodType !== 'string' || !validFoodTypes.includes(item.foodType)) {
    return false;
  }

  // Value ranges
  if ((item.kcal as number) < 0 || (item.kcal as number) > 10000) return false;
  if ((item.proteinG as number) < 0) return false;
  if ((item.fatG as number) < 0) return false;
  if ((item.carbsG as number) < 0) return false;
  if ((item.fibreG as number) < 0) return false;

  // Optional fields
  if (
    item.milkMl != null &&
    (typeof item.milkMl !== 'number' || !Number.isFinite(item.milkMl) || (item.milkMl as number) < 0)
  ) {
    return false;
  }
  if (
    item.caffeineMg != null &&
    (typeof item.caffeineMg !== 'number' || !Number.isFinite(item.caffeineMg) || (item.caffeineMg as number) < 0)
  ) {
    return false;
  }
  if (
    item.alcoholUnits != null &&
    (typeof item.alcoholUnits !== 'number' || !Number.isFinite(item.alcoholUnits) || (item.alcoholUnits as number) < 0)
  ) {
    return false;
  }

  // ultraProcessed is optional boolean
  if (item.ultraProcessed != null && typeof item.ultraProcessed !== 'boolean') {
    return false;
  }

  return true;
}

export function isMealParseResult(x: unknown): x is MealParseResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (!Array.isArray(obj.meals)) return false;

  for (const meal of obj.meals) {
    if (
      typeof meal !== 'object' ||
      meal === null ||
      !isMealAI(meal)
    ) {
      return false;
    }
  }

  return true;
}

export function isMealAI(x: unknown): x is MealAI {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.title !== 'string') return false;
  if (!Array.isArray(obj.items)) return false;

  for (const item of obj.items) {
    if (!isMealItem(item)) return false;
  }

  return true;
}

export function isFitbitParseResult(x: unknown): x is FitbitParseResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (!Array.isArray(obj.activities)) return false;

  for (const activity of obj.activities) {
    if (!isFitbitAI(activity)) return false;
  }

  return true;
}

export function isFitbitAI(x: unknown): x is FitbitAI {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  // sourceId can be string or null
  if (obj.sourceId !== undefined && obj.sourceId !== null && typeof obj.sourceId !== 'string') {
    return false;
  }

  // date YYYY-MM-DD format check
  if (typeof obj.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(obj.date)) {
    return false;
  }

  // startTime HH:mm
  if (
    typeof obj.startTime !== 'string' ||
    !/^([01]\d|2[0-3]):([0-5]\d)$/.test(obj.startTime)
  ) {
    return false;
  }

  if (typeof obj.title !== 'string') return false;

  // kind enum
  const validKinds: string[] = [
    'gym',
    'pool',
    'cardio',
    'bike_long',
    'bike_training',
    'commute',
    'walk',
    'steps',
    'other',
  ];
  if (typeof obj.kind !== 'string' || !validKinds.includes(obj.kind)) {
    return false;
  }

  // durationMin
  if (typeof obj.durationMin !== 'number' || !Number.isInteger(obj.durationMin) || obj.durationMin < 0) return false;

  // kcal
  if (
    typeof obj.kcal !== 'number' ||
    !Number.isFinite(obj.kcal) ||
    obj.kcal < 0 ||
    obj.kcal > 2000
  ) {
    return false;
  }

  // distanceKm (nullable)
  if (
    obj.distanceKm !== undefined &&
    obj.distanceKm !== null &&
    (typeof obj.distanceKm !== 'number' || !Number.isFinite(obj.distanceKm) || obj.distanceKm < 0)
  ) {
    return false;
  }

  // steps (nullable)
  if (
    obj.steps !== undefined &&
    obj.steps !== null &&
    (typeof obj.steps !== 'number' || !Number.isInteger(obj.steps) || obj.steps < 0)
  ) {
    return false;
  }

  return true;
}

export function isScaleParseResult(x: unknown): x is ScaleParseResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (!Array.isArray(obj.readings)) return false;

  for (const reading of obj.readings) {
    if (!isScaleAI(reading)) return false;
  }

  return true;
}

export function isScaleAI(x: unknown): x is ScaleAI {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  // date YYYY-MM-DD
  if (
    typeof obj.date !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(obj.date)
  ) {
    return false;
  }

  // weightKg range 20..400
  if (typeof obj.weightKg !== 'number' || !Number.isFinite(obj.weightKg) || obj.weightKg < 20 || obj.weightKg > 400) {
    return false;
  }

  // bodyFatPct (nullable, 0..50)
  if (
    obj.bodyFatPct !== undefined &&
    obj.bodyFatPct !== null &&
    (typeof obj.bodyFatPct !== 'number' || !Number.isFinite(obj.bodyFatPct) ||
      obj.bodyFatPct < 0 ||
      obj.bodyFatPct > 50)
  ) {
    return false;
  }

  // muscleKg (nullable, >= 0)
  if (
    obj.muscleKg !== undefined &&
    obj.muscleKg !== null &&
    (typeof obj.muscleKg !== 'number' || !Number.isFinite(obj.muscleKg) || obj.muscleKg < 0)
  ) {
    return false;
  }

  // waterPct (nullable, 0..90)
  if (
    obj.waterPct !== undefined &&
    obj.waterPct !== null &&
    (typeof obj.waterPct !== 'number' || !Number.isFinite(obj.waterPct) ||
      obj.waterPct < 0 ||
      obj.waterPct > 90)
  ) {
    return false;
  }

  // visceralFat (nullable, 1..50)
  if (
    obj.visceralFat !== undefined &&
    obj.visceralFat !== null &&
    (typeof obj.visceralFat !== 'number' || !Number.isInteger(obj.visceralFat) ||
      obj.visceralFat < 1 ||
      obj.visceralFat > 50)
  ) {
    return false;
  }

  // boneKg (nullable, >= 0)
  if (
    obj.boneKg !== undefined &&
    obj.boneKg !== null &&
    (typeof obj.boneKg !== 'number' || !Number.isFinite(obj.boneKg) || obj.boneKg < 0)
  ) {
    return false;
  }

  return true;
}

export function isCardioParseResult(x: unknown): x is CardioParseResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.machine !== 'string') return false;

  if (typeof obj.durationMin !== 'number' || !Number.isInteger(obj.durationMin) || obj.durationMin < 0) return false;

  if (
    typeof obj.kcal !== 'number' ||
    !Number.isFinite(obj.kcal) ||
    obj.kcal < 0 ||
    obj.kcal > 2000
  ) {
    return false;
  }

  // distanceKm (nullable)
  if (
    obj.distanceKm !== undefined &&
    obj.distanceKm !== null &&
    (typeof obj.distanceKm !== 'number' || !Number.isFinite(obj.distanceKm) || obj.distanceKm < 0)
  ) {
    return false;
  }

  return true;
}

export function isMachineIdResult(x: unknown): x is MachineIdResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (!Array.isArray(obj.machines)) return false;

  for (const machine of obj.machines) {
    if (!isMachineAI(machine)) return false;
  }

  return true;
}

export function isMachineAI(x: unknown): x is MachineAI {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.name !== 'string') return false;
  if (typeof obj.exerciseFamily !== 'string') return false;

  // barType enum
  const validBarTypes: string[] = [
    'smith',
    'free',
    'machine',
    'dumbbell',
    'cable',
    'bodyweight',
  ];
  if (
    typeof obj.barType !== 'string' ||
    !validBarTypes.includes(obj.barType)
  ) {
    return false;
  }

  // muscleGroups array of strings
  if (!Array.isArray(obj.muscleGroups)) return false;
  for (const group of obj.muscleGroups) {
    if (typeof group !== 'string') return false;
  }

  // days array of EquipmentDay
  const validDays: string[] = ['A', 'B', 'C', 'Cardio'];
  if (!Array.isArray(obj.days)) return false;
  for (const day of obj.days) {
    if (typeof day !== 'string' || !validDays.includes(day)) return false;
  }

  return true;
}

export function isWorkoutPlanResult(x: unknown): x is WorkoutPlanResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.title !== 'string') return false;
  if (typeof obj.warmup !== 'string') return false;

  if (!Array.isArray(obj.exercises)) return false;
  for (const exercise of obj.exercises) {
    if (!isPlanExerciseAI(exercise)) return false;
  }

  if (typeof obj.notes !== 'string') return false;

  return true;
}

export function isPlanExerciseAI(x: unknown): x is PlanExerciseAI {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.name !== 'string') return false;
  if (typeof obj.exerciseFamily !== 'string') return false;

  // sets
  if (
    typeof obj.sets !== 'number' ||
    !Number.isInteger(obj.sets) ||
    obj.sets < 1 ||
    obj.sets > 50
  ) {
    return false;
  }

  // repsMin, repsMax
  if (
    typeof obj.repsMin !== 'number' ||
    !Number.isInteger(obj.repsMin) ||
    obj.repsMin < 1 ||
    obj.repsMin > 50
  ) {
    return false;
  }
  if (
    typeof obj.repsMax !== 'number' ||
    !Number.isInteger(obj.repsMax) ||
    obj.repsMax < (obj.repsMin as number) ||
    obj.repsMax > 50
  ) {
    return false;
  }

  // weightKg (nullable)
  if (
    obj.weightKg !== undefined &&
    obj.weightKg !== null &&
    (typeof obj.weightKg !== 'number' || !Number.isFinite(obj.weightKg) || obj.weightKg < 0 || obj.weightKg > 500)
  ) {
    return false;
  }

  if (typeof obj.notes !== 'string') return false;

  return true;
}

export function isWeeklyReviewResult(x: unknown): x is WeeklyReviewResult {
  if (typeof x !== 'object' || x === null) return false;

  const obj = x as Record<string, unknown>;

  if (typeof obj.summary !== 'string') return false;

  if (!Array.isArray(obj.wins)) return false;
  for (const win of obj.wins) {
    if (typeof win !== 'string') return false;
  }

  if (!Array.isArray(obj.issues)) return false;
  for (const issue of obj.issues) {
    if (typeof issue !== 'string') return false;
  }

  if (!Array.isArray(obj.actions)) return false;
  for (const action of obj.actions) {
    if (typeof action !== 'string') return false;
  }

  return true;
}

// Gemini OpenAPI schemas

export const MEAL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    meals: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          items: {
            type: 'ARRAY',
            items: {
              type: 'OBJECT',
              properties: {
                name: { type: 'STRING' },
                kcal: { type: 'NUMBER' },
                proteinG: { type: 'NUMBER' },
                fatG: { type: 'NUMBER' },
                carbsG: { type: 'NUMBER' },
                fibreG: { type: 'NUMBER' },
                foodType: {
                  type: 'STRING',
                  enum: [
                    'whey',
                    'dairy',
                    'meat_fish_eggs',
                    'collagen',
                    'plant',
                    'other',
                  ],
                },
                milkMl: { type: 'NUMBER', nullable: true },
                caffeineMg: { type: 'NUMBER', nullable: true },
                alcoholUnits: { type: 'NUMBER', nullable: true },
                ultraProcessed: { type: 'BOOLEAN' },
              },
              required: [
                'name',
                'kcal',
                'proteinG',
                'fatG',
                'carbsG',
                'fibreG',
                'foodType',
              ],
            },
          },
        },
        required: ['title', 'items'],
      },
    },
  },
  required: ['meals'],
};

export const FITBIT_SCHEMA = {
  type: 'OBJECT',
  properties: {
    activities: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          sourceId: { type: 'STRING', nullable: true },
          date: { type: 'STRING' }, // YYYY-MM-DD
          startTime: { type: 'STRING' }, // HH:mm
          title: { type: 'STRING' },
          kind: {
            type: 'STRING',
            enum: [
              'gym',
              'pool',
              'cardio',
              'bike_long',
              'bike_training',
              'commute',
              'walk',
              'steps',
              'other',
            ],
          },
          durationMin: { type: 'INTEGER' },
          kcal: { type: 'NUMBER' },
          distanceKm: { type: 'NUMBER', nullable: true },
          steps: { type: 'INTEGER', nullable: true },
        },
        required: [
          'date',
          'startTime',
          'title',
          'kind',
          'durationMin',
          'kcal',
        ],
      },
    },
  },
  required: ['activities'],
};

export const SCALE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    readings: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          date: { type: 'STRING' }, // YYYY-MM-DD
          weightKg: { type: 'NUMBER' },
          bodyFatPct: { type: 'NUMBER', nullable: true },
          muscleKg: { type: 'NUMBER', nullable: true },
          waterPct: { type: 'NUMBER', nullable: true },
          visceralFat: { type: 'INTEGER', nullable: true },
          boneKg: { type: 'NUMBER', nullable: true },
        },
        required: ['date', 'weightKg'],
      },
    },
  },
  required: ['readings'],
};

export const CARDIO_SCHEMA = {
  type: 'OBJECT',
  properties: {
    machine: { type: 'STRING' },
    durationMin: { type: 'INTEGER' },
    kcal: { type: 'NUMBER' },
    distanceKm: { type: 'NUMBER', nullable: true },
  },
  required: ['machine', 'durationMin', 'kcal'],
};

export const MACHINE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    machines: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          exerciseFamily: { type: 'STRING' },
          barType: {
            type: 'STRING',
            enum: [
              'smith',
              'free',
              'machine',
              'dumbbell',
              'cable',
              'bodyweight',
            ],
          },
          muscleGroups: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
          days: {
            type: 'ARRAY',
            items: {
              type: 'STRING',
              enum: ['A', 'B', 'C', 'Cardio'],
            },
          },
        },
        required: [
          'name',
          'exerciseFamily',
          'barType',
          'muscleGroups',
          'days',
        ],
      },
    },
  },
  required: ['machines'],
};

export const PLAN_SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    warmup: { type: 'STRING' },
    exercises: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          name: { type: 'STRING' },
          exerciseFamily: { type: 'STRING' },
          sets: { type: 'INTEGER', minimum: 1, maximum: 50 },
          repsMin: { type: 'INTEGER', minimum: 1, maximum: 50 },
          repsMax: { type: 'INTEGER', minimum: 1, maximum: 50 },
          weightKg: { type: 'NUMBER', nullable: true },
          notes: { type: 'STRING' },
        },
        required: [
          'name',
          'exerciseFamily',
          'sets',
          'repsMin',
          'repsMax',
          'notes',
        ],
      },
    },
    notes: { type: 'STRING' },
  },
  required: ['title', 'warmup', 'exercises', 'notes'],
};

export const REVIEW_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING' },
    wins: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    issues: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
    actions: {
      type: 'ARRAY',
      items: { type: 'STRING' },
    },
  },
  required: ['summary', 'wins', 'issues', 'actions'],
};
