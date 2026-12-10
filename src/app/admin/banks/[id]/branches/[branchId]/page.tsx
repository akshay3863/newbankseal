import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { BranchForm } from '@/features/admin/components/bank-forms';
import { branchParamSchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminBank, getAdminBranch, getBranchCityOptions } from '@/server/services/admin/catalog-admin-service';
import { orNotFound } from '../../load';

export const metadata: Metadata = { title: 'Edit branch' };

export default async function EditBranchPage({ params }: { params: Promise<{ id: string; branchId: string }> }) {
  const parsed = branchParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id, branchId } = parsed.data;
  const session = await requirePagePermission('bank:manage', `/admin/banks/${id}/branches/${branchId}`);
  const [bank, branch, cities] = await Promise.all([
    orNotFound(getAdminBank(session, id)),
    orNotFound(getAdminBranch(session, id, branchId)),
    getBranchCityOptions(session),
  ]);

  return (
    <SectionPage title={branch.name} description={`${bank.name} › ${branch.state} › ${branch.cityName}`}>
      <BranchForm bank={{ id: bank.id, name: bank.name }} branch={branch} cities={cities} />
    </SectionPage>
  );
}
