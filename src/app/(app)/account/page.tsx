import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Card } from '@/components/ui/card';
import { ListingRow } from '@/features/explore/components/listing-row';
import { formatCount } from '@/lib/format';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { getAccountOverview } from '@/server/services/account-service';

export const metadata: Metadata = { title: 'My account' };

export default async function AccountPage() {
  const session = await requireSessionOrRedirect('/account');
  const overview = await getAccountOverview(session);

  const figures = [
    { label: 'Saved properties', value: formatCount(overview.savedCount), href: '/account/saved-properties' },
    { label: 'Saved searches', value: formatCount(overview.searchCount), href: '/account/saved-searches' },
    { label: 'Auction reminders', value: overview.remindersOn ? 'On' : 'Off', href: '/account/notifications' },
    { label: 'New listing alerts', value: overview.digestsOn ? 'On' : 'Off', href: '/account/notifications' },
  ];

  return (
    <SectionPage title={`Welcome, ${session.user.fullName.split(' ')[0]}`} description={session.user.email}>
      {session.user.emailVerifiedAt ? null : (
        <Card className="mb-gap p-card text-sm text-ink-700">
          Confirm your email address so we can reach you about auctions.{' '}
          <Link href="/verify-email" className="font-semibold text-brand-600 hover:underline">
            Confirm it now
          </Link>
        </Card>
      )}

      <ul className="grid grid-cols-2 gap-gap xl:grid-cols-4">
        {figures.map((figure) => (
          <li key={figure.label}>
            <Link href={figure.href} className="block h-full rounded-card">
              <Card className="h-full p-card transition-shadow hover:shadow-lift">
                <p className="font-display text-h4 font-extrabold text-ink-900">{figure.value}</p>
                <p className="mt-1 text-sm text-ink-500">{figure.label}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-block mb-3 text-h5 font-bold text-ink-900">Your next auctions</h2>
      {overview.upcoming.length === 0 ? (
        <Card className="p-card text-sm text-ink-500">
          Save a property to follow its auction here.{' '}
          <Link href="/explore" className="font-medium text-brand-600 hover:underline">
            Browse auctions
          </Link>
        </Card>
      ) : (
        <div className="space-y-3">
          {overview.upcoming.map((listing) => (
            <ListingRow key={listing.id} listing={listing} />
          ))}
        </div>
      )}
    </SectionPage>
  );
}
