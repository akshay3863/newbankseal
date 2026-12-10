'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { LISTING_GAP, PUBLISH_BLOCKER_LABEL, type AdminListingDetail } from '@/domain/admin/listing';
import type { ListingStatus } from '@/domain/listing-status';
import { useApiRequest } from '@/lib/use-api-request';
import type { ListingStatusAction } from '@/lib/validation/admin-listing';
import { ListingStatusBadge } from './status-badges';

interface Action {
  action: ListingStatusAction;
  label: string;
  confirm?: string;
}

const PUBLISH: Action = { action: 'publish', label: 'Publish' };
const CANCEL: Action = {
  action: 'cancel',
  label: 'Cancel listing',
  confirm: 'Cancel this listing? Use this when the bank withdraws the sale.',
};

/** Mirrors `LISTING_TRANSITIONS`; the server has the final say. */
const ACTIONS: Record<ListingStatus, Action[]> = {
  DRAFT: [PUBLISH, CANCEL],
  PUBLISHED: [
    { action: 'unpublish', label: 'Unpublish', confirm: 'Take this listing off the site?' },
    { action: 'close', label: 'Mark as closed', confirm: 'Close this listing? Use this when the bank confirms the sale concluded.' },
    CANCEL,
  ],
  CLOSED: [{ action: 'publish', label: 'Re-open' }],
  CANCELLED: [{ action: 'reinstate', label: 'Reinstate as draft' }],
};

export function ListingStatusPanel({ listing }: { listing: AdminListingDetail }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();

  async function run({ action, confirm }: Action) {
    if (confirm && !window.confirm(confirm)) return;
    if (await send(`/api/admin/listings/${listing.id}/status`, { body: { action } })) router.refresh();
  }

  async function remove() {
    if (!window.confirm('Delete this listing? This cannot be undone.')) return;
    if (await send(`/api/admin/listings/${listing.id}`, { method: 'DELETE' })) router.push('/admin/listings');
  }

  const blockers = fieldErrors.publish ?? listing.publishBlockers.map((blocker) => PUBLISH_BLOCKER_LABEL[blocker]);

  return (
    <Card className="space-y-4 p-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Status</h2>
        <ListingStatusBadge status={listing.status} />
      </div>

      <FormAlert message={error} />
      {listing.status === 'DRAFT' && blockers.length > 0 ? (
        <div className="text-sm text-ink-600">
          <p className="font-medium text-ink-800">Before you can publish:</p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {blockers.map((blocker) => (
              <li key={blocker}>{blocker}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {listing.gaps.length > 0 ? (
        <div className="text-sm text-ink-600">
          <p className="font-medium text-ink-800">
            {listing.status === 'PUBLISHED' ? 'Missing from the public page:' : 'Recommended, so no section of the page is empty:'}
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-5">
            {listing.gaps.map((gap) => (
              <li key={gap}>
                <a href={`#${LISTING_GAP[gap].section}`} className="text-brand-600 hover:underline">
                  {LISTING_GAP[gap].label}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-success-500">Every detail is filled in.</p>
      )}

      <div className="flex flex-col gap-2">
        {ACTIONS[listing.status].map((action) => (
          <Button
            key={action.action}
            variant={action.action === 'publish' ? 'primary' : 'outline'}
            disabled={pending}
            onClick={() => run(action)}
          >
            {action.label}
          </Button>
        ))}
        {listing.status === 'PUBLISHED' ? (
          <Button asChild variant="ghost">
            <Link href={`/listings/${listing.slug}`}>View on site</Link>
          </Button>
        ) : (
          <Button variant="ghost" className="text-danger-500" disabled={pending} onClick={remove}>
            Delete
          </Button>
        )}
      </div>
    </Card>
  );
}
