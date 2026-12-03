import 'server-only';

import type { AdminDelivery } from '@/domain/admin/notification';
import type { PaginatedResult } from '@/domain/api';
import type { AdminDeliveryQuery } from '@/lib/validation/admin-notification';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import type { EmailMessage } from '@/server/email';
import { auctionReminderEmail, savedSearchDigestEmail } from '@/server/email/notification-emails';
import { findRecentListings } from '@/server/repositories/listing-repository';
import { findDeliveries } from '@/server/repositories/notification-repository';

/** `/admin/notifications` (04): read the log and see the templates. Nothing here sends mail. */
export async function listDeliveries(
  session: SessionContext | null,
  query: AdminDeliveryQuery,
): Promise<PaginatedResult<AdminDelivery>> {
  requirePermission(session, 'notification:read_any');
  return findDeliveries(query);
}

/** Each template filled in with current listings, addressed to the admin looking at it. */
export async function previewEmails(session: SessionContext | null): Promise<EmailMessage[]> {
  requirePermission(session, 'notification:read_any');
  const listings = await findRecentListings(3);
  const [first] = listings;
  if (!first) return [];

  const to = { userId: session.user.id, email: session.user.email, fullName: session.user.fullName };
  const startsAt = first.auctionDate ? new Date(first.auctionDate) : new Date();
  return Promise.all([
    auctionReminderEmail(to, {
      startsAt,
      emdDeadlineAt: null,
      listing: { slug: first.slug, title: first.title, cityName: first.locationLabel, bankName: first.bankName },
    }),
    savedSearchDigestEmail(to, { name: 'Example search', filters: { q: 'flat' } }, listings, listings.length),
  ]);
}
