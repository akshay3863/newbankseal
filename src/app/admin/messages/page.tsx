import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';
import { Pagination } from '@/components/ui/pagination';
import { MESSAGE_STATUS_LABEL } from '@/domain/message';
import { MessageCard } from '@/features/admin/components/message-card';
import { formatCount } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { messageQuerySchema } from '@/lib/validation/content';
import { requirePagePermission } from '@/server/auth/current-user';
import { listMessages } from '@/server/services/admin/message-admin-service';

export const metadata: Metadata = { title: 'Messages' };

const STATUSES = Object.entries(MESSAGE_STATUS_LABEL).map(([value, label]) => ({ value, label }));

export default async function AdminMessagesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('enquiry:manage', '/admin/messages');
  const params = await searchParams;
  const query = readSearchParams(messageQuerySchema, params);
  const result = await listMessages(session, query);

  return (
    <SectionPage title="Messages" description={`${formatCount(result.total)} ${result.total === 1 ? 'message' : 'messages'}`}>
      <form key={query.status} className="mb-4 flex max-w-sm gap-3">
        <FormSelect name="status" aria-label="Status" options={STATUSES} defaultValue={query.status} noChoice="Any status" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <div className="space-y-gap">
        {result.items.map((message) => (
          <MessageCard key={message.id} message={message} />
        ))}
        {result.total === 0 ? <Card className="p-card text-center text-sm text-ink-500">No messages.</Card> : null}
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(page) => withParams('/admin/messages', params, { page })} />
      </div>
    </SectionPage>
  );
}
