import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount, formatDate } from '@/lib/format';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { contentQuerySchema } from '@/lib/validation/content';
import { requirePagePermission } from '@/server/auth/current-user';
import { listJobs } from '@/server/services/admin/content-admin-service';

export const metadata: Metadata = { title: 'Jobs' };

export default async function AdminJobsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('content:manage', '/admin/jobs');
  const { page } = readSearchParams(contentQuerySchema, await searchParams);
  const result = await listJobs(session, page);

  return (
    <SectionPage
      title="Jobs"
      action={
        <Button asChild>
          <Link href="/admin/jobs/new">New job</Link>
        </Button>
      }
    >
      <DataTable label="Jobs" columns={['Job', 'Status', 'Applications', 'Updated']} empty="Nothing here yet.">
        {result.items.map((row) => (
          <tr key={row.id}>
            <td>
              <Link href={`/admin/jobs/${row.id}`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                {row.title}
              </Link>
            </td>
            <td className="whitespace-nowrap">
              <Badge tone={row.publishedAt ? 'success' : 'neutral'}>{row.publishedAt ? 'Published' : 'Draft'}</Badge> {row.closesAt && new Date(row.closesAt) < new Date() ? <Badge>Closed</Badge> : null}
            </td>
            <td>
              <Link href={`/admin/applications?job=${row.id}`} className="text-brand-600 hover:underline">
                {formatCount(row.applicationCount)}
              </Link>
            </td>
            <td className="whitespace-nowrap text-ink-500">{formatDate(row.updatedAt)}</td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(next) => `/admin/jobs?page=${next}`} />
    </SectionPage>
  );
}
