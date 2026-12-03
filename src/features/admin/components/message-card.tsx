'use client';

import { useRouter } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import type { AdminMessage } from '@/domain/admin/message';
import { MESSAGE_STATUS_LABEL, type MessageStatus } from '@/domain/message';
import { formatDateTime } from '@/lib/format';
import { siteConfig } from '@/lib/site-config';
import { useApiRequest } from '@/lib/use-api-request';

export function MessageCard({ message }: { message: AdminMessage }) {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();

  async function mark(status: MessageStatus) {
    if (await send(`/api/admin/messages/${message.id}`, { method: 'PATCH', body: { status } })) router.refresh();
  }

  const subject = encodeURIComponent(`Your message to ${siteConfig.name}`);
  return (
    <Card className="space-y-3 p-card text-sm text-ink-600">
      <h2 className="flex flex-wrap items-center gap-2 text-h5 font-bold text-ink-900">
        {message.fullName}
        <Badge tone={message.status === 'new' ? 'brand' : 'neutral'}>{MESSAGE_STATUS_LABEL[message.status]}</Badge>
      </h2>
      <p>
        {[message.email, message.phone, formatDateTime(message.createdAt)].filter(Boolean).join(' · ')}
      </p>
      <p className="break-words whitespace-pre-line text-ink-800">{message.message}</p>
      <FormAlert message={error} />
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="soft">
          <a href={`mailto:${message.email}?subject=${subject}`}>Reply by email</a>
        </Button>
        {(Object.keys(MESSAGE_STATUS_LABEL) as MessageStatus[])
          .filter((status) => status !== message.status)
          .map((status) => (
            <Button key={status} size="sm" variant="outline" disabled={pending} onClick={() => mark(status)}>
              Mark as {MESSAGE_STATUS_LABEL[status].toLowerCase()}
            </Button>
          ))}
      </div>
    </Card>
  );
}
