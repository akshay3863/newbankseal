import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { getSessionForChrome } from '@/server/auth/current-user';
import { hasPermission } from '@/server/auth/rbac';
import { siteConfig } from '@/lib/site-config';
import { MainNav } from './main-nav';
import { MobileNav } from './mobile-nav';
import { UserMenu } from './user-menu';
import { Wordmark } from './wordmark';

/**
 * Sticky top bar. Server Component so the signed-in state is resolved before the
 * first paint — no auth flicker, and no session data is shipped to the client
 * beyond the display name and role.
 *
 * Layout follows the design: three groups spaced apart, which leaves the nav sitting
 * between the wordmark and the actions rather than crowded against the logo.
 */
export async function SiteHeader() {
  const session = await getSessionForChrome();

  // The bar is opaque rather than blurred on purpose. `backdrop-filter` makes an
  // element the containing block for its `position: fixed` descendants, which trapped
  // the mobile menu's full-screen backdrop inside the 72px bar. The blur bought very
  // little and cost that.
  return (
    <header className="sticky top-0 z-50 border-b border-border-subtle bg-surface">
      <Container className="flex h-18 items-center justify-between gap-4 sm:gap-6 lg:h-header">
        <Wordmark />

        <MainNav items={siteConfig.primaryNav} className="hidden lg:flex" />

        <div className="flex items-center gap-3">
          {session ? (
            <UserMenu name={session.user.fullName} email={session.user.email} canAdmin={hasPermission(session.user.role, 'admin:access')} />
          ) : (
            // One call to action, not two competing ones: Sign up is the button, Sign in
            // reads as a link. Returning users know where to look; new ones see one
            // obvious next step. The primary sits last so it anchors the bar's right edge.
            // Ghost rather than a bare <Link> keeps the control-height tap target.
            <div className="hidden items-center gap-1 sm:flex">
              <Button asChild variant="ghost">
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button asChild variant="primary">
                <Link href="/sign-up">Sign up</Link>
              </Button>
            </div>
          )}

          <MobileNav items={siteConfig.primaryNav} isAuthenticated={Boolean(session)} />
        </div>
      </Container>
    </header>
  );
}
