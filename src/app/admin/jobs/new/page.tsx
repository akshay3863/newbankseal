import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { JobForm } from '@/features/admin/components/content-forms';
import { requirePagePermission } from '@/server/auth/current-user';

export const metadata: Metadata = { title: 'New job' };

export default async function NewJobPage() {
  await requirePagePermission('content:manage', '/admin/jobs/new');
  return (
    <SectionPage title="New job">
      <JobForm />
    </SectionPage>
  );
}
