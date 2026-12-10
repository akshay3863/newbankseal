import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';
import { Pagination } from '@/components/ui/pagination';
import {
  BROADCAST_KIND,
  DELIVERY_STATUS_LABEL,
  EVENT_LABEL,
  type AdminBroadcast,
  type BroadcastTotals,
  type DeliveryStatus,
} from '@/domain/admin/notification';
import { PushSettings } from '@/features/account/components/push-settings';
import { BroadcastForm, ContinueSendingButton } from '@/features/admin/components/broadcast-form';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount, formatDateTime } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { adminDeliveryQuerySchema } from '@/lib/validation/admin-notification';
import { requirePagePermission } from '@/server/auth/current-user';
import { hasPermission } from '@/server/auth/rbac';
import { getPushPublicKey } from '@/server/push';
import { getBroadcastAudience, listBroadcasts } from '@/server/services/admin/broadcast-admin-service';
import { listDeliveries, previewEmails } from '@/server/services/admin/notification-admin-service';

export const metadata: Metadata = { title: 'Notifications' };

const TONE: Record<DeliveryStatus, 'success' | 'danger' | 'warning' | 'neutral'> = {
  sent: 'success',
  failed: 'danger',
  suppressed: 'warning',
  pending: 'neutral',
};
const STATUSES = Object.entries(DELIVERY_STATUS_LABEL).map(([value, label]) => ({ value, label }));

function Totals({ on, totals }: { on: boolean; totals: BroadcastTotals }) {
  if (!on) return <span className="text-ink-400">Not sent</span>;
  const problems = totals.failed + totals.suppressed;
  return (
    <span className="whitespace-nowrap">
      {formatCount(totals.sent)} sent
      {problems > 0 ? <span className="text-ink-500">, {formatCount(problems)} not delivered</span> : null}
    </span>
  );
}

function BroadcastStatus({ broadcast }: { broadcast: AdminBroadcast }) {
  return broadcast.status === 'sent' ? <Badge tone="success">Done</Badge> : <Badge tone="warning">Sending</Badge>;
}

export default async function AdminNotificationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('notification:read_any', '/admin/notifications');
  const canSend = hasPermission(session.user.role, 'notification:send');
  const params = await searchParams;
  const query = readSearchParams(adminDeliveryQuerySchema, params);
  const [log, previews, sent, audience] = await Promise.all([
    listDeliveries(session, query),
    previewEmails(session),
    listBroadcasts(session),
    canSend ? getBroadcastAudience(session) : null,
  ]);
  const pushKey = getPushPublicKey();
  const unfinished = sent.some((broadcast) => broadcast.status === 'sending');

  return (
    <SectionPage
      title="Notifications"
      description="Send a message to your users by email and browser notification, and follow every email the site sends."
    >
      {audience ? (
        <>
          <h2 className="mb-3 text-h5 font-bold text-ink-900">New broadcast</h2>
          <BroadcastForm audience={audience} />
          {pushKey ? (
            <div className="mt-gap max-w-xl">
              <PushSettings publicKey={pushKey} />
              <p className="mt-2 text-xs text-ink-500">Turn this on to receive your own test notifications in this browser.</p>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="mt-block mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h5 font-bold text-ink-900">Sent</h2>
        {canSend && unfinished ? <ContinueSendingButton /> : null}
      </div>
      <DataTable label="Broadcasts" columns={['Broadcast', 'Email', 'Browser', 'Status', 'When']} empty="Nothing sent yet.">
        {sent.map((broadcast) => (
          <tr key={broadcast.id}>
            <td>
              <span className="block font-medium text-ink-900">{broadcast.title}</span>
              <span className="text-xs text-ink-500">
                {BROADCAST_KIND[broadcast.kind].label}
                {broadcast.createdByName ? ` · by ${broadcast.createdByName}` : ''}
              </span>
            </td>
            <td>
              <Totals on={broadcast.sendEmail} totals={broadcast.email} />
            </td>
            <td>
              <Totals on={broadcast.sendPush} totals={broadcast.push} />
            </td>
            <td>
              <BroadcastStatus broadcast={broadcast} />
            </td>
            <td className="whitespace-nowrap text-ink-500">{formatDateTime(broadcast.createdAt)}</td>
          </tr>
        ))}
      </DataTable>

      <h2 className="mt-block mb-3 text-h5 font-bold text-ink-900">Delivery log</h2>
      <form key={query.status} className="mb-4 flex max-w-sm gap-3">
        <FormSelect name="status" aria-label="Status" options={STATUSES} defaultValue={query.status} noChoice="Any status" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <DataTable label="Deliveries" columns={['To', 'Message', 'Status', 'When']} empty="Nothing sent yet.">
        {log.items.map((row) => (
          <tr key={row.id}>
            <td>{row.email}</td>
            <td className="whitespace-nowrap">{EVENT_LABEL[row.eventType] ?? row.eventType}</td>
            <td>
              <Badge tone={TONE[row.status]}>{DELIVERY_STATUS_LABEL[row.status]}</Badge>
              {row.lastError && row.status === 'failed' ? (
                <p className="mt-1 text-xs text-ink-500">
                  {row.lastError}, {row.attempts === 1 ? 'tried once' : `tried ${row.attempts} times`}
                </p>
              ) : null}
            </td>
            <td className="whitespace-nowrap text-ink-500">{formatDateTime(row.createdAt)}</td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={log.page} totalPages={log.totalPages} hrefFor={(page) => withParams('/admin/notifications', params, { page })} />

      <h2 className="mt-block mb-1 text-h5 font-bold text-ink-900">Automatic emails</h2>
      <p className="mb-3 text-sm text-ink-500">Reminders and new-listing emails, sent by the daily jobs to people who asked for them.</p>
      <div className="grid gap-gap lg:grid-cols-2">
        {previews.map((message) => (
          <Card key={message.subject} className="p-card">
            <h3 className="text-sm font-semibold text-ink-900">{message.subject}</h3>
            <p className="mt-3 text-sm break-words whitespace-pre-line text-ink-600">{message.text}</p>
          </Card>
        ))}
      </div>
    </SectionPage>
  );
}
