import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Pencil, Plus, Scissors, Star, Trash2 } from 'lucide-react';
import type { Activity, Meal, MealItem, QuickItem, WeightEntry } from '../types';
import type { MealAI } from '../lib/guards';
import { isMealParseResult } from '../lib/guards';
import { Banner, Button, Card, ConfirmDialog, EmptyState, ErrorText, IconButton, ProgressBar, Segmented, Sheet, Spinner, TextArea, TextInput, Tile, Tiles, fmt, useToast } from '../components/ui';
import { PhotoImport, QueuedItems, errorMessage } from '../components/Importers';
import { ItemEditor, ItemsEditor, MealsPreview, blankItem, mealToQuickItem } from './MealParts';
import { logQuickItem, mealTimeFor } from '../components/SupplementsChecklist';
import { useApp } from '../state/AppContext';
import { useStore, useToday } from '../hooks/useData';
import { BATCH_MAX_EDGE, MAX_ONE_MEAL_PHOTOS, MAX_SEPARATE_MEAL_PHOTOS } from '../lib/image';
import { estimateMealItem, parseMealPhotos, parseMealText, splitMeal } from '../lib/gemini';
import { enqueueAI, isNetworkError, markConsumed } from '../lib/aiQueue';
import { caffeineAfterCutoff, lastNDays, sumItems, sumMeals, summarizeDay } from '../lib/summary';
import { formatShort } from '../lib/dates';
import { deleteOne, getOne, newId, putMany, putOne } from '../db/db';

const r1 = (n: number) => Math.round(n * 10) / 10;

async function saveMeals(meals: MealAI[], date: string, source: Meal['source'], thumbs: string[]): Promise<string> {
  const time = mealTimeFor(date);
  const rows: Meal[] = meals
    .filter((m) => m.items.length > 0)
    .map((m, i) => ({
      id: newId('meal'),
      date,
      time,
      title: m.title.trim() || 'Meal',
      items: m.items.map((it) => ({ ...it, name: it.name.trim() || 'Item' })),
      source,
      photoThumb: thumbs.length === meals.length ? thumbs[i] : thumbs.length > 0 && meals.length === 1 ? thumbs[0] : undefined,
    }));
  await putMany('meals', rows);
  return 'Saved ' + rows.length + ' meal' + (rows.length === 1 ? '' : 's');
}

function PhotoAdd({ date }: { date: string }) {
  const [mode, setMode] = useState<'separate' | 'one'>('separate');
  return (
    <PhotoImport<MealAI>
      key={mode}
      kind="mealPhotos"
      title="Photo"
      bare
      context={{ mode }}
      max={mode === 'one' ? MAX_ONE_MEAL_PHOTOS : MAX_SEPARATE_MEAL_PHOTOS}
      maxEdge={BATCH_MAX_EDGE}
      chunkSize={4}
      extra={
        <Segmented
          label="Photo mode"
          value={mode}
          options={[
            { value: 'separate', label: 'Each photo a meal (8)' },
            { value: 'one', label: 'All one meal (4)' },
          ]}
          onChange={setMode}
        />
      }
      call={async (p, imgs) => (await parseMealPhotos(p, imgs, mode)).meals}
      fromResult={(r) => (isMealParseResult(r) ? r.meals : null)}
      renderPreview={(meals, set) => <MealsPreview meals={meals} onChange={set} />}
      onSave={(meals, thumbs) => saveMeals(meals, date, 'photo', thumbs)}
    />
  );
}

