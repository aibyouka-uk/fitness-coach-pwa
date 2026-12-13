import { createContext, useContext } from 'react';

export type Tab = 'today' | 'food' | 'train' | 'machines' | 'progress' | 'me';
export const TABS: Tab[] = ['today', 'food', 'train', 'machines', 'progress', 'me'];

export const NavContext = createContext<{ tab: Tab; go: (t: Tab) => void }>({ tab: 'today', go: () => undefined });
export function useNav() {
  return useContext(NavContext);
}

/** Set by the active workout logger: the Android back button calls it instead of leaving. */
export const leaveGuard: { current: null | (() => void) } = { current: null };
