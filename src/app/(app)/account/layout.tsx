import type { Metadata } from 'next';
import { Container } from '@/components/ui/container';
import { SectionNav } from '@/components/layout/section-nav';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export const dynamic = 'force-dynamic';

/** Frame only. Each page checks the session itself: see `requirePagePermission`. */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  return (
    <Container className="grid gap-block py-block lg:grid-cols-[13rem_minmax(0,1fr)]">
      <SectionNav section="account" label="Account" />
      <div className="min-w-0">{children}</div>
    </Container>
  );
}
