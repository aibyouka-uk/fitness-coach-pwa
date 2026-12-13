import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronUp, Download, FileJson, FileSpreadsheet, Share2, Upload } from 'lucide-react';
import type { BackupFile, Profile } from '../types';
import { AdvancedNutritionForm, ApiKeyForm, BasicsForm, GoalForm, LifestyleForm, NutritionForm, SupplementsEditor, TrainingForm } from '../components/ProfileForms';
import { InstallBlock } from '../onboarding/StepsSetup';
import { IOSHowTo } from '../components/Banners';
import { QuickItemsManager } from '../food/FoodTab';
import { Banner, Button, Card, ConfirmDialog, ErrorText, Segmented, TextInput, useToast } from '../components/ui';
import { useApp } from '../state/AppContext';
import { canShareFiles, downloadBlob, exportBackupNow, parseBackup, summarizeBackup, toCSV } from '../db/backup';
import { exportAllData, getProfile, mergeAllData, replaceAllData, resetAllData, saveProfile } from '../db/db';
import { DEFAULT_MODELS } from '../db/seed';
import { isIOS, isStandalone, storageStatusLabel } from '../lib/platform';
import { todayISO } from '../lib/dates';

function Section({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-card border border-line bg-card">
      <h2>
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-12 w-full items-center justify-between p-[14px] text-left text-[15px] font-semibold">
          {title}
          {open ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
        </button>
      </h2>
      {open && <div className="space-y-[10px] px-[14px] pb-[14px]">{children}</div>}
    </section>
  );
}

function ModelsForm() {
  const { profile, updateProfile } = useApp();
  return (
    <div className="space-y-[10px]">
      <TextInput label="Vision / parsing model" value={profile.models.vision} onChange={(vision) => void updateProfile({ models: { ...profile.models, vision: vision.trim() } })} />
      <TextInput label="Coach model" value={profile.models.coach} onChange={(coach) => void updateProfile({ models: { ...profile.models, coach: coach.trim() } })} />
      <Button small onClick={() => void updateProfile({ models: { ...DEFAULT_MODELS } })}>
        Reset to defaults
      </Button>
    </div>
  );
}

function DataManagement() {
  const { profile, reloadProfile, bump } = useApp();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [pending, setPending] = useState<{ backup: BackupFile; migratedFrom: number } | null>(null);
  const [confirm, setConfirm] = useState<'replace' | 'merge' | null>(null);
  const [reset, setReset] = useState(false);
  const exp = async (mode: 'download' | 'share') => {
    setBusy(true);
    try {
      await exportBackupNow(mode);
      await reloadProfile();
      toast.show(mode === 'share' ? 'Backup shared' : 'Backup downloaded');
    } catch {
      toast.show('Export failed');
    } finally {
      setBusy(false);
    }
  };
  const doImport = async (mode: 'replace' | 'merge') => {
    if (!pending) return;
    setBusy(true);
    try {
      const keepKey = (await getProfile()).apiKey;
      const data = pending.backup.data as Record<string, unknown[]>;
      if (mode === 'replace') await replaceAllData(data);
      else await mergeAllData({ ...data, profile: [] });
      const p = await getProfile();
      if (!p.apiKey && keepKey) await saveProfile({ apiKey: keepKey } as Partial<Profile>);
      await reloadProfile();
      bump();
      setPending(null);
      toast.show(mode === 'replace' ? 'Backup restored' : 'Backup merged');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-[10px]">
      <p className="text-sm text-muted">{'Last backup: ' + (profile.lastBackupAt ? new Date(profile.lastBackupAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'never')}</p>
      <div className="grid grid-cols-2 gap-[10px]">
        <Button icon={<FileJson size={16} aria-hidden="true" />} disabled={busy} onClick={() => void exp('download')}>
          Export JSON
        </Button>
        {canShareFiles() ? (
          <Button icon={<Share2 size={16} aria-hidden="true" />} disabled={busy} onClick={() => void exp('share')}>
            Share JSON
          </Button>
        ) : (
          <span />
        )}
        <Button
          icon={<FileSpreadsheet size={16} aria-hidden="true" />}
          disabled={busy}
          onClick={async () => {
            const csv = toCSV(await exportAllData());
            downloadBlob('coach-export-' + todayISO() + '.csv', new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' }));
          }}
        >
          Export CSV
        </Button>
        <Button icon={<Upload size={16} aria-hidden="true" />} disabled={busy} onClick={() => file.current?.click()}>
          Import JSON
        </Button>
      </div>
      <p className="text-xs text-muted">Backups include photos but not your API key.</p>
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={async (e) => {
          setErr('');
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          if (f.size > 200 * 1024 * 1024) return setErr('That file is too large to be a backup.');
          const r = parseBackup(await f.text());
          if (!r.ok) return setErr(r.error);
          setPending({ backup: r.backup, migratedFrom: r.migratedFrom });
        }}
      />
      <ErrorText>{err}</ErrorText>
      {pending && (
        <Banner tone="warn">
          <div className="space-y-2">
            <p className="font-medium">{'Backup from ' + (pending.backup.exportedAt ? new Date(pending.backup.exportedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'unknown date') + (pending.migratedFrom < pending.backup.schemaVersion ? ' (upgraded from v' + pending.migratedFrom + ')' : '')}</p>
            <ul className="text-xs">
              {summarizeBackup(pending.backup)
                .filter((s) => s.count > 0)
                .map((s) => (
                  <li key={s.store}>{s.store + ': ' + s.count}</li>
                ))}
            </ul>
            <div className="grid grid-cols-3 gap-2">
              <Button small onClick={() => setPending(null)}>
                Cancel
              </Button>
              <Button small onClick={() => setConfirm('merge')}>
                Merge
              </Button>
              <Button small variant="danger" onClick={() => setConfirm('replace')}>
                Replace
              </Button>
            </div>
          </div>
        </Banner>
      )}
      <Button variant="danger" className="w-full" onClick={() => setReset(true)}>
        Reset app data
      </Button>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === 'replace' ? 'Replace all data?' : 'Merge backup?'}
        message={confirm === 'replace' ? 'Everything on this phone is replaced by the backup. Export first if unsure.' : 'Items from the backup are added; entries with the same date or id are overwritten. Your profile is kept.'}
        confirmLabel={confirm === 'replace' ? 'Replace' : 'Merge'}
        destructive={confirm === 'replace'}
        onCancel={() => setConfirm(null)}
        onConfirm={() => {
          const m = confirm;
          setConfirm(null);
          if (m) void doImport(m);
        }}
      />
      <ConfirmDialog
        open={reset}
        title="Reset app data?"
        message="This deletes all your data on this phone, including your API key. It can't be undone."
        confirmLabel="Delete everything"
        destructive
        typedConfirmation="RESET"
        onCancel={() => setReset(false)}
        onConfirm={async () => {
          setReset(false);
          await resetAllData();
          await reloadProfile();
          bump();
          toast.show('App data reset');
        }}
      />
    </div>
  );
}

export function MeTab() {
  const { profile, updateProfile, storageStatus, requestStorage } = useApp();
  return (
    <div className="space-y-[10px]">
      <h1 className="pt-2 text-xl font-semibold">Me</h1>
      <Section title="About you" defaultOpen>
        <BasicsForm />
      </Section>
      <Section title="Lifestyle">
        <LifestyleForm />
      </Section>
      <Section title="Goal">
        <GoalForm />
      </Section>
      <Section title="Training, template and injuries">
        <TrainingForm />
      </Section>
      <Section title="Nutrition targets">
        <NutritionForm />
        <AdvancedNutritionForm />
      </Section>
      <Section title="Supplements">
        <SupplementsEditor />
      </Section>
      <Section title="One-tap items">
        <QuickItemsManager />
      </Section>
      <Section title="Gemini API key">
        <ApiKeyForm />
      </Section>
      <Section title="Advanced: AI models">
        <ModelsForm />
      </Section>
      <Card title="Appearance">
        <Segmented label="Theme" value={profile.theme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} onChange={(theme) => void updateProfile({ theme })} />
      </Card>
      <Card title="App and storage">
        <div className="space-y-[10px]">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm">{storageStatusLabel(storageStatus)}</p>
            {storageStatus !== 'persistent' && (
              <Button small onClick={() => void requestStorage()}>
                Request
              </Button>
            )}
          </div>
          {isIOS() && !isStandalone() ? (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span>Add to Home Screen, or Safari may delete your data after 7 days without use.</span>
              <IOSHowTo />
            </div>
          ) : (
            <InstallBlock />
          )}
        </div>
      </Card>
      <Card title="Data management">
        <DataManagement />
      </Card>
      <p className="pb-2 text-center text-xs text-muted">
        <Download size={12} className="inline" aria-hidden="true" /> Data stays on this phone. No account, no cloud.
      </p>
    </div>
  );
}

export default MeTab;
