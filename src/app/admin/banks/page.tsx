import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { BankLogo } from '@/components/ui/bank-logo';
import { Button } from '@/components/ui/button';
import { formatAddress } from '@/domain/bank-branch';
import { DataTable } from '@/features/admin/components/data-table';
import { formatCount } from '@/lib/format';
import { requirePagePermission } from '@/server/auth/current-user';
import { listAdminBanks } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'Banks' };

export default async function AdminBanksPage() {
  const session = await requirePagePermission('bank:manage', '/admin/banks');
  const banks = await listAdminBanks(session);

  return (
    <SectionPage
      title="Banks"
      description="Each bank, its head office and its branches. Branches are grouped by state and city on the bank's page."
      action={
        <Button asChild>
          <Link href="/admin/banks/new">Add bank</Link>
        </Button>
      }
    >
      <DataTable label="Banks" columns={['Bank', 'Head office', 'Branches', 'Published listings']} empty="No banks yet.">
        {banks.map((bank) => (
          <tr key={bank.id}>
            <td>
              <div className="flex items-center gap-3">
                <BankLogo name={bank.name} slug={bank.slug} logoUrl={bank.logoUrl} className="size-9" />
                <div className="min-w-0">
                  <Link href={`/admin/banks/${bank.id}`} className="font-medium text-ink-900 hover:text-brand-600 hover:underline">
                    {bank.name}
                  </Link>
                  <p className="text-xs text-ink-500">{bank.shortName ? `${bank.shortName} · ${bank.slug}` : bank.slug}</p>
                </div>
              </div>
            </td>
            <td className="text-ink-600">{formatAddress({ city: bank.city, state: bank.state }) || <span className="text-ink-400">Not given</span>}</td>
            <td className="tabular-nums">
              <Link href={`/admin/banks/${bank.id}/branches`} className="text-brand-600 hover:underline">
                {formatCount(bank.branchCount)}
              </Link>
            </td>
            <td className="tabular-nums">{formatCount(bank.listingCount)}</td>
          </tr>
        ))}
      </DataTable>
    </SectionPage>
  );
}
