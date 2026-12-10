import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { BranchTree } from '@/components/ui/branch-tree';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatAddress, groupBranches } from '@/domain/bank-branch';
import { BankTabs } from '@/features/admin/components/bank-tabs';
import { formatCount } from '@/lib/format';
import { catalogIdParamSchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminBank, listAdminBranches } from '@/server/services/admin/catalog-admin-service';
import { orNotFound } from '../load';

export const metadata: Metadata = { title: 'Branches' };

export default async function BankBranchesPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = catalogIdParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id } = parsed.data;
  const session = await requirePagePermission('bank:manage', `/admin/banks/${id}/branches`);
  const [bank, branches] = await Promise.all([orNotFound(getAdminBank(session, id)), listAdminBranches(session, id)]);

  return (
    <SectionPage
      title={bank.name}
      description={`/banks/${bank.slug}`}
      action={
        <Button asChild>
          <Link href={`/admin/banks/${bank.id}/branches/new`}>Add branch</Link>
        </Button>
      }
    >
      <BankTabs bankId={bank.id} current="branches" branchCount={branches.length} />
      {branches.length === 0 ? (
        <Card className="p-card text-center text-sm text-ink-500">
          No branches yet. Add the branches that sell assets, and buyers can filter {bank.shortName ?? bank.name} auctions by state, city and branch.
        </Card>
      ) : (
        <Card className="overflow-hidden py-1">
          <BranchTree
            label={`${bank.name} branches`}
            tree={groupBranches(branches)}
            renderBranch={(branch) => (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <div className="min-w-0">
                  <Link
                    href={`/admin/banks/${bank.id}/branches/${branch.id}`}
                    className="font-medium text-ink-900 hover:text-brand-600 hover:underline"
                  >
                    {branch.name}
                  </Link>
                  {branch.ifsc ? <span className="ml-2 font-mono text-xs text-ink-500">{branch.ifsc}</span> : null}
                  <p className="text-xs text-ink-500">{formatAddress({ addressLine: branch.addressLine, pincode: branch.pincode }) || 'No address'}</p>
                </div>
                <span className="text-xs text-ink-500 tabular-nums">
                  {formatCount(branch.listingCount)} {branch.listingCount === 1 ? 'listing' : 'listings'}
                </span>
              </div>
            )}
          />
        </Card>
      )}
    </SectionPage>
  );
}
