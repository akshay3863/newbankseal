import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Pagination } from '@/components/ui/pagination';
import { ARTICLE_SECTION } from '@/domain/listing';
import { DataTable } from '@/features/admin/components/data-table';
import { formatDate } from '@/lib/format';
import { readSearchParams, type SearchParams } from '@/lib/search-params';
import { contentQuerySchema } from '@/lib/validation/content';
import { requirePagePermission } from '@/server/auth/current-user';
import { listArticles } from '@/server/services/admin/content-admin-service';

export const metadata: Metadata = { title: 'Articles' };

export default async function AdminArticlesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('content:manage', '/admin/articles');
  const { page } = readSearchParams(contentQuerySchema, await searchParams);
  const result = await listArticles(session, page);

  return (
    <SectionPage
      title="Articles"
      action={
        <Button asChild>
          <Link href="/admin/articles/new">New article</Link>
        </Button>
      }
    >
      <DataTable label="Articles" columns={['Article', 'Section', 'Status', 'Updated']} empty="Nothing here yet.">
        {result.items.map((row) => (
          <tr key={row.id}>
            <td>
              <Link href={`/admin/articles/${row.id}`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                {row.title}
              </Link>
            </td>
            <td className="whitespace-nowrap">{ARTICLE_SECTION[row.kind].label}</td>
            <td className="whitespace-nowrap">
              <Badge tone={row.publishedAt ? 'success' : 'neutral'}>{row.publishedAt ? 'Published' : 'Draft'}</Badge>
            </td>
            <td className="whitespace-nowrap text-ink-500">{formatDate(row.updatedAt)}</td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(next) => `/admin/articles?page=${next}`} />
    </SectionPage>
  );
}
