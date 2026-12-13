import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from './ui';

export function UpdateToast() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      // check for updates hourly and on resume
      const check = () => {
        if (navigator.onLine) void reg.update().catch(() => undefined);
      };
      window.setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
    },
  });
  useEffect(() => {
    if (!offlineReady) return;
    const t = setTimeout(() => setOfflineReady(false), 4000);
    return () => clearTimeout(t);
  }, [offlineReady, setOfflineReady]);
  if (!needRefresh && !offlineReady) return null;
  return (
    <div role="status" aria-live="polite" className="fixed inset-x-0 z-50 flex justify-center px-[14px]" style={{ bottom: 'calc(84px + env(safe-area-inset-bottom))' }}>
      <div className="flex w-full max-w-app items-center justify-between gap-3 rounded-tile bg-ink px-3 py-2 text-sm text-bg shadow-lg">
        <span>{needRefresh ? 'Update available, reload' : 'Ready to work offline'}</span>
        <div className="flex gap-2">
          {needRefresh && (
            <Button small variant="primary" onClick={() => void updateServiceWorker(true)}>
              Reload
            </Button>
          )}
          <Button
            small
            variant="ghost"
            className="text-bg"
            onClick={() => {
              setNeedRefresh(false);
              setOfflineReady(false);
            }}
          >
            {needRefresh ? 'Later' : 'OK'}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default UpdateToast;
