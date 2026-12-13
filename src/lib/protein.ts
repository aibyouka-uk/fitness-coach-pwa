import type { Meal, MealItem } from '../types';
import type { FoodType } from '../types';

export const LEUCINE_FRACTION: Record<FoodType, number> = {
  whey: 0.11,
  dairy: 0.10,
  meat_fish_eggs: 0.08,
  collagen: 0.03,
  plant: 0.07,
  other: 0.06,
};

export function leucineG(item: Pick<MealItem, 'proteinG' | 'foodType'>): number {
  const fraction = LEUCINE_FRACTION[item.foodType] ?? LEUCINE_FRACTION.other;
  return item.proteinG * fraction;
}

export interface ProteinCluster {
  start: string; // ISO time HH:mm
  end: string;   // ISO time HH:mm
  proteinG: number;
  leucineG: number;
  mealIds: string[];
}

function parseTimeToMinutes(time: string): number {
  // Accept ISO datetimes ("2026-12-13T08:30" / with seconds/zone) or "HH:MM"
  if (time.includes('T')) {
    const t = Date.parse(time);
    if (Number.isFinite(t)) return Math.round(t / 60000);
  }
  const [h, m] = time.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToTime(minutes: number): string {
  const dayMin = ((minutes % 1440) + 1440) % 1440;
  if (minutes > 1440 * 365) {
    const d = new Date(minutes * 60000);
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  }
  const h = Math.floor(dayMin / 60);
  const m = dayMin % 60;
  return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
}

export function clusterProteinMeals(
  meals: Pick<Meal, 'id' | 'time' | 'items'>[]
): ProteinCluster[] {
  if (meals.length === 0) return [];

  const sorted = [...meals].sort((a, b) => {
    const aMin = parseTimeToMinutes(a.time);
    const bMin = parseTimeToMinutes(b.time);
    return aMin - bMin;
  });

  const clusters: ProteinCluster[] = [];
  let currentCluster:
    | { startMin: number; endMin: number; proteinG: number; leucineG: number; mealIds: string[] }
    | null = null;

  for (const meal of sorted) {
    const mealMin = parseTimeToMinutes(meal.time);
    if (!currentCluster) {
      currentCluster = {
        startMin: mealMin,
        endMin: mealMin,
        proteinG: 0,
        leucineG: 0,
        mealIds: [],
      };
    } else {
      const windowStart = currentCluster.startMin;
      const diff = mealMin - windowStart;
      if (diff > 60) {
        // Start new cluster
        clusters.push({
          start: minutesToTime(currentCluster.startMin),
          end: minutesToTime(currentCluster.endMin),
          proteinG: currentCluster.proteinG,
          leucineG: currentCluster.leucineG,
          mealIds: [...currentCluster.mealIds],
        });
        currentCluster = {
          startMin: mealMin,
          endMin: mealMin,
          proteinG: 0,
          leucineG: 0,
          mealIds: [],
        };
      } else {
        // Extend cluster
        if (mealMin > currentCluster.endMin) {
          currentCluster.endMin = mealMin;
        }
      }
    }

    for (const item of meal.items) {
      currentCluster!.proteinG += item.proteinG;
      currentCluster!.leucineG += leucineG(item);
    }
    currentCluster!.mealIds.push(meal.id);
  }

  if (currentCluster) {
    clusters.push({
      start: minutesToTime(currentCluster.startMin),
      end: minutesToTime(currentCluster.endMin),
      proteinG: currentCluster.proteinG,
      leucineG: currentCluster.leucineG,
      mealIds: [...currentCluster.mealIds],
    });
  }

  return clusters;
}

export interface QualifyingProteinMeal {
  count: number;
  target: number;
  clusters: (ProteinCluster & { qualifies: boolean })[];
}

export const MIN_LEUCINE_G = 2.5;
export const PROTEIN_MEAL_TARGET = 4;

export function qualifyingProteinMeals(
  meals: Pick<Meal, 'id' | 'time' | 'items'>[],
  trendKg: number
): QualifyingProteinMeal {
  const clusters = clusterProteinMeals(meals);
  const proteinTargetG = Math.max(0.4 * trendKg, 0);
  const qualifyingClusters = clusters.map((c) => ({
    ...c,
    qualifies:
      c.proteinG >= proteinTargetG && c.leucineG >= MIN_LEUCINE_G,
  }));

  const count = qualifyingClusters.filter((c) => c.qualifies).length;
  return {
    count,
    target: PROTEIN_MEAL_TARGET,
    clusters: qualifyingClusters,
  };
}
