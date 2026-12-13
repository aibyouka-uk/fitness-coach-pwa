import { useEffect, useRef, useState } from 'react';

type Entry = { id: string; run: () => boolean | void; popped: () => void };
const stack: Entry[] = [];
let installed = false;
let ignorePops = 0;

/** Single popstate listener: the top-most registered handler gets the Android/browser back press. */
export function initBackStack(): void {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('popstate', () => {
    if (ignorePops > 0) {
      ignorePops--;
      return;
    }
    const top = stack[stack.length - 1];
    if (!top) return;
    const result = top.run();
    if (result === false) {
      // blocked (e.g. "Leave session?" prompt): restore our history entry
      history.pushState({ coachBack: top.id }, '');
      return;
    }
    stack.pop();
    top.popped();
  });
}

/**
 * While active, Android back calls onBack instead of leaving the page.
 * Return false from onBack to block (the entry is re-pushed).
 */
export function useBackHandler(active: boolean, onBack: () => boolean | void): void {
  const ref = useRef(onBack);
  ref.current = onBack;
  const [gen, setGen] = useState(0);

  useEffect(() => {
    if (!active || typeof window === 'undefined') return;
    initBackStack();
    const id = 'b' + Math.random().toString(36).slice(2, 10);
    let poppedByBrowser = false;
    const entry: Entry = {
      id,
      run: () => ref.current(),
      popped: () => {
        poppedByBrowser = true;
        setGen((g) => g + 1); // re-arm if still active after the handler ran
      },
    };
    history.pushState({ coachBack: id }, '');
    stack.push(entry);
    return () => {
      const i = stack.indexOf(entry);
      if (i !== -1) stack.splice(i, 1);
      if (!poppedByBrowser && history.state && (history.state as { coachBack?: string }).coachBack === id) {
        ignorePops++;
        history.back();
      }
    };
  }, [active, gen]);
}
