import { signListingUploadSchema } from '@/lib/validation/admin-media';
import { defineRoute } from '@/server/api/route-handler';
import { signListingUpload } from '@/server/media/cloudinary';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getAdminListing } from '@/server/services/admin/listing-admin-service';

/** Signs an upload for a listing that exists, so nothing can be filed under an invented one. */
export const POST = defineRoute(
  { permission: 'media:manage', schema: signListingUploadSchema, rateLimit: RATE_LIMITS.mediaSign },
  async ({ body, session, respond }) => {
    await getAdminListing(session, body.listingId);
    return respond.ok(signListingUpload(body.listingId));
  },
);

export const dynamic = 'force-dynamic';
