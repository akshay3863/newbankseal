import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormSelect } from '@/components/ui/form-select';
import { Pagination } from '@/components/ui/pagination';
import { APPLICATION_STATUS_LABEL } from '@/domain/job';
import { ApplicationCard } from '@/features/admin/components/application-card';
import { formatCount } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { applicationQuerySchema } from '@/lib/validation/content';
import { requirePagePermission } from '@/server/auth/current-user';
import { listApplications } from '@/server/services/admin/content-admin-service';

export const metadata: Metadata = { title: 'Job applications' };

const STATUSES = Object.entries(APPLICATION_STATUS_LABEL).map(([value, label]) => ({ value, label }));

export default async function AdminApplicationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('application:manage', '/admin/applications');
  const params = await searchParams;
  const query = readSearchParams(applicationQuerySchema, params);
  const result = await listApplications(session, query);

  return (
    <SectionPage title="Job applications" description={`${formatCount(result.total)} ${result.total === 1 ? 'application' : 'applications'}`}>
      <form key={query.status} className="mb-4 flex max-w-sm gap-3">
        {query.job ? <input type="hidden" name="job" value={query.job} /> : null}
        <FormSelect name="status" aria-label="Status" options={STATUSES} defaultValue={query.status} noChoice="Any status" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <div className="space-y-gap">
        {result.items.map((application) => (
          <ApplicationCard key={application.id} application={application} />
        ))}
        {result.total === 0 ? <Card className="p-card text-center text-sm text-ink-500">No applications match.</Card> : null}
        <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(page) => withParams('/admin/applications', params, { page })} />
      </div>
    </SectionPage>
  );
}
