import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { APPLICATION_STATUS_LABEL } from '@/domain/job';
import { formatDate } from '@/lib/format';
import { requireSessionOrRedirect } from '@/server/auth/current-user';
import { getMyApplications } from '@/server/services/job-service';

export const metadata: Metadata = { title: 'Job applications' };

export default async function MyApplicationsPage() {
  const session = await requireSessionOrRedirect('/account/applications');
  const applications = await getMyApplications(session);

  return (
    <SectionPage
      title="Job applications"
      action={
        <Button asChild variant="outline">
          <Link href="/careers">See open jobs</Link>
        </Button>
      }
    >
      <Card className="divide-y divide-border-subtle">
        {applications.length === 0 ? <p className="p-card text-sm text-ink-500">Jobs you apply for will appear here.</p> : null}
        {applications.map(({ id, job, status, appliedAt }) => (
          <div key={id} className="flex flex-wrap items-center justify-between gap-3 p-card">
            <div>
              {/* `from` gives the job page a breadcrumb that leads back here. */}
              <Link href={`/careers/${job.slug}?from=applications`} className="font-semibold text-ink-900 hover:text-brand-600 hover:underline">
                {job.title}
              </Link>
              <p className="mt-1 text-sm text-ink-500">
                {job.city} · Applied {formatDate(appliedAt)}
              </p>
            </div>
            <Badge size="md" tone={status === 'rejected' ? 'neutral' : status === 'hired' || status === 'shortlisted' ? 'success' : 'brand'}>
              {APPLICATION_STATUS_LABEL[status]}
            </Badge>
          </div>
        ))}
      </Card>
    </SectionPage>
  );
}
