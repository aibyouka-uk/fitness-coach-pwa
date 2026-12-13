import { useState } from 'react';
import { Download, Share2 } from 'lucide-react';
import type { Measurement, Workout } from '../types';
import { Banner, Button, Sheet, useToast } from './ui';
import { useApp } from '../state/AppContext';
import { useStore } from '../hooks/useData';
import { isIOS, isMiBrowser, isStandalone } from '../lib/platform';
import { canShareFiles, exportBackupNow } from '../db/backup';
import { daysBetween } from '../lib/dates';
import { useNav } from '../state/nav';

export function backupDue(lastBackupAt: string | null, snoozeUntil: string | null, now = new Date()): boolean {
  if (snoozeUntil && Date.parse(snoozeUntil) > now.getTime()) return false;
  if (!lastBackupAt) return true;
  const t = Date.parse(lastBackupAt);
  if (!Number.isFinite(t)) return true;
  // future timestamps (clock skew) count as due so a wrong clock can't hide the reminder forever
  if (t > now.getTime() + 24 * 3600_000) return true;
  return now.getTime() - t > 7 * 24 * 3600_000;
}

export function IOSHowTo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button small variant="ghost" onClick={() => setOpen(true)}>
        How
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Add to Home Screen">
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>Open this page in Safari.</li>
          <li>Tap the Share button.</li>
          <li>Scroll and tap Add to Home Screen, then Add.</li>
          <li>Open the app from your Home Screen from now on.</li>
        </ol>
      </Sheet>
    </>
  );
}

export function PlatformBanners({ showInstall = true }: { showInstall?: boolean }) {
  const { canInstall, installed, install } = useApp();
  const standalone = isStandalone();
  return (
    <>
      {isMiBrowser() && <Banner tone="warn">Open this in Chrome to install</Banner>}
      {isIOS() && !standalone && (
        <Banner tone="warn" action={<IOSHowTo />}>
          Add to Home Screen, or Safari may delete your data after 7 days without use.
        </Banner>
      )}
      {showInstall && canInstall && !installed && !standalone && (
        <Banner
          action={
            <Button small variant="primary" icon={<Download size={16} aria-hidden="true" />} onClick={() => void install()}>
              Install app
            </Button>
          }
        >
          Install the app for offline use.
        </Banner>
      )}
    </>
  );
}

export function TodayBanners({ today }: { today: string }) {
  const { profile, updateProfile, reloadProfile, online } = useApp();
  const toast = useToast();
  const { go } = useNav();
  const meas = useStore<Measurement>('measurements');
  const workouts = useStore<Workout>('workouts');
  const [busy, setBusy] = useState(false);
  const lastWaist = [...meas.data].sort((a, b) => b.date.localeCompare(a.date))[0];
  const waistDue = meas.loaded && (!lastWaist || daysBetween(lastWaist.date, today) >= 7);
  const untagged = profile.split === 'abc' ? workouts.data.filter((w) => w.exercises.length > 0 && !w.gymDay).length : 0;
  const due = backupDue(profile.lastBackupAt, profile.backupSnoozeUntil);
  const backup = async (mode: 'download' | 'share') => {
    setBusy(true);
    try {
      await exportBackupNow(mode);
      await reloadProfile();
      toast.show('Backup saved');
    } catch {
      toast.show('Backup failed. Try Export in Me.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2">
      {!online && <Banner>Offline. Everything still works; AI requests wait for signal.</Banner>}
      <PlatformBanners />
      {due && (
        <Banner
          tone="warn"
          onDismiss={() => void updateProfile({ backupSnoozeUntil: new Date(Date.now() + 24 * 3600_000).toISOString() })}
          action={
            <div className="flex gap-1">
              <Button small variant="primary" disabled={busy} onClick={() => void backup('download')}>
                Back up now
              </Button>
              {canShareFiles() && (
                <Button small aria-label="Share backup" disabled={busy} icon={<Share2 size={16} aria-hidden="true" />} onClick={() => void backup('share')}>
                  Share
                </Button>
              )}
            </div>
          }
        >
          {profile.lastBackupAt ? 'Last backup over 7 days ago.' : 'No backup yet.'}
        </Banner>
      )}
      {waistDue && (
        <Banner action={<Button small variant="ghost" onClick={() => go('progress')}>Add</Button>}>Waist measurement due</Banner>
      )}
      {untagged > 0 && (
        <Banner action={<Button small variant="ghost" onClick={() => go('train')}>Tag</Button>}>{untagged + ' gym session' + (untagged === 1 ? '' : 's') + ' without A/B/C tag'}</Banner>
      )}
    </div>
  );
}
