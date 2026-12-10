import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { BranchForm } from '@/features/admin/components/bank-forms';
import { catalogIdParamSchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminBank, getBranchCityOptions } from '@/server/services/admin/catalog-admin-service';
import { orNotFound } from '../../load';

export const metadata: Metadata = { title: 'Add a branch' };

export default async function NewBranchPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = catalogIdParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id } = parsed.data;
  const session = await requirePagePermission('bank:manage', `/admin/banks/${id}/branches/new`);
  const [bank, cities] = await Promise.all([orNotFound(getAdminBank(session, id)), getBranchCityOptions(session)]);

  return (
    <SectionPage title="Add a branch" description={bank.name}>
      <BranchForm bank={{ id: bank.id, name: bank.name }} cities={cities} />
    </SectionPage>
  );
}
