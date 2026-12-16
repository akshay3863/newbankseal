'use client';

import { Analytics } from '@vercel/analytics/next';
import { SpeedInsights } from '@vercel/speed-insights/next';

/**
 * Kept out of Vercel's figures, for the same reasons as Google Analytics (`analytics.tsx`):
 * staff pages, and pages opened from an emailed link whose URL carries a token.
 */
const EXCLUDED = ['/admin', '/reset-password', '/verify-email', '/unsubscribe'];

/**
 * Returns the URL to report, or null to drop the event.
 *
 * Vercel records the full URL. The query string is removed from every report, not just
 * the excluded pages: it is where a token, an email address or a search a visitor typed
 * would sit, and the path alone is what the dashboards group by.
 */
function reportableUrl(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const { pathname } = url;
  if (EXCLUDED.some((path) => pathname === path || pathname.startsWith(`${path}/`))) return null;
  url.search = '';
  url.hash = '';
  return url.toString();
}

/**
 * Vercel Web Analytics and Speed Insights. Both are cookieless and report to our own
 * origin (`/_vercel/*`), so `connect-src 'self'` covers them; their loader script is
 * added by our nonce'd bundle, which `'strict-dynamic'` admits. Neither sends anything
 * outside a Vercel deployment.
 */
export function VercelInsights() {
  return (
    <>
      <Analytics
        beforeSend={(event) => {
          const url = reportableUrl(event.url);
          return url ? { ...event, url } : null;
        }}
      />
      <SpeedInsights
        beforeSend={(event) => {
          const url = reportableUrl(event.url);
          return url ? { ...event, url } : null;
        }}
      />
    </>
  );
}
