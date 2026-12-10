import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { BankForm } from '@/features/admin/components/bank-forms';
import { BankTabs } from '@/features/admin/components/bank-tabs';
import { catalogIdParamSchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminBank } from '@/server/services/admin/catalog-admin-service';
import { orNotFound } from './load';

export const metadata: Metadata = { title: 'Edit bank' };

export default async function EditBankPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = catalogIdParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id } = parsed.data;
  const session = await requirePagePermission('bank:manage', `/admin/banks/${id}`);
  const bank = await orNotFound(getAdminBank(session, id));

  return (
    <SectionPage title={bank.name} description={`/banks/${bank.slug}`}>
      <BankTabs bankId={bank.id} current="details" branchCount={bank.branchCount} />
      <BankForm bank={bank} />
    </SectionPage>
  );
}