function TextAdd({ date }: { date: string }) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [meals, setMeals] = useState<MealAI[] | null>(null);
  const [qid, setQid] = useState<string | null>(null);
  const run = async () => {
    setErr('');
    const t = text.trim();
    if (!t) return;
    if (!online) {
      await enqueueAI('mealText', [], { text: t });
      bump();
      setText('');
      toast.show('Saved. Waiting for signal');
      return;
    }
    if (!profile.apiKey) return setErr('Add your Gemini API key in Me first, or use Manual.');
    setBusy(true);
    try {
      setMeals((await parseMealText(profile, t)).meals);
    } catch (e) {
      if (isNetworkError(e)) {
        await enqueueAI('mealText', [], { text: t });
        bump();
        setText('');
        toast.show('Saved. Waiting for signal');
      } else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (meals)
    return (
      <div className="space-y-[10px]">
        <MealsPreview meals={meals} onChange={setMeals} />
        <div className="grid grid-cols-2 gap-[10px]">
          <Button onClick={() => { setMeals(null); setQid(null); }}>Discard</Button>
          <Button
            variant="primary"
            disabled={meals.length === 0}
            onClick={async () => {
              const msg = await saveMeals(meals, date, 'text', []);
              if (qid) await markConsumed(qid);
              bump();
              toast.show(msg);
              setMeals(null);
              setQid(null);
              setText('');
            }}
          >
            Save
          </Button>
        </div>
      </div>
    );
  return (
    <div className="space-y-[10px]">
      <TextArea label="Describe what you ate" value={text} onChange={setText} placeholder="e.g. 2 eggs on sourdough, flat white with skimmed milk" />
      <Button variant="primary" disabled={!text.trim() || busy} onClick={() => void run()}>
        {busy ? 'Reading…' : 'Estimate'}
      </Button>
      {busy && <Spinner label="Reading…" />}
      <ErrorText>{err}</ErrorText>
      <QueuedItems<MealAI> kind="mealText" fromResult={(r) => (isMealParseResult(r) ? r.meals : null)} onReview={(m, id) => { setMeals(m); setQid(id); }} />
    </div>
  );
}

function ManualAdd({ date }: { date: string }) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [item, setItem] = useState<MealItem>(blankItem());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const valid = item.name.trim().length > 0;
  return (
    <div className="space-y-[10px]">
      <TextInput label="Meal title (optional)" value={title} onChange={setTitle} />
      <ItemEditor item={item} onChange={setItem} full />
      <Button
        disabled={!valid || busy || !online || !profile.apiKey}
        onClick={async () => {
          setBusy(true);
          setErr('');
          try {
            const est = await estimateMealItem(profile, item);
            // only fill blanks (zeros); keep what the user typed
            setItem((cur) => ({
              ...cur,
              kcal: cur.kcal || est.kcal,
              proteinG: cur.proteinG || est.proteinG,
              fatG: cur.fatG || est.fatG,
              carbsG: cur.carbsG || est.carbsG,
              fibreG: cur.fibreG || est.fibreG,
              foodType: cur.foodType === 'other' ? est.foodType : cur.foodType,
              milkMl: cur.milkMl ?? est.milkMl,
              caffeineMg: cur.caffeineMg ?? est.caffeineMg,
              alcoholUnits: cur.alcoholUnits ?? est.alcoholUnits,
            }));
          } catch (e) {
            setErr(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Estimating…' : !online ? 'AI estimate (offline)' : !profile.apiKey ? 'AI estimate (needs API key)' : 'AI: fill blank values'}
      </Button>
      <ErrorText>{err}</ErrorText>
      <Button
        variant="primary"
        disabled={!valid}
        onClick={async () => {
          await saveMeals([{ title: title.trim() || item.name, items: [item] }], date, 'manual', []);
          bump();
          toast.show('Meal saved');
          setItem(blankItem());
          setTitle('');
        }}
      >
        Save meal
      </Button>
    </div>
  );
}

function QuickAdd({ date, manageOnly }: { date: string; manageOnly?: boolean }) {
  const { bump } = useApp();
  const toast = useToast();
  const { data } = useStore<QuickItem>('quickItems');
  const [editing, setEditing] = useState<QuickItem | null>(null);
  const [manageState, setManage] = useState(false);
  const manage = manageOnly || manageState;
  const list = [...data].sort((a, b) => a.order - b.order);
  const move = async (i: number, d: -1 | 1) => {
    const a = list[i];
    const b = list[i + d];
    if (!a || !b) return;
    await putMany('quickItems', [{ ...a, order: b.order }, { ...b, order: a.order }]);
    bump();
  };
  return (
    <div className="space-y-[10px]">
      {list.length === 0 && <EmptyState text="No one-tap items yet." />}
      <ul className="space-y-2">
        {list.map((q, i) => (
          <li key={q.id} className="flex items-center gap-1">
            <button
              type="button"
              disabled={manage}
              className="flex min-h-12 min-w-0 flex-1 items-center justify-between gap-2 rounded-tile border border-line px-3 text-left disabled:opacity-60"
              onClick={async () => {
                const m = await logQuickItem(q, date);
                bump();
                toast.show('Logged ' + q.name, { label: 'Undo', onClick: async () => { await deleteOne('meals', m.id); bump(); } });
              }}
            >
              <span className="min-w-0 truncate">{q.name}</span>
              <span className="shrink-0 text-sm text-muted">{fmt(q.item.kcal) + ' kcal · ' + fmt(q.item.proteinG) + ' g P'}</span>
            </button>
            {manage && (
              <>
                <IconButton label={'Move ' + q.name + ' up'} icon={<ArrowUp size={16} />} disabled={i === 0} onClick={() => void move(i, -1)} />
                <IconButton label={'Move ' + q.name + ' down'} icon={<ArrowDown size={16} />} disabled={i === list.length - 1} onClick={() => void move(i, 1)} />
                <IconButton label={'Edit ' + q.name} icon={<Pencil size={16} />} onClick={() => setEditing(q)} />
                <IconButton
                  label={'Delete ' + q.name}
                  icon={<Trash2 size={16} />}
                  onClick={async () => {
                    await deleteOne('quickItems', q.id);
                    bump();
                    toast.show('Deleted ' + q.name, { label: 'Undo', onClick: async () => { await putOne('quickItems', q); bump(); } });
                  }}
                />
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="grid grid-cols-2 gap-[10px]">
        {manageOnly ? <span /> : <Button onClick={() => setManage((m) => !m)}>{manage ? 'Done' : 'Edit list'}</Button>}
        <Button icon={<Plus size={16} aria-hidden="true" />} onClick={() => setEditing({ id: newId('qi'), name: '', order: (list.at(-1)?.order ?? 0) + 1, item: blankItem() })}>
          New item
        </Button>
      </div>
      <Sheet open={!!editing} onClose={() => setEditing(null)} title="One-tap item">
        {editing && (
          <>
            <ItemEditor item={editing.item} full onChange={(item) => setEditing({ ...editing, item, name: item.name })} />
            <Button
              variant="primary"
              disabled={!editing.item.name.trim()}
              onClick={async () => {
                await putOne('quickItems', { ...editing, name: editing.item.name.trim() });
                bump();
                setEditing(null);
              }}
            >
              Save
            </Button>
          </>
        )}
      </Sheet>
    </div>
  );
}

export function QuickItemsManager() {
  return <QuickAdd date="" manageOnly />;
}

function MealCard({ meal }: { meal: Meal }) {
  const { profile, online, bump } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<Meal | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [split, setSplit] = useState<MealAI[] | null>(null);
  const [busy, setBusy] = useState(false);
  const t = sumItems(meal.items);
  const time = meal.time.slice(11, 16);
  const doSplit = async () => {
    if (!online) {
      await enqueueAI('splitMeal', [], { title: meal.title, items: meal.items, mealId: meal.id });
      bump();
      toast.show('Saved. Waiting for signal');
      return;
    }
    if (!profile.apiKey) return toast.show('Add your Gemini API key in Me first');
    setBusy(true);
    try {
      setSplit((await splitMeal(profile, meal)).meals);
    } catch (e) {
      toast.show(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="rounded-tile border border-line">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-12 w-full items-center gap-3 p-[10px] text-left">
        {meal.photoThumb && <img src={meal.photoThumb} alt="" className="h-10 w-10 rounded-md object-cover" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{meal.title}</span>
          <span className="block text-xs text-muted">{time + ' · ' + meal.items.length + ' item' + (meal.items.length === 1 ? '' : 's')}</span>
        </span>
        <span className="text-right text-sm tabular-nums">
          <span className="block font-semibold">{fmt(t.kcal) + ' kcal'}</span>
          <span className="block text-xs text-muted">{fmt(t.proteinG) + ' g P'}</span>
        </span>
        {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
      </button>
      {open && (
        <div className="space-y-2 border-t border-line p-[10px]">
          <ul className="text-sm">
            {meal.items.map((it, i) => (
              <li key={i} className="flex justify-between gap-2 py-0.5">
                <span className="truncate">{it.name}</span>
                <span className="shrink-0 tabular-nums text-muted">{fmt(it.kcal) + ' · P ' + fmt(it.proteinG) + ' F ' + fmt(it.fatG) + ' C ' + fmt(it.carbsG)}</span>
              </li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-2">
            <Button small icon={<Scissors size={16} aria-hidden="true" />} disabled={busy} onClick={() => void doSplit()}>
              {busy ? 'Splitting…' : 'Split into items'}
            </Button>
            <Button
              small
              icon={<Star size={16} aria-hidden="true" />}
              onClick={async () => {
                await putOne('quickItems', mealToQuickItem(meal, Date.now()));
                bump();
                toast.show('Saved as one-tap');
              }}
            >
              Save as one-tap
            </Button>
            <Button small icon={<Pencil size={16} aria-hidden="true" />} onClick={() => setEdit(structuredClone(meal))}>
              Edit
            </Button>
            <Button small variant="danger" icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirm(true)}>
              Delete
            </Button>
          </div>
        </div>
      )}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title="Edit meal">
        {edit && (
          <>
            <TextInput label="Title" value={edit.title} onChange={(title) => setEdit({ ...edit, title })} />
            <TextInput label="Date" type="date" value={edit.date} onChange={(date) => date && setEdit({ ...edit, date, time: date + edit.time.slice(10) })} />
            <TextInput label="Time" type="time" value={edit.time.slice(11, 16)} onChange={(hm) => hm && setEdit({ ...edit, time: edit.date + 'T' + hm + ':00' })} />
            <ItemsEditor items={edit.items} onChange={(items) => setEdit({ ...edit, items })} />
            <Button
              variant="primary"
              disabled={edit.items.length === 0}
              onClick={async () => {
                await putOne('meals', edit);
                bump();
                setEdit(null);
                toast.show('Meal updated');
              }}
            >
              Save changes
            </Button>
          </>
        )}
      </Sheet>
      <Sheet open={!!split} onClose={() => setSplit(null)} title="Split into items">
        {split && (
          <>
            <MealsPreview meals={split} onChange={setSplit} />
            <Button
              variant="primary"
              disabled={split.flatMap((m) => m.items).length === 0}
              onClick={async () => {
                await putOne('meals', { ...meal, items: split.flatMap((m) => m.items) });
                bump();
                setSplit(null);
                toast.show('Meal split into items');
              }}
            >
              Replace items
            </Button>
          </>
        )}
      </Sheet>
      <ConfirmDialog
        open={confirm}
        title="Delete meal?"
        message={meal.title + ' (' + fmt(t.kcal) + ' kcal)'}
        confirmLabel="Delete"
        destructive
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          setConfirm(false);
          await deleteOne('meals', meal.id);
          bump();
          toast.show('Meal deleted', { label: 'Undo', onClick: async () => { await putOne('meals', meal); bump(); } });
        }}
      />
    </li>
  );
}

function SplitQueueReview() {
  const { bump } = useApp();
  const meals = useStore<Meal>('meals');
  const toast = useToast();
  return (
    <QueuedItems<MealAI & { mealId?: string }>
      kind="splitMeal"
      fromResult={(r) => (isMealParseResult(r) ? r.meals : null)}
      onReview={async (res, id) => {
        const q = await getOne<{ context: Record<string, unknown> }>('aiQueue', id);
        const mealId = String(q?.context?.mealId ?? '');
        const meal = meals.data.find((m) => m.id === mealId);
        if (!meal) {
          toast.show('That meal no longer exists');
          await markConsumed(id);
          bump();
          return;
        }
        await putOne('meals', { ...meal, items: res.flatMap((m) => m.items) });
        await markConsumed(id);
        bump();
        toast.show('Meal split into items', { label: 'Undo', onClick: async () => { await putOne('meals', meal); bump(); } });
      }}
    />
  );
}

export function FoodTab() {
  const { profile } = useApp();
  const today = useToday();
  const [date, setDate] = useState(today);
  const [mode, setMode] = useState<'photo' | 'text' | 'manual' | 'quick'>('quick');
  const meals = useStore<Meal>('meals');
  const weights = useStore<WeightEntry>('weights');
  const acts = useStore<Activity>('activities');
  const day = date > today ? today : date;
  const dayMeals = meals.data.filter((m) => m.date === day).sort((a, b) => a.time.localeCompare(b.time));
  const t = sumMeals(dayMeals);
  const caffLate = caffeineAfterCutoff(dayMeals);
  const week = useMemo(
    () => lastNDays(today, 7).map((d) => ({ d, s: summarizeDay(profile, weights.data, meals.data, acts.data, d) })),
    [profile, weights.data, meals.data, acts.data, today]
  );
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">Food</h1>
      {!profile.foodTracking && <Banner>Food tracking is off. Turn it on in Me to see budgets on Today.</Banner>}
      <Card title="Add food">
        <div className="space-y-[10px]">
          <TextInput label="Log for date" type="date" value={day} onChange={(d) => d && setDate(d > today ? today : d)} />
          <Segmented
            label="Add method"
            value={mode}
            options={[
              { value: 'quick', label: 'One-tap' },
              { value: 'photo', label: 'Photo' },
              { value: 'text', label: 'Describe' },
              { value: 'manual', label: 'Manual' },
            ]}
            onChange={setMode}
          />
          {mode === 'photo' && <PhotoAdd date={day} />}
          {mode === 'text' && <TextAdd date={day} />}
          {mode === 'manual' && <ManualAdd date={day} />}
          {mode === 'quick' && <QuickAdd date={day} />}
          <SplitQueueReview />
        </div>
      </Card>
      <Card title="Milk, caffeine, alcohol">
        <div className="space-y-2 text-sm">
          <div>
            <div className="flex justify-between"><span>Milk</span><span className="tabular-nums text-muted">{fmt(t.milkMl) + ' / ' + profile.milkLimitMl + ' ml'}</span></div>
            <ProgressBar size="sm" label="Milk" value={t.milkMl} max={profile.milkLimitMl} />
          </div>
          <div>
            <div className="flex justify-between"><span>Caffeine</span><span className="tabular-nums text-muted">{fmt(t.caffeineMg) + ' / ' + profile.caffeineLimitMg + ' mg'}</span></div>
            <ProgressBar size="sm" label="Caffeine" value={t.caffeineMg} max={profile.caffeineLimitMg} />
            {caffLate > 0 && <p className="text-xs text-warn">{fmt(caffLate) + ' mg caffeine after 14:00'}</p>}
          </div>
          <div className="flex justify-between"><span>Alcohol</span><span className="tabular-nums">{fmt(t.alcoholUnits, 1) + ' units'}</span></div>
          <div className="flex justify-between"><span>Ultra-processed items</span><span className="tabular-nums">{t.ultraProcessed}</span></div>
        </div>
      </Card>
      <Card title={day === today ? "Today's meals" : 'Meals · ' + formatShort(day)}>
        <Tiles>
          <Tile label="kcal" value={fmt(t.kcal)} />
          <Tile label="Protein" value={fmt(t.proteinG) + ' g'} />
          <Tile label="Fibre" value={fmt(r1(t.fibreG), 1) + ' g'} />
        </Tiles>
        {dayMeals.length === 0 ? <EmptyState text="Nothing logged yet." /> : <ul className="mt-[10px] space-y-2">{dayMeals.map((m) => <MealCard key={m.id} meal={m} />)}</ul>}
      </Card>
      <Card title="Last 7 days">
        <ul className="space-y-2">
          {week.map(({ d, s }) => (
            <li key={d}>
              <div className="flex justify-between text-sm">
                <span>{formatShort(d)}</span>
                <span className="tabular-nums text-muted">{fmt(s.totals.kcal) + ' / ' + fmt(s.dailyBudget)}</span>
              </div>
              <ProgressBar size="sm" label={'Intake ' + d} value={s.totals.kcal} max={s.dailyBudget} />
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export default FoodTab;
