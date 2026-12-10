import type { Metadata } from 'next';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { Pagination } from '@/components/ui/pagination';
import { ROLE_LABEL, USER_STATUS_LABEL } from '@/domain/admin/user';
import { SectionPage } from '@/components/layout/section-page';
import { DataTable } from '@/features/admin/components/data-table';
import { UserDetail } from '@/features/admin/components/user-detail';
import { UserDetailDialog } from '@/features/admin/components/user-detail-dialog';
import { formatCount, formatDate } from '@/lib/format';
import { readSearchParams, withParams, type SearchParams } from '@/lib/search-params';
import { adminUserQuerySchema } from '@/lib/validation/admin-user';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminUserDetail, listAdminUsers } from '@/server/services/admin/user-admin-service';

export const metadata: Metadata = { title: 'Users' };

const STATUS_OPTIONS = Object.entries(USER_STATUS_LABEL).map(([value, label]) => ({ value, label }));

export default async function AdminUsersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const session = await requirePagePermission('user:read_any', '/admin/users');
  const params = await searchParams;
  const query = readSearchParams(adminUserQuerySchema, params);
  const [result, viewing] = await Promise.all([
    listAdminUsers(session, query),
    query.view ? getAdminUserDetail(session, query.view) : null,
  ]);
  // The list as it was, without the popup: where closing it returns to.
  const { view: _view, ...listParams } = params;

  return (
    <SectionPage title="Users" description={`${formatCount(result.total)} ${result.total === 1 ? 'user' : 'users'}`}>
      {viewing ? (
        <UserDetailDialog key={viewing.id} title={viewing.fullName} closeHref={withParams('/admin/users', listParams, {})}>
          <UserDetail user={viewing} />
        </UserDetailDialog>
      ) : null}
      <form key={JSON.stringify(query)} className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_13rem_auto]">
        <Input name="q" type="search" aria-label="Search" placeholder="Name or email" defaultValue={query.q} />
        <FormSelect name="status" aria-label="Status" options={STATUS_OPTIONS} defaultValue={query.status} noChoice="Any status" />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      <DataTable label="Users" columns={['User', 'Role', 'Status', 'Registered', 'Last sign-in', 'Details']} empty="No users match.">
        {result.items.map((user) => (
          <tr key={user.id}>
            <td>
              <p className="font-medium text-ink-900">{user.fullName}</p>
              <p className="text-xs text-ink-500">{user.email}</p>
            </td>
            <td>{ROLE_LABEL[user.role]}</td>
            <td className="space-x-1 whitespace-nowrap">
              <Badge tone={user.status === 'active' ? 'success' : 'warning'}>{USER_STATUS_LABEL[user.status]}</Badge>
              {user.emailVerified ? null : <Badge>Email not confirmed</Badge>}
              {user.locked ? <Badge tone="danger">Locked out</Badge> : null}
            </td>
            <td className="whitespace-nowrap">{formatDate(user.createdAt)}</td>
            <td className="whitespace-nowrap">{user.lastLoginAt ? formatDate(user.lastLoginAt) : 'Never'}</td>
            <td>
              <Button asChild variant="outline" size="sm">
                <Link href={withParams('/admin/users', listParams, { view: user.id })} scroll={false} aria-label={`View ${user.fullName}`}>
                  View
                </Link>
              </Button>
            </td>
          </tr>
        ))}
      </DataTable>
      <Pagination page={result.page} totalPages={result.totalPages} hrefFor={(page) => withParams('/admin/users', listParams, { page })} />
    </SectionPage>
  );
}
