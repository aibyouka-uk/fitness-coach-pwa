import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { FoodType, Meal, MealItem, QuickItem } from '../types';
import type { MealAI } from '../lib/guards';
import { Button, IconButton, NumberInput, Select, TextInput, Toggle, fmt } from '../components/ui';
import { sumItems } from '../lib/summary';
import { newId } from '../db/db';

export const FOOD_TYPES: { value: FoodType; label: string }[] = [
  { value: 'whey', label: 'Whey' },
  { value: 'dairy', label: 'Dairy' },
  { value: 'meat_fish_eggs', label: 'Meat / fish / eggs' },
  { value: 'collagen', label: 'Collagen' },
  { value: 'plant', label: 'Plant' },
  { value: 'other', label: 'Other' },
];

export const blankItem = (): MealItem => ({ name: '', kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, fibreG: 0, foodType: 'other' });

export function ItemEditor({ item, onChange, onRemove, full }: { item: MealItem; onChange: (i: MealItem) => void; onRemove?: () => void; full?: boolean }) {
  const num = (label: string, key: 'kcal' | 'proteinG' | 'fatG' | 'carbsG' | 'fibreG', suffix: string, max: number) => (
    <NumberInput label={label} suffix={suffix} value={item[key]} min={0} max={max} onChange={(v) => onChange({ ...item, [key]: v ?? 0 })} />
  );
  return (
    <div className="space-y-2 rounded-tile border border-line p-[10px]">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <TextInput label="Item" value={item.name} onChange={(name) => onChange({ ...item, name })} />
        </div>
        {onRemove && <IconButton label={'Remove ' + (item.name || 'item')} icon={<Trash2 size={18} />} onClick={onRemove} />}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {num('kcal', 'kcal', '', 5000)}
        {num('Protein', 'proteinG', 'g', 500)}
        {num('Fat', 'fatG', 'g', 500)}
        {num('Carbs', 'carbsG', 'g', 1000)}
        {num('Fibre', 'fibreG', 'g', 200)}
        <Select label="Type" value={item.foodType} options={FOOD_TYPES} onChange={(foodType) => onChange({ ...item, foodType })} />
      </div>
      {full && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <NumberInput label="Milk" suffix="ml" value={item.milkMl} min={0} max={3000} onChange={(v) => onChange({ ...item, milkMl: v ?? undefined })} />
            <NumberInput label="Caffeine" suffix="mg" value={item.caffeineMg} min={0} max={1000} onChange={(v) => onChange({ ...item, caffeineMg: v ?? undefined })} />
            <NumberInput label="Alcohol" suffix="u" value={item.alcoholUnits} min={0} max={50} onChange={(v) => onChange({ ...item, alcoholUnits: v ?? undefined })} />
          </div>
          <Toggle label="Ultra-processed" checked={!!item.ultraProcessed} onChange={(ultraProcessed) => onChange({ ...item, ultraProcessed })} />
        </>
      )}
    </div>
  );
}

export function ItemsEditor({ items, onChange }: { items: MealItem[]; onChange: (i: MealItem[]) => void }) {
  const t = sumItems(items);
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <ItemEditor key={i} item={it} full onChange={(n) => onChange(items.map((x, j) => (j === i ? n : x)))} onRemove={() => onChange(items.filter((_, j) => j !== i))} />
      ))}
      <Button small icon={<Plus size={16} aria-hidden="true" />} onClick={() => onChange([...items, blankItem()])}>
        Add item
      </Button>
      <p className="text-sm text-muted">{'Total ' + fmt(t.kcal) + ' kcal · P ' + fmt(t.proteinG) + ' g · F ' + fmt(t.fatG) + ' g · C ' + fmt(t.carbsG) + ' g'}</p>
    </div>
  );
}

export function MealsPreview({ meals, onChange }: { meals: MealAI[]; onChange: (m: MealAI[]) => void }) {
  return (
    <div className="space-y-3">
      {meals.map((m, i) => (
        <div key={i} className="space-y-2 rounded-tile bg-accent-soft p-[10px]">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <TextInput label="Meal" value={m.title} onChange={(title) => onChange(meals.map((x, j) => (j === i ? { ...x, title } : x)))} />
            </div>
            <IconButton label={'Remove meal ' + m.title} icon={<Trash2 size={18} />} onClick={() => onChange(meals.filter((_, j) => j !== i))} />
          </div>
          <ItemsEditor items={m.items} onChange={(items) => onChange(meals.map((x, j) => (j === i ? { ...x, items } : x)))} />
        </div>
      ))}
    </div>
  );
}

/** Merge a meal's items into one item for a one-tap quick item. */
export function mealToQuickItem(meal: Pick<Meal, 'title' | 'items'>, order: number): QuickItem {
  const t = sumItems(meal.items);
  const r1 = (n: number) => Math.round(n * 10) / 10;
  const byType = new Map<FoodType, number>();
  for (const i of meal.items) byType.set(i.foodType, (byType.get(i.foodType) ?? 0) + i.proteinG);
  const foodType = [...byType.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'other';
  return {
    id: newId('qi'),
    name: meal.title.slice(0, 60),
    order,
    item: {
      name: meal.title.slice(0, 60),
      kcal: Math.round(t.kcal),
      proteinG: r1(t.proteinG),
      fatG: r1(t.fatG),
      carbsG: r1(t.carbsG),
      fibreG: r1(t.fibreG),
      foodType,
      milkMl: t.milkMl || undefined,
      caffeineMg: t.caffeineMg || undefined,
      alcoholUnits: t.alcoholUnits ? r1(t.alcoholUnits) : undefined,
      ultraProcessed: t.ultraProcessed > 0,
    },
  };
}

export function useItemsState(initial: MealItem[]) {
  return useState<MealItem[]>(initial);
}
