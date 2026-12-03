import { validationFailed } from '@/lib/errors';
import { adminListingIdParamSchema } from '@/lib/validation/admin-listing';
import { attachListingImageSchema, isListingAssetId } from '@/lib/validation/admin-media';
import { defineRoute } from '@/server/api/route-handler';
import { verifyListingAsset } from '@/server/media/cloudinary';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { attachListingImage } from '@/server/services/admin/listing-media-service';

export const POST = defineRoute(
  {
    permission: 'media:manage',
    params: adminListingIdParamSchema,
    schema: attachListingImageSchema,
    rateLimit: RATE_LIMITS.adminWrite,
  },
  async ({ params, body, session, requestContext, respond }) => {
    // Before verifying: verification deletes files that break the policy, and must only
    // ever be pointed at this listing's own uploads.
    if (!isListingAssetId(body.publicId, params.id)) {
      throw validationFailed({ publicId: ['That image was not uploaded for this listing'] });
    }
    const asset = await verifyListingAsset(body.publicId);
    return respond.ok(await attachListingImage(session, params.id, asset, body.alt ?? null, requestContext), { status: 201 });
  },
);

export const dynamic = 'force-dynamic';
