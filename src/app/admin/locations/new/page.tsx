import type { Metadata } from 'next';
import { SectionPage } from '@/components/layout/section-page';
import { CityForm } from '@/features/admin/components/city-form';
import { requirePagePermission } from '@/server/auth/current-user';

export const metadata: Metadata = { title: 'Add a city' };

export default async function NewCityPage() {
  await requirePagePermission('location:manage', '/admin/locations/new');
  return (
    <SectionPage title="Add a city">
      <CityForm />
    </SectionPage>
  );
}
