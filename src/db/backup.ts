import { CURRENT_SCHEMA_VERSION, migrateBackupData } from './schema';
import { STORE_NAMES } from './schema';
import type { BackupFile } from '../types';
import { exportAllData, saveProfile } from './db';

export function buildBackup(data: Record<string, unknown[]>, now?: Date): BackupFile {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: (now || new Date()).toISOString(),
    // the Gemini API key never leaves the device in a backup file; the AI queue is transient
    data: {
      ...data,
      profile: (data.profile ?? []).map((p) => (p && typeof p === 'object' ? { ...(p as Record<string, unknown>), apiKey: '' } : p)),
      aiQueue: [],
    },
  };
}

export type ParseResult =
  | { ok: true; backup: BackupFile; migratedFrom: number }
  | { ok: false; error: string };

export function parseBackup(json: string): ParseResult {
  let parsed;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Not a valid backup file' };
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed) || typeof (parsed as Record<string, unknown>).data !== 'object' || (parsed as Record<string, unknown>).data === null) {
    return { ok: false, error: 'Not a valid backup file' };
  }

  const rawVersion = (parsed as Record<string, unknown>).schemaVersion;
  const schemaVersion = rawVersion === undefined || rawVersion === null ? 1 : rawVersion;
  if (
    typeof schemaVersion !== 'number' ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 0
  ) {
    return { ok: false, error: 'Not a valid backup file' };
  }

  let migratedFrom = schemaVersion;
  let data = parsed.data;

  if (schemaVersion > CURRENT_SCHEMA_VERSION) {
    return { ok: false, error: 'This backup is from a newer version of the app, update the app first' };
  }

  if (schemaVersion < CURRENT_SCHEMA_VERSION) {
    try {
      data = migrateBackupData(data as Record<string, unknown[]>, schemaVersion);
    } catch {
      return { ok: false, error: 'Not a valid backup file' };
    }
    migratedFrom = schemaVersion;
  }

  // Normalize store arrays
  const normalized: Record<string, unknown[]> = {};
  for (const storeName of STORE_NAMES) {
    if (storeName in data && Array.isArray(data[storeName])) {
      normalized[storeName] = data[storeName];
    } else {
      normalized[storeName] = [];
    }
  }

  return {
    ok: true,
    backup: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: parsed.exportedAt || new Date().toISOString(),
      data: normalized,
    },
    migratedFrom,
  };
}

export function summarizeBackup(b: BackupFile): { store: string; count: number }[] {
  const result: { store: string; count: number }[] = [];
  for (const storeName of STORE_NAMES) {
    const arr = b.data[storeName];
    result.push({ store: storeName, count: Array.isArray(arr) ? arr.length : 0 });
  }
  return result;
}

