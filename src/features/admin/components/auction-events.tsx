'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { FormAlert } from '@/components/ui/form-alert';
import { Input } from '@/components/ui/input';
import type { AdminAuctionEvent, AdminListingDetail } from '@/domain/admin/listing';
import { formatDateTime, formatInr } from '@/lib/format';
import { number, text, useApiRequest } from '@/lib/use-api-request';
import { createAuctionEventSchema, toIstInputValue, updateAuctionEventSchema } from '@/lib/validation/admin-listing';
import { AuctionStatusBadge } from './status-badges';

/** Every auction this listing has had. A re-offer is a new one; the old ones stay as history. */
export function AuctionEvents({ listing }: { listing: AdminListingDetail }) {
  const [editing, setEditing] = useState<string | null>(listing.auctions.length === 0 ? 'new' : null);

  return (
    <Card className="p-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Auctions</h2>
        {editing === 'new' ? null : (
          <Button variant="soft" size="sm" onClick={() => setEditing('new')}>
            Add auction
          </Button>
        )}
      </div>

      {editing === 'new' ? <AuctionForm listingId={listing.id} onDone={() => setEditing(null)} /> : null}

      <ul className="mt-4 divide-y divide-border-subtle">
        {[...listing.auctions].reverse().map((event) => (
          <li key={event.id} className="py-4">
            {editing === event.id ? (
              <AuctionForm listingId={listing.id} event={event} onDone={() => setEditing(null)} />
            ) : (
              <AuctionSummary
                listingId={listing.id}
                event={event}
                shown={event.id === listing.displayAuctionId}
                onEdit={() => setEditing(event.id)}
              />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function AuctionSummary({
  listingId,
  event,
  shown,
  onEdit,
}: {
  listingId: string;
  event: AdminAuctionEvent;
  shown: boolean;
  onEdit: () => void;
}) {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();

  async function cancel() {
    if (!window.confirm('Cancel this auction? Its record is kept, but it cannot be edited again.')) return;
    if (await send(`/api/admin/listings/${listingId}/auctions/${event.id}/cancel`)) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 space-y-1 text-sm text-ink-600">
        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink-900">
          {formatInr(event.reservePriceInr)}
          <AuctionStatusBadge status={event.status} />
          {event.isReauction ? <Badge>Re-auction</Badge> : null}
          {shown ? <Badge tone="brand">Shown on site</Badge> : null}
        </p>
        <p>
          {event.startsAt ? formatDateTime(event.startsAt) : 'Date to be announced'} · EMD {formatInr(event.emdAmountInr)} ·{' '}
          {event.bankName}
        </p>
        <p className="truncate">
          {event.source ? (
            <a href={event.source.noticeUrl} target="_blank" rel="noopener noreferrer" className="text-brand-600 hover:underline">
              Bank notice
            </a>
          ) : (
            'No bank notice linked'
          )}
        </p>
        <FormAlert message={error} />
      </div>
      {event.status === 'CANCELLED' ? null : (
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={onEdit}>
            Edit
          </Button>
          {event.status === 'ENDED' ? null : (
            <Button variant="ghost" size="sm" className="text-danger-500" disabled={pending} onClick={cancel}>
              Cancel
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function AuctionForm({ listingId, event, onDone }: { listingId: string; event?: AdminAuctionEvent; onDone: () => void }) {
  const router = useRouter();
  const { send, pending, error, fieldErrors } = useApiRequest();
  const locked = event?.termsLocked ?? false;

  async function onSubmit(submit: FormEvent<HTMLFormElement>) {
    submit.preventDefault();
    const form = new FormData(submit.currentTarget);
    const date = (name: string) => text(form, name) || null;
    const provenance = {
      noticeUrl: text(form, 'noticeUrl') || null,
      sourceReference: text(form, 'sourceReference') ?? null,
      lastVerifiedAt: date('lastVerifiedAt'),
      publicContact: text(form, 'publicContact') ?? null,
    };
    const body = locked
      ? provenance
      : {
          reservePriceInr: number(form, 'reservePriceInr') ?? undefined,
          emdAmountInr: number(form, 'emdAmountInr') ?? undefined,
          bidIncrementInr: number(form, 'bidIncrementInr'),
          startsAt: date('startsAt'),
          endsAt: date('endsAt'),
          emdDeadlineAt: date('emdDeadlineAt'),
          ...provenance,
        };

    const base = `/api/admin/listings/${listingId}/auctions`;
    const result = event
      ? await send(`${base}/${event.id}`, { method: 'PATCH', body, schema: updateAuctionEventSchema })
      : await send(base, { body, schema: createAuctionEventSchema });
    if (!result) return;
    onDone();
    router.refresh();
  }

  const input = (name: string, label: string, props: React.ComponentProps<typeof Input>, hint?: string) => (
    <Field label={label} hint={hint} error={fieldErrors[name]?.[0]} required={props.required}>
      {(field) => <Input {...field} name={name} {...props} />}
    </Field>
  );
  const money = { type: 'number', inputMode: 'numeric', min: 0, step: 1, disabled: locked } as const;
  const when = { type: 'datetime-local', disabled: locked } as const;

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="mt-4 rounded-card bg-ink-50 p-card">
      <FormAlert message={error} />
      {locked ? (
        <p className="mb-4 text-sm text-ink-600">
          This auction has started, so its price and dates are history. For a re-offer, add a new auction.
        </p>
      ) : null}
      <div className="grid gap-5 sm:grid-cols-2">
        {input('reservePriceInr', 'Reserve price (₹)', { ...money, defaultValue: event?.reservePriceInr, required: true })}
        {input('emdAmountInr', 'EMD (₹)', { ...money, defaultValue: event?.emdAmountInr, required: true })}
        {input('startsAt', 'Starts (IST)', { ...when, defaultValue: toIstInputValue(event?.startsAt ?? null) }, 'Leave empty if not announced.')}
        {input('endsAt', 'Ends (IST)', { ...when, defaultValue: toIstInputValue(event?.endsAt ?? null) })}
        {input('emdDeadlineAt', 'EMD deadline (IST)', { ...when, defaultValue: toIstInputValue(event?.emdDeadlineAt ?? null) })}
        {input('bidIncrementInr', 'Bid increment (₹)', { ...money, defaultValue: event?.bidIncrementInr ?? '' })}
        {input('noticeUrl', "Link to the bank's notice", { type: 'url', defaultValue: event?.source?.noticeUrl ?? '', placeholder: 'https://' }, 'Required before publishing.')}
        {input('sourceReference', 'Notice reference', { defaultValue: event?.source?.reference ?? '', maxLength: 120 })}
        {input('lastVerifiedAt', 'Checked against the notice (IST)', { type: 'datetime-local', defaultValue: toIstInputValue(event?.source?.lastVerifiedAt ?? null) })}
        {input('publicContact', 'Contact printed in the notice', { defaultValue: event?.publicContact ?? '', maxLength: 300 })}
      </div>
      <div className="mt-5 flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'Saving…' : event ? 'Save auction' : 'Add auction'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Close
        </Button>
      </div>
    </form>
  );
}
