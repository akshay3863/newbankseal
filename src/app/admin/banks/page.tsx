import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { BankForm } from '@/features/admin/components/catalog-forms';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount } from '@/lib/format';
import { requirePagePermission } from '@/server/auth/current-user';
import { listAdminBanks } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'Banks' };

export default async function AdminBanksPage() {
  const session = await requirePagePermission('bank:manage', '/admin/banks');
  const banks = await listAdminBanks(session);

  return (
    <SectionPage title="Banks" action={<BankForm />}>
      <DataTable label="Banks" columns={['Bank', 'Published listings', 'Edit']} empty="No banks yet.">
        {banks.map((bank) => (
          <tr key={bank.id}>
            <td>
              <p className="font-medium text-ink-900">{bank.name}</p>
              <p className="text-xs text-ink-500">{bank.slug}</p>
            </td>
            <td className="tabular-nums">{formatCount(bank.listingCount)}</td>
            <td>
              <BankForm bank={bank} />
            </td>
          </tr>
        ))}
      </DataTable>
    </SectionPage>
  );
}
