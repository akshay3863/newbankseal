import type { Metadata } from 'next';
import { Container } from '@/components/ui/container';
import { SectionNav } from '@/components/layout/section-nav';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export const dynamic = 'force-dynamic';

/** Frame only. Each page checks the session itself: see `requirePagePermission`. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <Container className="grid gap-block py-block lg:grid-cols-[13rem_minmax(0,1fr)]">
      {/* Clears the site's sticky header, as the legal pages' contents rail does. */}
      <SectionNav
        section="account"
        label="Account"
        className="lg:top-[calc(var(--spacing-header)_+_var(--spacing-gap))] lg:max-h-[calc(100dvh_-_var(--spacing-header)_-_2_*_var(--spacing-gap))]"
      />
      <div className="min-w-0">{children}</div>
    </Container>
  );
}
