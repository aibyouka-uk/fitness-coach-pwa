import { Check, Coffee } from 'lucide-react';
import type { Meal, QuickItem, Supplement, SupplementLogEntry } from '../types';
import { Card, EmptyState, cx, useToast } from './ui';
import { useStore } from '../hooks/useData';
import { useApp } from '../state/AppContext';
import { deleteOne, getOne, newId, putOne } from '../db/db';
import { lastNDays } from '../lib/summary';
import { todayISO } from '../lib/dates';

/** Local wall-clock ISO datetime: now for today, 12:00 for a backdated day. */
export function mealTimeFor(date: string, now: Date = new Date()): string {
  if (date !== todayISO()) return date + 'T12:00:00';
  const p = (n: number) => String(n).padStart(2, '0');
  return date + 'T' + p(now.getHours()) + ':' + p(now.getMinutes()) + ':00';
}

export function coreSupplements(s: Supplement[]): Supplement[] {
  return s.filter((x) => x.active && !x.situational && !x.optional);
}

/** Days in the last 7 (ending today) on which every core supplement was ticked. */
export function supplementStreak(log: SupplementLogEntry[], supps: Supplement[], today: string): number {
  const core = coreSupplements(supps);
  if (core.length === 0) return 0;
  const by = new Map(log.map((l) => [l.date, new Set(l.taken)]));
  return lastNDays(today, 7).filter((d) => {
    const t = by.get(d);
    return !!t && core.every((c) => t.has(c.id));
  }).length;
}

export async function logQuickItem(q: QuickItem, date: string): Promise<Meal> {
  const meal: Meal = { id: newId('meal'), date, time: mealTimeFor(date), title: q.name, items: [{ ...q.item }], source: 'quick' };
  await putOne('meals', meal);
  return meal;
}

export function SupplementsChecklist({ today }: { today: string }) {
  const supps = useStore<Supplement>('supplements');
  const log = useStore<SupplementLogEntry>('supplementLog');
  const quick = useStore<QuickItem>('quickItems');
  const { bump } = useApp();
  const toast = useToast();
  const active = supps.data.filter((s) => s.active).sort((a, b) => a.order - b.order);
  const entry = log.data.find((l) => l.date === today);
  const taken = new Set(entry?.taken ?? []);
  const streak = supplementStreak(log.data, supps.data, today);
  const toggle = async (s: Supplement) => {
    // read-modify-write from the DB so two tabs ticking different items don't overwrite each other
    const cur = (await getOne<SupplementLogEntry>('supplementLog', today)) ?? { date: today, taken: [] };
    const set = new Set(cur.taken);
    const wasTaken = set.has(s.id);
    if (wasTaken) set.delete(s.id);
    else set.add(s.id);
    await putOne<SupplementLogEntry>('supplementLog', { date: today, taken: [...set] });
    bump();
    const q = s.quickItemId ? quick.data.find((x) => x.id === s.quickItemId) : undefined;
    if (!wasTaken && q) {
      toast.show('Also log ' + q.name + ' as food?', {
        label: 'Log it',
        onClick: async () => {
          const m = await logQuickItem(q, today);
          bump();
          toast.show('Logged ' + q.name, {
            label: 'Undo',
            onClick: async () => {
              await deleteOne('meals', m.id);
              bump();
            },
          });
        },
      });
    }
  };
  return (
    <Card title="Supplements" action={<span className="text-sm text-muted">{streak + '/7 days'}</span>}>
      {active.length === 0 ? (
        <EmptyState text="No supplements. Add them in Me." />
      ) : (
        <ul className="divide-y divide-line">
          {active.map((s) => {
            const on = taken.has(s.id);
            return (
              <li key={s.id}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => void toggle(s)} className="flex min-h-12 w-full items-center gap-3 text-left">
                  <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-md border', on ? 'border-accent bg-accent text-white' : 'border-line')}>{on && <Check size={16} aria-hidden="true" />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{s.name}</span>
                    <span className="block text-xs text-muted">{s.dose + (s.situational ? ' · situational' : s.optional ? ' · optional' : '')}</span>
                  </span>
                  {s.quickItemId && <Coffee size={16} className="text-muted" aria-label="Linked to a quick item" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