export function csvCell(v: unknown): string {
  if (v === undefined || v === null) return '';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : '';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  let s = String(v);
  // Neutralise spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s) || s !== s.trim()) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

export function toCSV(data: Record<string, unknown[]>): string {
  const lines: string[] = [];

  // weights
  lines.push('# weights');
  lines.push('type,date,kg,bodyFatPct,muscleKg,waterPct,visceralFat,boneKg,source');
  for (const w of (data.weights || []) as any[]) {
    lines.push(
      [
        'weight',
        csvCell(w.date),
        csvCell(w.kg),
        csvCell(w.bodyFatPct ?? ''),
        csvCell(w.muscleKg ?? ''),
        csvCell(w.waterPct ?? ''),
        csvCell(w.visceralFat ?? ''),
        csvCell(w.boneKg ?? ''),
        csvCell(w.source || 'manual'),
      ].join(',')
    );
  }

  // measurements
  lines.push('# measurements');
  lines.push('type,date,waistCm,hipCm,chestCm,notes');
  for (const m of (data.measurements || []) as any[]) {
    lines.push(
      [
        'measurement',
        csvCell(m.date),
        csvCell(m.waistCm),
        csvCell(m.hipCm ?? ''),
        csvCell(m.chestCm ?? ''),
        csvCell(m.notes ?? ''),
      ].join(',')
    );
  }

  // meals
  lines.push('# meals');
  lines.push('type,id,date,time,title,item,kcal,proteinG,fatG,carbsG,fibreG,foodType,milkMl,caffeineMg,alcoholUnits,ultraProcessed,source');
  for (const meal of (data.meals || []) as any[]) {
    const items = Array.isArray(meal.items) ? meal.items : [];
    for (let i = 0; i < Math.max(1, items.length); i++) {
      const item = items[i] || {};
      lines.push(
        [
          'meal',
          csvCell(meal.id),
          csvCell(meal.date),
          csvCell(meal.time),
          csvCell(meal.title),
          csvCell(item.name ?? ''),
          csvCell(item.kcal ?? 0),
          csvCell(item.proteinG ?? 0),
          csvCell(item.fatG ?? 0),
          csvCell(item.carbsG ?? 0),
          csvCell(item.fibreG ?? 0),
          csvCell(item.foodType ?? 'other'),
          csvCell(item.milkMl ?? ''),
          csvCell(item.caffeineMg ?? ''),
          csvCell(item.alcoholUnits ?? ''),
          csvCell(item.ultraProcessed ?? false),
          csvCell(meal.source || 'manual'),
        ].join(',')
      );
    }
  }

  // workouts
  lines.push('# workouts');
  lines.push('type,id,date,gymDay,title,exerciseFamily,exercise,barType,weightKg,reps,warmup');
  for (const w of (data.workouts || []) as any[]) {
    const exercises = Array.isArray(w.exercises) ? w.exercises : [];
    for (const ex of exercises) {
      const sets = Array.isArray(ex.sets) ? ex.sets : [];
      for (const s of sets) {
        lines.push(
          [
            'workout',
            csvCell(w.id),
            csvCell(w.date),
            csvCell(w.gymDay || ''),
            csvCell(w.title),
            csvCell(ex.exerciseFamily),
            csvCell(ex.name ?? ''),
            csvCell(ex.barType),
            csvCell(s.weightKg),
            csvCell(s.reps),
            csvCell(s.warmup ? 'true' : 'false'),
          ].join(',')
        );
      }
    }
  }

  // activities
  lines.push('# activities');
  lines.push('type,id,sourceId,source,kind,title,date,start,durationMin,kcal,distanceKm,steps');
  for (const a of (data.activities || []) as any[]) {
    lines.push(
      [
        'activity',
        csvCell(a.id),
        csvCell(a.sourceId ?? ''),
        csvCell(a.source),
        csvCell(a.kind),
        csvCell(a.title),
        csvCell(a.date),
        csvCell(a.start),
        csvCell(a.durationMin),
        csvCell(a.kcal),
        csvCell(a.distanceKm ?? ''),
        csvCell(a.steps ?? ''),
      ].join(',')
    );
  }

  return lines.join('\r\n');
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  if (!('download' in a)) {
    // Old WebViews ignore the download attribute: open the blob so the user can save it.
    window.open(url, '_blank', 'noopener');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return;
  }
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 30_000);
}

export function canShareFiles(): boolean {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
    const f = new File(['{}'], 'test.json', { type: 'application/json' });
    return navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

export async function shareBlob(filename: string, blob: Blob): Promise<boolean> {
  if (!canShareFiles()) return false;
  try {
    const file = new File([blob], filename, { type: 'application/json' });
    await navigator.share({ files: [file] });
    return true;
  } catch {
    // User cancelled or error
    return false;
  }
}

export function backupFilename(now?: Date): string {
  const d = now || new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `coach-backup-${y}-${m}-${day}.json`;
}



export async function exportBackupNow(mode: 'download' | 'share'): Promise<void> {
  const data = await exportAllData();
  const backup = buildBackup(data);
  const json = JSON.stringify(backup, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const filename = backupFilename();

  let success = false;
  if (mode === 'share') {
    success = await shareBlob(filename, blob);
  } else {
    downloadBlob(filename, blob);
    success = true;
  }

  if (success) {
    // Update lastBackupAt and clear snooze
    const nowIso = new Date().toISOString();
    try {
      await saveProfile({ lastBackupAt: nowIso, backupSnoozeUntil: null });
    } catch {
      // Ignore errors updating profile; backup was successful
    }
  }
}
