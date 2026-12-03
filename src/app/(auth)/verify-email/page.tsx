import type { Metadata } from 'next';
import { VerifyEmailPanel } from '@/features/auth/components/verify-email-panel';
import { getCurrentSession } from '@/server/auth/current-user';

export const metadata: Metadata = {
  title: 'Confirm your email',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default async function VerifyEmailPage() {
  const session = await getCurrentSession();
  return <VerifyEmailPanel signedIn={session !== null} verified={Boolean(session?.user.emailVerifiedAt)} />;
}
