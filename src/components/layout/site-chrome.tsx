'use client';

import { usePathname } from 'next/navigation';
import { siteConfig } from '@/lib/site-config';

/**
 * Places the site header and footer around the page, except on the routes listed in
 * `siteConfig.chromelessPaths`. Today that means the sign-in and sign-up split screen,
 * whose brand panel runs floor to ceiling. A nav bar there only offers a way off the form.
 *
 * Why a path check in the root layout rather than a `(site)` route group with its own
 * layout: that group would have to hold every public page. It would move files other
 * workstreams own (01A §5), and it would take the header off the root 404 and error
 * pages, which render only inside the root layout.
 *
 * The header and footer arrive as slots that are already rendered, so they stay Server
 * Components and the session is still resolved on the server. On a chromeless route
 * they are rendered and then dropped here. That costs no extra query, because
 * `getCurrentSession` is memoised per request and the page reads it anyway.
 *
 * `usePathname` resolves during server rendering, so the first HTML already leaves
 * the chrome out, with or without JavaScript. The chrome returns on client navigation
 * away from these routes.
 */
export function SiteChrome({
  header,
  footer,
  children,
}: {
  header: React.ReactNode;
  footer: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const chromeless = siteConfig.chromelessPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );

  return (
    <>
      {chromeless ? null : header}
      {children}
      {chromeless ? null : footer}
    </>
  );
}
