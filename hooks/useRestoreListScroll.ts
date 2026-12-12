// hooks/useRestoreListScroll.ts
// WHAT: Puts a list back at the scroll position it had when the user left it, but only on Back/Forward.
// WHY: Lists open reports and editors in the same window now; Back must return to the same row, not the top.
'use client';

import { useEffect } from 'react';

// A client-side Back (router) is a popstate; a full-page Back is a 'back_forward' navigation entry.
let lastPopAt = 0;
if (typeof window !== 'undefined') window.addEventListener('popstate', () => { lastPopAt = Date.now(); });

export function useRestoreListScroll(ready: boolean) {
  useEffect(() => {
    const key = `mm-list-scroll:${window.location.pathname}`;
    let timer: ReturnType<typeof setTimeout>;
    const save = () => {
      clearTimeout(timer);
      timer = setTimeout(() => sessionStorage.setItem(key, String(Math.round(window.scrollY))), 100);
    };
    window.addEventListener('scroll', save, { passive: true });
    return () => { clearTimeout(timer); window.removeEventListener('scroll', save); };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    const back = Date.now() - lastPopAt < 3000 || nav?.type === 'back_forward';
    const saved = Number(sessionStorage.getItem(`mm-list-scroll:${window.location.pathname}`));
    if (back && saved > 0) window.scrollTo(0, saved);
    // ponytail: only the first time the rows are there; a later refresh of the rows keeps the user where they are.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
