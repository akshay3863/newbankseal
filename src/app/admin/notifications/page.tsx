import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';
import { Pagination } from '@/components/ui/pagination';
import { DELIVERY_STATUS_LABEL, EVENT_LABEL, type DeliveryStatus } from '@/domain/admin/notification';
import { DataTable } from '@/features/admin/components/data-table';
import { formatDateTime } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { adminDeliveryQuerySchema } from '@/lib/validation/admin-notification';
import { requirePagePermission } from '@/server/auth/current-user';
import { listDeliveries, previewEmails } from '@/server/services/admin/notification-admin-service';

export const metadata: Metadata = { title: 'Emails' };

const TONE: Record<DeliveryStatus, 'success' | 'danger' | 'warning' | 'neutral'> = {
  sent: 'success',
  failed: 'danger',
  suppressed: 'warning',
  pending: 'neutral',
};
const STATUSES = Object.entries(DELIVERY_STATUS_LABEL).map(([value, label]) => ({ value, label }));

export default async function AdminNotificationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('notification:read_any', '/admin/notifications');
  const params = await searchParams;
  const query = readSearchParams(adminDeliveryQuerySchema, params);
  const [log, previews] = await Promise.all([listDeliveries(session, query), previewEmails(session)]);

  return (
    <SectionPage title="Emails" description="Reminders and new-listing emails. They are sent by the daily jobs, never from here.">
      <form key={query.status} className="mb-4 flex max-w-sm gap-3">
        <FormSelect name="status" aria-label="Status" options={STATUSES} defaultValue={query.status} noChoice="Any status" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <DataTable label="Emails" columns={['To', 'Email', 'Status', 'When']} empty="No emails yet.">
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

      <h2 className="mt-block mb-3 text-h5 font-bold text-ink-900">Templates</h2>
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
