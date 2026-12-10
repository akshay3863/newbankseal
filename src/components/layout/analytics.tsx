'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect } from 'react';
import {
  isAnalyticsEvent,
  isStaffBrowser,
  markStaffBrowser,
  sanitizeAnalyticsValue,
  track,
  type AnalyticsEvent,
  type AnalyticsParams,
} from '@/lib/analytics';

/** Never loaded here: staff pages, and pages opened from an emailed link with a token in it. */
const EXCLUDED = ['/admin', '/reset-password', '/verify-email'];

export type VisitorType = 'member' | 'guest';

/**
 * Google Analytics, rendered only when a measurement id is configured.
 *
 * Who is counted is decided on the server (`AnalyticsBoundary`): signed-in users and
 * signed-out visitors are; anyone with admin access is not, on any page. For them this
 * component still renders, to switch off a tag an earlier signed-out page may already
 * have loaded — GA's own `ga-disable-<id>` flag stops it sending anything further.
 *
 * Added to the page by script rather than as a tag, so the Content-Security-Policy's
 * `strict-dynamic` covers it. Links and buttons rendered on the server report a click by
 * carrying `data-track="<event>"`, with parameters as `data-track-<param>`.
 */
export function Analytics({
  measurementId,
  visitor,
}: {
  measurementId: string;
  /** Null for staff: nothing is measured. */
  visitor: VisitorType | null;
}) {
  const pathname = usePathname();
  const excluded = EXCLUDED.some((path) => pathname === path || pathname.startsWith(`${path}/`));

  // A layout effect runs before the page's own effects, which may already have views to report.
  useLayoutEffect(() => {
    if (visitor === null || isStaffBrowser()) {
      markStaffBrowser(measurementId);
      return;
    }
    if (excluded || window.gtag) return;

    const queue: unknown[] = (window.dataLayer = window.dataLayer ?? []);
    window.gtag = function gtag() {
      // Google's loader recognises the `arguments` object itself, not an array of them.
      // eslint-disable-next-line prefer-rest-params
      queue.push(arguments);
    };
    window.gtag('js', new Date());
    // Lets the admin split figures into signed-in members and guests. A category, not
    // an identity: no user id is ever sent.
    window.gtag('set', 'user_properties', { visitor_type: visitor });
    window.gtag('config', measurementId);

    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
    document.head.append(script);
  }, [excluded, measurementId, visitor]);

  useEffect(() => {
    if (visitor === null || isStaffBrowser()) return;
    const onClick = (event: MouseEvent) => {
      if (!(event.target instanceof Element)) return;
      reportTaggedClick(event.target);
      reportUiClick(event.target);
    };
    // Capture phase: a handler that navigates or stops propagation must not hide the click.
    document.addEventListener('click', onClick, { capture: true });
    return () => document.removeEventListener('click', onClick, { capture: true });
  }, [visitor]);

  return null;
}

/** `data-track="share" data-track-method="whatsapp"` → `share { method: 'whatsapp' }`. */
function reportTaggedClick(target: Element): void {
  const tagged = target.closest<HTMLElement>('[data-track]');
  const name = tagged?.dataset.track;
  if (!tagged || !isAnalyticsEvent(name)) return;

  const params: Record<string, string> = {};
  for (const [key, value] of Object.entries(tagged.dataset)) {
    if (!key.startsWith('track') || key === 'track' || key === 'trackLabel' || value === undefined) continue;
    // dataset turns `data-track-file-kind` into `trackFileKind`.
    const param = key
      .slice('track'.length)
      .replace(/^[A-Z]/, (c) => c.toLowerCase())
      .replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
    params[param] = value;
  }
  track(name, params);
}

/**
 * One `ui_click` for every button and link, named by what the visitor saw.
 *
 * The name comes from `data-track-label`, then `aria-label`, then the visible text.
 * Anything inside `[data-analytics-private]` (the account menu, which shows the user's
 * name) is skipped, and `sanitizeAnalyticsValue` blanks anything shaped like an email
 * or a phone number.
 */
function reportUiClick(target: Element): void {
  const element = target.closest<HTMLElement>('a[href], button, [role="button"], summary');
  if (!element || element.closest('[data-analytics-private]')) return;

  const raw = element.dataset.trackLabel ?? element.getAttribute('aria-label') ?? element.textContent ?? '';
  const label = sanitizeAnalyticsValue(raw);
  if (!label) return;

  const params: AnalyticsParams = { element_label: label, element_type: element instanceof HTMLAnchorElement ? 'link' : 'button' };
  if (element instanceof HTMLAnchorElement) {
    const url = new URL(element.href, window.location.href);
    const internal = url.origin === window.location.origin;
    params.link_type = internal ? (url.pathname.startsWith('/files/') ? 'file' : 'internal') : 'outbound';
    // The path only: a query string can hold a search's text, and an outbound share
    // link holds our own URL, which says nothing new.
    params.link_path = internal ? url.pathname : url.hostname;
  }
  track('ui_click', params);
}

/** Reports that a page was seen. Give it a `key` when the page can change without remounting. */
export function TrackView({ event, listing }: { event: AnalyticsEvent; listing?: string }) {
  useEffect(() => track(event, listing ? { listing } : {}), [event, listing]);
  return null;
}
