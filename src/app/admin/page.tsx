import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { SectionPage } from '@/components/layout/section-page';
import { formatCount, formatDateTime } from '@/lib/format';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminListingStats, getRecentActivity } from '@/server/services/admin/listing-admin-service';

export default async function AdminOverviewPage() {
  const session = await requirePagePermission('admin:access', '/admin');
  const [stats, activity] = await Promise.all([getAdminListingStats(session), getRecentActivity(session)]);

  const figures = [
    { label: 'Published', value: stats.byStatus.PUBLISHED, href: '/admin/listings?status=published' },
    { label: 'Drafts', value: stats.byStatus.DRAFT, href: '/admin/listings?status=draft' },
    { label: 'Upcoming auctions', value: stats.publishedByAuctionStatus.UPCOMING, href: '/admin/listings?status=published&auctionStatus=upcoming' },
    { label: 'Live now', value: stats.publishedByAuctionStatus.LIVE, href: '/admin/listings?status=published&auctionStatus=live' },
    { label: 'Auction ended', value: stats.publishedByAuctionStatus.ENDED, href: '/admin/listings?status=published&auctionStatus=ended' },
  ];

  return (
    <SectionPage
      title="Overview"
      action={
        <Button asChild>
          <Link href="/admin/listings/new">New listing</Link>
        </Button>
      }
    >
      <ul className="grid grid-cols-2 gap-gap lg:grid-cols-5">
        {figures.map((figure) => (
          <li key={figure.label}>
            <Link href={figure.href} className="block h-full rounded-card">
              <Card className="h-full p-card transition-shadow hover:shadow-lift">
                <p className="font-display text-h3 font-extrabold text-ink-900">{formatCount(figure.value)}</p>
                <p className="mt-1 text-sm text-ink-500">{figure.label}</p>
              </Card>
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-block mb-3 text-h5 font-bold text-ink-900">Latest activity</h2>
      <Card className="divide-y divide-border-subtle">
        {activity.length === 0 ? <p className="p-card text-sm text-ink-500">Changes to listings will appear here.</p> : null}
        {activity.map((entry) => (
          <div key={entry.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-card py-3 text-sm">
            <p className="min-w-0 text-ink-600">
              <span className="font-medium text-ink-900">{entry.actorName ?? 'Someone'}</span> · {entry.label}
              {entry.listing ? (
                <>
                  {': '}
                  <Link href={`/admin/listings/${entry.listing.id}/edit`} className="text-brand-600 hover:underline">
                    {entry.listing.title}
                  </Link>
                </>
              ) : null}
            </p>
            <time dateTime={entry.createdAt} className="text-xs text-ink-500">
              {formatDateTime(entry.createdAt)}
            </time>
          </div>
        ))}
      </Card>
    </SectionPage>
  );
}
