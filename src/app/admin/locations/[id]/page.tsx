import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SectionPage } from '@/components/layout/section-page';
import { CityForm } from '@/features/admin/components/city-form';
import { AppError } from '@/lib/errors';
import { catalogIdParamSchema } from '@/lib/validation/admin-catalog';
import { requirePagePermission } from '@/server/auth/current-user';
import { getAdminCity } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'Edit city' };

export default async function EditCityPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = catalogIdParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id } = parsed.data;
  const session = await requirePagePermission('location:manage', `/admin/locations/${id}`);
  const city = await getAdminCity(session, id).catch((error: unknown) => {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  });

  return (
    <SectionPage title={city.name} description={`${city.state} · /cities/${city.slug}`}>
      <CityForm city={city} />
    </SectionPage>
  );
}
