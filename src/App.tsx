import { useCallback, useEffect, useRef, useState } from 'react';
import { BarChart3, Dumbbell, Home, User, Utensils, Wrench } from 'lucide-react';
import { AppProvider, useApp } from './state/AppContext';
import { NavContext, leaveGuard, type Tab } from './state/nav';
import { Banner, ToastProvider, Spinner, cx, useToast } from './components/ui';
import { initBackStack, useBackHandler } from './hooks/useBackHandler';
import { UpdateToast } from './components/UpdateToast';
import { OnboardingFlow } from './onboarding/OnboardingFlow';
import { TodayTab } from './today/TodayTab';
import { FoodTab } from './food/FoodTab';
import { TrainTab } from './train/TrainTab';
import { MachinesTab } from './machines/MachinesTab';
import { ProgressTab } from './progress/ProgressTab';
import { MeTab } from './me/MeTab';

initBackStack();

const NAV: { id: Tab; label: string; Icon: typeof Home }[] = [
  { id: 'today', label: 'Today', Icon: Home },
  { id: 'food', label: 'Food', Icon: Utensils },
  { id: 'train', label: 'Train', Icon: Dumbbell },
  { id: 'machines', label: 'Machines', Icon: Wrench },
  { id: 'progress', label: 'Progress', Icon: BarChart3 },
  { id: 'me', label: 'Me', Icon: User },
];

function StorageGuard() {
  const { dbError } = useApp();
  const toast = useToast();
  useEffect(() => {
    // any failed write (quota full, storage blocked) surfaces a message instead of failing silently
    const onRej = (e: PromiseRejectionEvent) => {
      const name = (e.reason && (e.reason as { name?: string }).name) || '';
      if (/Quota|Database|Transaction|Abort|Invalid|NotFound|Unknown|Security/i.test(name) || String(e.reason).includes('IDB')) {
        toast.show(name.includes('Quota') ? 'Storage is full: delete old photos or export and reset' : "Couldn't save. Storage is blocked or full.");
      }
    };
    window.addEventListener('unhandledrejection', onRej);
    return () => window.removeEventListener('unhandledrejection', onRej);
  }, [toast]);
  if (!dbError) return null;
  return (
    <div className="fixed inset-x-0 top-0 z-50 px-[14px] pt-2 safe-top">
      <div className="mx-auto max-w-app">
        <Banner tone="bad">Storage is unavailable (private mode?). Changes won't be saved on this device.</Banner>
      </div>
    </div>
  );
}

function Shell() {
  const { ready, profile } = useApp();
  const [tab, setTab] = useState<Tab>('today');
  const [stack, setStack] = useState<Tab[]>([]);
  const main = useRef<HTMLElement>(null);
  const go = useCallback(
    (t: Tab) => {
      if (t === tab) return;
      if (t === 'today') setStack([]);
      else setStack((s) => [...s.filter((x) => x !== t && x !== tab), tab].slice(-5));
      setTab(t);
    },
    [tab]
  );
  // Android back: previous tab; mid-workout the logger's guard asks first
  useBackHandler(stack.length > 0, () => {
    if (leaveGuard.current) {
      leaveGuard.current();
      return false;
    }
    const prev = stack[stack.length - 1] ?? 'today';
    setStack((s) => s.slice(0, -1));
    setTab(prev);
  });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab]);
  if (!ready)
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <Spinner label="Loading…" />
      </div>
    );
  if (!profile.onboardingComplete) return <OnboardingFlow />;
  return (
    <NavContext.Provider value={{ tab, go }}>
      <div className="min-h-screen bg-bg text-ink">
        <main ref={main} className="safe-top safe-x pb-nav mx-auto max-w-app px-[14px]">
          {tab === 'today' && <TodayTab />}
          {tab === 'food' && <FoodTab />}
          {tab === 'train' && <TrainTab />}
          {tab === 'machines' && <MachinesTab />}
          {tab === 'progress' && <ProgressTab />}
          {tab === 'me' && <MeTab />}
        </main>
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card">
          <ul className="safe-bottom safe-x mx-auto grid max-w-app grid-cols-6">
            {NAV.map(({ id, label, Icon }) => (
              <li key={id}>
                <button
                  type="button"
                  aria-current={tab === id ? 'page' : undefined}
                  onClick={() => go(id)}
                  className={cx('flex min-h-12 w-full flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-[11px] font-medium', tab === id ? 'text-accent' : 'text-muted')}
                >
                  <Icon size={22} aria-hidden="true" />
                  <span className="max-w-full truncate">{label}</span>
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </NavContext.Provider>
  );
}

export default function App() {
  return (
    <AppProvider>
      <ToastProvider>
        <Shell />
        <StorageGuard />
        <UpdateToast />
      </ToastProvider>
    </AppProvider>
  );
}
