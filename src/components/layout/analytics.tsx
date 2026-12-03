'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect } from 'react';
import { track, type AnalyticsEvent } from '@/lib/analytics';

/** Never loaded here: staff pages, and pages opened from an emailed link with a token in it. */
const EXCLUDED = ['/admin', '/reset-password', '/verify-email'];

/**
 * Google Analytics, rendered only when a measurement id is configured.
 *
 * Added to the page by script rather than as a tag, so the Content-Security-Policy's
 * `strict-dynamic` covers it. Links and buttons rendered on the server report a click by
 * carrying `data-track="<event>"`.
 */
export function Analytics({ measurementId }: { measurementId: string }) {
  const pathname = usePathname();
  const excluded = EXCLUDED.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  // A layout effect runs before the page's own effects, which may already have views to report.
  useLayoutEffect(() => {
    if (excluded || window.gtag) return;
    const queue: unknown[] = (window.dataLayer = window.dataLayer ?? []);
    window.gtag = function gtag() {
      // Google's loader recognises the `arguments` object itself, not an array of them.
      // eslint-disable-next-line prefer-rest-params
      queue.push(arguments);
    };
    window.gtag('js', new Date());
    window.gtag('config', measurementId);

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  }, [excluded, measurementId]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const name = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-track]')?.dataset.track : undefined;
      if (name) track(name as AnalyticsEvent);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  return null;
}

/** Reports that a page was seen. Give it a `key` when the page can change without remounting. */
export function TrackView({ event, listing }: { event: AnalyticsEvent; listing?: string }) {
  useEffect(() => track(event, listing ? { listing } : {}), [event, listing]);
  return null;
}
