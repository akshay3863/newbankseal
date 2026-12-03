import type { Metadata } from 'next';
import { AdminPage } from '@/features/admin/components/admin-page';
import { ListingForm } from '@/features/admin/components/listing-form';
import { requirePagePermission } from '@/server/auth/current-user';
import { getListingFormOptions } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'New listing' };

export default async function NewListingPage() {
  const session = await requirePagePermission('listing:create', '/admin/listings/new');
  return (
    <AdminPage title="New listing" description="Saved as a draft. Add the auction and images next, then publish.">
      <ListingForm options={await getListingFormOptions(session)} />
    </AdminPage>
  );
}
