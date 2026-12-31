'use client';

import React, { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

const KEY = 'mm-report-list';

/** Called when an event is opened from a partner, competition or filter report, so that event can offer the way back. */
export function rememberReportList(eventHref: string) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ to: eventHref, from: window.location.pathname + window.location.search }));
  } catch {
    /* no storage: no return link */
  }
}

/** Shown only on the event the user opened from a list, in the same tab. */
export default function ReportBackLink({ className }: { className?: string }) {
  const pathname = usePathname();
  const [from, setFrom] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
      setFrom(saved?.to === pathname && String(saved.from).startsWith('/') ? saved.from : null);
    } catch {
      setFrom(null);
    }
  }, [pathname]);

  if (!from) return null;
  return (
    <Link href={from} className={className} data-print-hide="true">
      ← All events
    </Link>
  );
}
