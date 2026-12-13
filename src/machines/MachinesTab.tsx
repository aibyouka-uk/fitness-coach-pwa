import { useState } from 'react';
import { History, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Equipment, EquipmentDay, LiftRecord, Workout } from '../types';
import type { MachineAI } from '../lib/guards';
import { Button, Card, ConfirmDialog, EmptyState, IconButton, Segmented, Sheet, fmt, useToast } from '../components/ui';
import { MachineFields, MachineImporter, machineToEquipment } from '../components/Importers';
import { useApp } from '../state/AppContext';
import { useStore } from '../hooks/useData';
import { liftKey, workingSets } from '../lib/training';
import { formatShort } from '../lib/dates';
import { deleteOne, putOne } from '../db/db';

type Filter = 'All' | EquipmentDay;

function lastTime(e: Equipment, workouts: Workout[]) {
  const k = liftKey(e.exerciseFamily, e.barType);
  for (const w of [...workouts].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const ex = w.exercises.find((x) => x.equipmentId === e.id || liftKey(x.exerciseFamily, x.barType) === k);
    if (ex) return { date: w.date, sets: workingSets(ex.sets) };
  }
  return null;
}

export function MachinesTab() {
  const { bump } = useApp();
  const toast = useToast();
  const eq = useStore<Equipment>('equipment');
  const workouts = useStore<Workout>('workouts');
  const lifts = useStore<LiftRecord>('lifts');
  const [filter, setFilter] = useState<Filter>('All');
  const [edit, setEdit] = useState<{ id: string; m: MachineAI; photoThumb?: string; isNew?: boolean } | null>(null);
  const [hist, setHist] = useState<Equipment | null>(null);
  const [del, setDel] = useState<Equipment | null>(null);
  const list = eq.data.filter((e) => filter === 'All' || e.days.includes(filter)).sort((a, b) => a.name.localeCompare(b.name));
  const histRec = hist ? lifts.data.find((l) => l.exerciseFamily === liftKey(hist.exerciseFamily, hist.barType)) : undefined;
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">Machines</h1>
      <MachineImporter />
      <Segmented<Filter> label="Filter by day" value={filter} options={(['All', 'A', 'B', 'C', 'Cardio'] as Filter[]).map((f) => ({ value: f, label: f }))} onChange={setFilter} />
      <Card title={list.length + ' machine' + (list.length === 1 ? '' : 's')} action={<Button small variant="ghost" icon={<Plus size={16} aria-hidden="true" />} onClick={() => setEdit({ id: '', m: { name: '', exerciseFamily: '', barType: 'machine', muscleGroups: [], days: filter === 'All' ? ['A'] : [filter] }, isNew: true })}>Add</Button>}>
        {list.length === 0 ? (
          <EmptyState text="No machines yet. Add them by photo or by hand." />
        ) : (
          <ul className="divide-y divide-line">
            {list.map((e) => {
              const lt = lastTime(e, workouts.data);
              return (
                <li key={e.id} className="flex items-center gap-2 py-2">
                  {e.photoThumb && <img src={e.photoThumb} alt="" className="h-12 w-12 rounded-md object-cover" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{e.name}</div>
                    <div className="text-xs text-muted">{e.days.join(', ') + ' · ' + e.barType + (e.muscleGroups.length ? ' · ' + e.muscleGroups.join(', ') : '')}</div>
                    <div className="text-xs text-muted">{lt ? 'Last time ' + formatShort(lt.date) + ': ' + lt.sets.map((s) => s.weightKg + '×' + s.reps).join(', ') : 'Not used yet'}</div>
                  </div>
                  <IconButton label={'History for ' + e.name} icon={<History size={18} />} onClick={() => setHist(e)} />
                  <IconButton label={'Edit ' + e.name} icon={<Pencil size={18} />} onClick={() => setEdit({ id: e.id, m: { name: e.name, exerciseFamily: e.exerciseFamily, barType: e.barType, muscleGroups: e.muscleGroups, days: e.days }, photoThumb: e.photoThumb })} />
                  <IconButton label={'Delete ' + e.name} icon={<Trash2 size={18} />} onClick={() => setDel(e)} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Add machine' : 'Edit machine'}>
        {edit && (
          <>
            <MachineFields m={edit.m} onChange={(m) => setEdit({ ...edit, m })} />
            <Button
              variant="primary"
              disabled={!edit.m.name.trim() || !edit.m.exerciseFamily.trim()}
              onClick={async () => {
                const base = machineToEquipment(edit.m);
                await putOne<Equipment>('equipment', { ...base, id: edit.isNew ? base.id : edit.id, photoThumb: edit.photoThumb });
                bump();
                setEdit(null);
              }}
            >
              Save
            </Button>
          </>
        )}
      </Sheet>
      <Sheet open={!!hist} onClose={() => setHist(null)} title={hist ? hist.name : 'History'}>
        {!histRec || histRec.history.length === 0 ? (
          <EmptyState text="No strength history yet." />
        ) : (
          <ul className="divide-y divide-line text-sm">
            {[...histRec.history].reverse().map((h) => (
              <li key={h.date} className="flex justify-between py-1">
                <span>{formatShort(h.date)}</span>
                <span className="tabular-nums">{h.topWeightKg + ' kg × ' + h.topReps + ' · est. 1RM ' + fmt(h.est1RM, 1)}</span>
              </li>
            ))}
          </ul>
        )}
      </Sheet>
      <ConfirmDialog
        open={!!del}
        title="Delete machine?"
        message={del ? del.name + '. Your lift history is kept.' : ''}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          const e = del;
          setDel(null);
          if (!e) return;
          await deleteOne('equipment', e.id);
          bump();
          toast.show('Deleted ' + e.name, { label: 'Undo', onClick: async () => { await putOne('equipment', e); bump(); } });
        }}
      />
    </div>
  );
}

export default MachinesTab;
