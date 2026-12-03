import { listingImageParamSchema, updateListingImageSchema } from '@/lib/validation/admin-media';
import { defineRoute } from '@/server/api/route-handler';
import { deleteAsset } from '@/server/media/cloudinary';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { deleteListingImage, updateListingImage } from '@/server/services/admin/listing-media-service';

export const PATCH = defineRoute(
  {
    permission: 'media:manage',
    params: listingImageParamSchema,
    schema: updateListingImageSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) =>
    respond.ok(await updateListingImage(session, params.id, params.mediaId, body, requestContext)),
);

export const DELETE = defineRoute(
  { permission: 'media:manage', params: listingImageParamSchema, rateLimit: RATE_LIMITS.adminWrite },
  async ({ params, session, requestContext, respond }) => {
    const { images, removedPublicId } = await deleteListingImage(session, params.id, params.mediaId, requestContext);
    if (removedPublicId) await deleteAsset(removedPublicId);
    return respond.ok(images);
  },
);

export const dynamic = 'force-dynamic';
