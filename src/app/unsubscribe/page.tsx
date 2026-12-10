import type { Metadata } from 'next';
import Link from 'next/link';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { UnsubscribeButton } from '@/features/account/components/unsubscribe-button';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { unsubscribeQuerySchema } from '@/lib/validation/account';
import { readUnsubscribeToken } from '@/server/email/unsubscribe';

export const metadata: Metadata = { title: 'Stop emails', robots: { index: false, follow: false } };

export const dynamic = 'force-dynamic';

const NAME = {
  auctionReminders: 'auction reminders',
  savedSearchDigests: 'emails about new listings',
  announcements: 'news and offers',
};

/** Works signed out and on any device. Nothing changes until the button is pressed: scanners open links. */
export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { token } = readSearchParams(unsubscribeQuerySchema, await searchParams);
  const target = await readUnsubscribeToken(token);

  return (
    <Container className="py-section-lg">
      <Card className="mx-auto max-w-md p-card text-center">
        {target && token ? (
          <UnsubscribeButton token={token} name={NAME[target.kind]} />
        ) : (
          <>
            <h1 className="text-h4 font-extrabold text-ink-900">This link is incomplete</h1>
            <p className="mt-2 text-sm text-ink-500">
              Open it from the email again, or{' '}
              <Link href="/account/notifications" className="font-medium text-brand-600 hover:underline">
                change your email settings
              </Link>
              .
            </p>
          </>
        )}
      </Card>
    </Container>
  );
}
