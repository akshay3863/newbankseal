'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { FormSelect } from '@/components/ui/form-select';
import { Textarea } from '@/components/ui/input';
import type { AdminApplication } from '@/domain/admin/content';
import { APPLICATION_STATUS_LABEL } from '@/domain/job';
import { formatDateTime } from '@/lib/format';
import { text, useApiRequest } from '@/lib/use-api-request';

const STATUSES = Object.entries(APPLICATION_STATUS_LABEL).map(([value, label]) => ({ value, label }));

/** One person's application: who they are, their CV, and where it stands. They can see the status. */
export function ApplicationCard({ application }: { application: AdminApplication }) {
  const router = useRouter();
  const { send, pending, error } = useApiRequest();
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const body = { status: text(form, 'status'), note: text(form, 'note') ?? '' };
    if (!(await send(`/api/admin/applications/${application.id}`, { method: 'PATCH', body }))) return;
    setSaved(true);
    router.refresh();
  }

  return (
    <Card className="grid gap-block p-card lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-3 text-sm text-ink-600">
        <h2 className="flex flex-wrap items-center gap-2 text-h5 font-bold text-ink-900">
          {application.fullName}
          <Badge tone="brand">{APPLICATION_STATUS_LABEL[application.status]}</Badge>
        </h2>
        <p>
          {application.job.title} · {formatDateTime(application.appliedAt)}
        </p>
        <p>
          <a href={`mailto:${application.email}`} className="text-brand-600 hover:underline">
            {application.email}
          </a>{' '}
          ·{' '}
          <a href={`tel:${application.phone}`} className="text-brand-600 hover:underline">
            {application.phone}
          </a>
        </p>
        {application.message ? <p className="whitespace-pre-line text-ink-700">{application.message}</p> : null}
        {application.resume ? (
          <Button asChild variant="soft" size="sm">
            <a href={`/files/${application.resume.id}`}>Download CV</a>
          </Button>
        ) : (
          <p>No CV</p>
        )}
      </div>
      <form method="post" onSubmit={onSubmit} className="space-y-3">
        <FormAlert message={error} />
        <FormSelect name="status" aria-label={`Status of ${application.fullName}`} options={STATUSES} defaultValue={application.status} />
        <Textarea
          name="note"
          aria-label="Private note"
          placeholder="Private note. The applicant never sees it."
          defaultValue={application.note ?? ''}
          maxLength={2000}
          rows={3}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" size="sm" disabled={pending}>
            Save
          </Button>
          <p role="status" className="text-sm text-success-500">
            {saved ? 'Saved' : ''}
          </p>
        </div>
      </form>
    </Card>
  );
}
