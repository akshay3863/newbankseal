import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { BankForm } from '@/features/admin/components/bank-forms';
import { requirePagePermission } from '@/server/auth/current-user';

export const metadata: Metadata = { title: 'Add a bank' };

export default async function NewBankPage() {
  await requirePagePermission('bank:manage', '/admin/banks/new');
  return (
    <SectionPage title="Add a bank" description="Branches are added once the bank is saved.">
      <BankForm />
    </SectionPage>
  );
}
