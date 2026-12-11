import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import {
  ENQUIRY_STATUS_LABEL,
  ROLE_LABEL,
  USER_STATUS_LABEL,
  type AdminUserDetail,
  type AdminUserListingRef,
} from '@/domain/admin/user';
import type { ListingStatus } from '@/domain/listing-status';
import { formatDate } from '@/lib/format';
import { ListingStatusBadge } from './status-badges';

/** The body of the user popup. Server-rendered; it only lays out what the page passes in. */
export function UserDetail({ user }: { user: AdminUserDetail }) {
  const phone = user.phone ?? user.enquiryPhone;

  return (
    <div className="space-y-6">
      <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <Fact label="Email">
          <a href={`mailto:${user.email}`} className="break-all text-brand-600 hover:underline">
            {user.email}
          </a>
          {user.emailVerified ? null : <span className="ml-1 text-meta text-ink-500">(not confirmed)</span>}
        </Fact>
        <Fact label="Mobile number">
          {phone ? (
            <>
              <a href={`tel:${phone}`} className="text-brand-600 hover:underline">
                {phone}
              </a>
              {user.phone ? null : <span className="ml-1 text-meta text-ink-500">(from an enquiry)</span>}
            </>
          ) : (
            <span className="text-ink-500">Not provided</span>
          )}
        </Fact>
        <Fact label="Location">
          {user.city || user.state ? (
            [user.city, user.state].filter(Boolean).join(', ')
          ) : (
            <span className="text-ink-500">Not given</span>
          )}
        </Fact>
        <Fact label="Cities of interest">
          {user.cities.length > 0 ? (
            user.cities.map((city) => city.name).join(', ')
          ) : (
            <span className="text-ink-500">None yet</span>
          )}
        </Fact>
        <Fact label="Status">
          <span className="inline-flex flex-wrap gap-1">
            <Badge tone={user.status === 'active' ? 'success' : 'warning'}>{USER_STATUS_LABEL[user.status]}</Badge>
            {user.locked ? <Badge tone="danger">Locked out</Badge> : null}
          </span>
        </Fact>
        <Fact label="Role">{ROLE_LABEL[user.role]}</Fact>
        <Fact label="Marketing emails">{user.marketingOptIn ? 'Opted in' : 'Not opted in'}</Fact>
        <Fact label="Registered">{formatDate(user.createdAt)}</Fact>
        <Fact label="Last sign-in">{user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Never'}</Fact>
        <Fact label="Saved searches">{user.savedSearchCount}</Fact>
      </dl>

      <ListingList
        title="Interested properties"
        hint="Enquiries sent while signed in"
        empty="No enquiries yet."
        items={user.interestedListings.map((item) => ({
          ...item,
          extra: <Badge tone={item.enquiryStatus === 'new' ? 'brand' : 'neutral'}>{ENQUIRY_STATUS_LABEL[item.enquiryStatus]}</Badge>,
        }))}
      />

      <ListingList title="Saved properties" empty="No saved properties." items={user.savedListings} />
    </div>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-meta text-ink-500">{label}</dt>
      <dd className="mt-0.5 text-body text-ink-900">{children}</dd>
    </div>
  );
}

function ListingList({
  title,
  hint,
  empty,
  items,
}: {
  title: string;
  hint?: string;
  empty: string;
  items: ReadonlyArray<AdminUserListingRef & { extra?: React.ReactNode }>;
}) {
  return (
    <section>
      <h3 className="text-sm font-bold text-ink-900">
        {title} <span className="font-normal text-ink-500">({items.length})</span>
      </h3>
      {hint ? <p className="text-meta text-ink-500">{hint}</p> : null}
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-ink-500">{empty}</p>
      ) : (
        <ul className="mt-2 divide-y divide-border-subtle rounded-card border border-border-subtle">
          {items.map((item) => (
            <li key={`${item.id}-${item.at}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2.5">
              <div className="min-w-0">
                <Link href={`/admin/listings/${item.id}`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                  {item.title}
                </Link>
                <p className="text-meta text-ink-500">
                  {item.cityName} · {formatDate(item.at)}
                </p>
              </div>
              <span className="flex shrink-0 items-center gap-1">
                {item.extra}
                <ListingStatusBadge status={item.status.toUpperCase() as ListingStatus} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
