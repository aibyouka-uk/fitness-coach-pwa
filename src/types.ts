export type Sex = 'male' | 'female';

export type JobType = 'desk' | 'light' | 'active' | 'very_active';

export type GoalType = 'lose' | 'maintain' | 'gain';

export type SessionType =
  | 'gymA'
  | 'gymB'
  | 'gymC'
  | 'gym'
  | 'pool'
  | 'bike_long'
  | 'bike_training'
  | 'cardio'
  | 'rest';

export interface PlannedSession {
  type: SessionType;
  alt?: SessionType;
  note?: string;
}

export type WeekTemplate = Record<number, PlannedSession | null>;

export interface DayPlan {
  dayIndex: number;
  date: string;
  session: PlannedSession | null;
  completed: boolean;
  movedFrom?: number;
}

export interface WeekPlan {
  weekStartDate: string;
  days: DayPlan[];
  noPool: boolean;
}

export type FoodType =
  | 'whey'
  | 'dairy'
  | 'meat_fish_eggs'
  | 'collagen'
  | 'plant'
  | 'other';

export interface MealItem {
  name: string;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  fibreG: number;
  foodType: FoodType;
  milkMl?: number;
  caffeineMg?: number;
  alcoholUnits?: number;
  ultraProcessed?: boolean;
}

export interface Meal {
  id: string;
  date: string;
  time: string; // ISO datetime
  title: string;
  items: MealItem[];
  photoThumb?: string;
  source: 'photo' | 'text' | 'manual' | 'quick';
}

export interface QuickItem {
  id: string;
  name: string;
  order: number;
  item: MealItem;
}

export interface Supplement {
  id: string;
  name: string;
  dose: string;
  situational: boolean;
  optional: boolean;
  quickItemId?: string;
  active: boolean;
  order: number;
}

export interface SupplementLogEntry {
  date: string;
  taken: string[];
}

export type ActivityKind =
  | 'gym'
  | 'pool'
  | 'cardio'
  | 'bike_long'
  | 'bike_training'
  | 'commute'
  | 'walk'
  | 'steps'
  | 'other';

export interface Activity {
  id: string;
  sourceId?: string;
  source: 'fitbit' | 'app' | 'manual';
  kind: ActivityKind;
  title: string;
  date: string;
  start: string; // ISO datetime
  durationMin: number;
  kcal: number;
  distanceKm?: number;
  steps?: number;
  linkedWorkoutId?: string;
}

export type BarType =
  | 'smith'
  | 'free'
  | 'machine'
  | 'dumbbell'
  | 'cable'
  | 'bodyweight';

export interface SetEntry {
  weightKg: number;
  reps: number;
  warmup: boolean;
}

export interface ExerciseLog {
  exerciseFamily: string;
  name?: string;
  equipmentId?: string;
  barType: BarType;
  sets: SetEntry[];
  repsMin?: number;
  repsMax?: number;
  savedAt?: string;
}

export interface CardioLog {
  machine: string;
  durationMin: number;
  kcal: number;
  distanceKm?: number;
  photoThumb?: string;
}

export interface Workout {
  id: string;
  date: string;
  startedAt: string; // ISO datetime
  endedAt: string | null;
  gymDay: 'A' | 'B' | 'C' | null;
  title: string;
  exercises: ExerciseLog[];
  cardio: CardioLog[];
  notes: string;
}

export type EquipmentDay = 'A' | 'B' | 'C' | 'Cardio';

export interface Equipment {
  id: string;
  name: string;
  exerciseFamily: string;
  barType: BarType;
  muscleGroups: string[];
  days: EquipmentDay[];
  photoThumb?: string;
  notes?: string;
}

export interface LiftPoint {
  date: string;
  est1RM: number;
  topWeightKg: number;
  topReps: number;
}

export interface LiftRecord {
  exerciseFamily: string;
  history: LiftPoint[];
}

export interface DraftSession {
  id: 'current';
  workout: Workout;
  restEndsAt: number | null;
  restDurationSec: number;
  updatedAt: string;
}

export type AIQueueKind =
  | 'mealPhotos'
  | 'mealText'
  | 'splitMeal'
  | 'fitbit'
  | 'scale'
  | 'cardio'
  | 'machines'
  | 'buildSession'
  | 'weeklyReview';

export interface AIQueueItem {
  id: string;
  kind: AIQueueKind;
  createdAt: number;
  images: string[];
  context: Record<string, unknown>;
  status: 'pending' | 'processing' | 'done' | 'failed' | 'consumed';
  error?: string;
  result?: unknown;
}

export interface SettingsMeta {
  key: string;
  value: unknown;
}

export interface BackupFile {
  schemaVersion: number;
  exportedAt: string;
  data: Record<string, unknown[]>;
}

export interface WeightEntry {
  date: string;
  kg: number;
  bodyFatPct?: number;
  muscleKg?: number;
  waterPct?: number;
  visceralFat?: number;
  boneKg?: number;
  source: 'manual' | 'scale' | 'import';
}

export interface Measurement {
  date: string;
  waistCm: number;
  hipCm?: number;
  chestCm?: number;
  notes?: string;
}

export interface Profile {
  id: 'me';
  name: string;
  sex: Sex;
  dob: string; // YYYY-MM-DD
  heightCm: number;
  startWeightKg: number;
  jobType: JobType;
  activityMultiplier: number;
  dailySteps: number;
  regularWalks: boolean;
  bikeCommute: boolean;
  sleepHours: number;
  alcoholUnitsPerWeek: number;
  mealsPerDay: number;
  usualBreakfast: string;
  goalType: GoalType;
  startDate: string; // YYYY-MM-DD
  targetWeightKg: number;
  targetDate: string; // YYYY-MM-DD
  milestone2TargetKg: number | null;
  milestone2Date: string | null;
  postMilestoneRateKgPerWeek: number;
  trainingDaysPerWeek: number;
  preferredDays: number[];
  weeklyTemplate: WeekTemplate;
  sessionMinutes: number;
  split: 'fullbody' | 'abc';
  equipmentMode: 'gym' | 'home' | 'mixed';
  otherActivities: string[];
  injuries: string;
  foodTracking: boolean;
  kcalBudgetOverride: number | null;
  proteinTargetG: number;
  milkLimitMl: number;
  caffeineLimitMg: number;
  fatPctOfKcal: number;
  maxDeficitKcal: number;
  kcalFloor: number;
  trainingKcalCreditPct: number;
  useCalibratedMaintenance: boolean;
  apiKey: string;
  models: { vision: string; coach: string };
  theme: 'system' | 'light' | 'dark';
  onboardingStep: number;
  onboardingComplete: boolean;
  lastBackupAt: string | null;
  backupSnoozeUntil: string | null;
}

export const SESSION_TYPES = [
  'gymA',
  'gymB',
  'gymC',
  'gym',
  'pool',
  'bike_long',
  'bike_training',
  'cardio',
  'rest',
] as const;

export const EQUIPMENT_DAYS: EquipmentDay[] = ['A', 'B', 'C', 'Cardio'];

export const BAR_TYPES: BarType[] = [
  'smith',
  'free',
  'machine',
  'dumbbell',
  'cable',
  'bodyweight',
];

export const AI_QUEUE_KINDS: AIQueueKind[] = [
  'mealPhotos',
  'mealText',
  'splitMeal',
  'fitbit',
  'scale',
  'cardio',
  'machines',
  'buildSession',
  'weeklyReview',
];
