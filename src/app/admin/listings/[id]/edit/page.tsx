import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AdminPage } from '@/features/admin/components/admin-page';
import { AuctionEvents } from '@/features/admin/components/auction-events';
import { ListingForm } from '@/features/admin/components/listing-form';
import { ListingImages } from '@/features/admin/components/listing-images';
import { ListingStatusPanel } from '@/features/admin/components/listing-status-panel';
import { AppError } from '@/lib/errors';
import { adminListingIdParamSchema } from '@/lib/validation/admin-listing';
import { requirePagePermission } from '@/server/auth/current-user';
import { getListingFormOptions } from '@/server/services/admin/catalog-admin-service';
import { getAdminListing } from '@/server/services/admin/listing-admin-service';

export const metadata: Metadata = { title: 'Edit listing' };

export default async function EditListingPage({ params }: { params: Promise<{ id: string }> }) {
  const parsed = adminListingIdParamSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { id } = parsed.data;

  const session = await requirePagePermission('listing:update_any', `/admin/listings/${id}/edit`);
  const [listing, options] = await Promise.all([
    getAdminListing(session, id).catch((error: unknown) => {
      if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
      throw error;
    }),
    getListingFormOptions(session),
  ]);

  return (
    <AdminPage title={listing.title} description={listing.referenceNo}>
      <div className="grid items-start gap-gap xl:grid-cols-[minmax(0,1fr)_18rem]">
        {/* First on a phone, where the form below it is several screens long. */}
        <div className="xl:sticky xl:top-6 xl:order-last">
          <ListingStatusPanel listing={listing} />
        </div>
        <div className="min-w-0 space-y-gap">
          <ListingForm listing={listing} options={options} />
          <AuctionEvents listing={listing} />
          <ListingImages listingId={listing.id} images={listing.images} />
        </div>
      </div>
    </AdminPage>
  );
}
