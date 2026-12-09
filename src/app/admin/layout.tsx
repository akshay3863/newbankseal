import type { Metadata } from 'next';
import { UserMenu } from '@/components/layout/user-menu';
import { Wordmark } from '@/components/layout/wordmark';
import { SectionNav } from '@/components/layout/section-nav';
import { requirePagePermission } from '@/server/auth/current-user';

export const metadata: Metadata = {
  title: { default: 'Admin', template: '%s · Admin' },
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

/** Frame for `/admin`. Every page checks its own permission too: see `requirePagePermission`. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requirePagePermission('admin:access', '/admin');

  return (
    <div className="min-h-dvh bg-surface-muted">
      <header className="border-b border-border-subtle bg-surface">
        <div className="mx-auto flex h-18 max-w-7xl items-center justify-between gap-4 px-gutter">
          <Wordmark />
          <UserMenu name={user.fullName} email={user.email} canAdmin />
        </div>
      </header>
      <div className="mx-auto grid max-w-7xl gap-block px-gutter py-block lg:grid-cols-[12rem_minmax(0,1fr)]">
        {/* Admin's own header is not sticky and scrolls away, so the nav sticks just
            below the top of the window. */}
        <SectionNav
          section="admin"
          label="Admin"
          className="lg:top-[var(--spacing-gap)] lg:max-h-[calc(100dvh_-_2_*_var(--spacing-gap))]"
        />
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
