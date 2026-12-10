import 'server-only';

import { withTransaction } from '@/db/transaction';
import type { ListingImage } from '@/db/schema';
import type { AdminListingImage } from '@/domain/admin/listing';
import type { VerifiedListingAsset } from '@/domain/admin/media';
import { LISTING_IMAGE_POLICY } from '@/domain/media';
import { uniqueViolationOn } from '@/lib/database-error';
import { conflict, notFound, validationFailed } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { isListingAssetId, type UpdateListingImageInput } from '@/lib/validation/admin-media';
import { requirePermission } from '@/server/auth/rbac';
import type { SessionContext } from '@/server/auth/session';
import { deleteAsset, isCloudinaryConfigured, listUploadsBefore } from '@/server/media/cloudinary';
import { SAMPLE_PHOTOS_BY_ASSET_TYPE } from '@/db/seed-data';
import { isDemoMode } from '@/server/demo-mode';
import { lockListing } from '@/server/repositories/admin-listing-repository';
import * as media from '@/server/repositories/listing-media-repository';
import { auditAdmin, invalidatePublicCache, type AdminContext } from './shared';

/**
 * Listing images, on the database side (ADR D15). Admin's media module signs uploads
 * and verifies each asset with Cloudinary; this service records the verified asset,
 * orders it, and forgets it. Deleting the file itself is the caller's job, after this
 * commits, using the public id returned. A delete that fails, or an upload that was never
 * attached, is left for `purgeUnattachedUploads`.
 */

type Session = SessionContext | null;

const CLOUDINARY_DELIVERY = 'https://res.cloudinary.com/';

function toAdminImage(row: ListingImage): AdminListingImage {
  return {
    id: row.id,
    url: row.url,
    alt: row.alt,
    position: row.position,
    width: row.width,
    height: row.height,
    cloudinaryPublicId: row.cloudinaryPublicId,
  };
}

/**
 * Attach a verified upload to the end of the listing's gallery. The asset must sit in
 * this listing's upload folder — the folder its signature was issued for — so an asset
 * uploaded for one listing cannot be attached to another.
 */
export async function attachListingImage(
  session: Session,
  listingId: string,
  asset: VerifiedListingAsset,
  alt: string | null = null,
  context?: AdminContext,
): Promise<AdminListingImage[]> {
  requirePermission(session, 'media:manage');
  if (!isListingAssetId(asset.publicId, listingId)) throw validationFailed({ publicId: ['That image was not uploaded for this listing'] });
  if (!asset.secureUrl.startsWith(CLOUDINARY_DELIVERY)) throw validationFailed({ publicId: ['That image is not hosted on Cloudinary'] });

  let outcome: { images: ListingImage[]; imageId: string; isPublic: boolean };
  try {
    outcome = await withTransaction(async (tx) => {
      const listing = await lockListing(tx, listingId);
      if (!listing) throw notFound();
      const images = await media.findImages(tx, listingId);
      if (images.length >= LISTING_IMAGE_POLICY.maxImagesPerListing) {
        throw conflict(`A listing can have up to ${LISTING_IMAGE_POLICY.maxImagesPerListing} images. Remove one first.`);
      }
      const row = await media.insertImage(tx, {
        listingId,
        url: asset.secureUrl,
        cloudinaryPublicId: asset.publicId,
        width: asset.width,
        height: asset.height,
        alt,
        position: images.length,
      });
      return { images: [...images, row], imageId: row.id, isPublic: listing.status === 'published' };
    });
  } catch (error) {
    if (uniqueViolationOn(error) === 'listing_images_cloudinary_public_id_key') {
      throw conflict('That image is already attached.');
    }
    throw error;
  }

  await auditAdmin(session, 'media.uploaded', { type: 'media', id: outcome.imageId }, context, { listingId });
  if (outcome.isPublic) invalidatePublicCache('listings');
  return outcome.images.map(toAdminImage);
}

/**
 * Demo only: append stock photographs for the listing's asset type, so the gallery and
 * the "images" checklist can be tested where uploads are off (`npm run dev:demo` blanks
 * `CLOUDINARY_URL`). Anywhere else this answers 404, as if it did not exist: it must never
 * put stock photographs on a real listing.
 */
export async function attachSampleImages(session: Session, listingId: string, context?: AdminContext): Promise<AdminListingImage[]> {
  requirePermission(session, 'media:manage');
  if (!isDemoMode()) throw notFound();

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockListing(tx, listingId);
    if (!listing) throw notFound();
    const images = await media.findImages(tx, listingId);
    const room = LISTING_IMAGE_POLICY.maxImagesPerListing - images.length;
    if (room <= 0) throw conflict(`A listing can have up to ${LISTING_IMAGE_POLICY.maxImagesPerListing} images. Remove one first.`);

    const added: ListingImage[] = [];
    for (const [index, url] of SAMPLE_PHOTOS_BY_ASSET_TYPE[listing.assetType].slice(0, Math.min(room, 3)).entries()) {
      added.push(
        await media.insertImage(tx, {
          listingId,
          url,
          alt: `${listing.title}, sample photograph ${images.length + index + 1}`,
          position: images.length + index,
        }),
      );
    }
    return { images: [...images, ...added], added, isPublic: listing.status === 'published' };
  });

  for (const image of outcome.added) {
    await auditAdmin(session, 'media.uploaded', { type: 'media', id: image.id }, context, { listingId, sample: true });
  }
  if (outcome.isPublic) invalidatePublicCache('listings');
  return outcome.images.map(toAdminImage);
}

/** Change an image's description or move it; the others close up around it. */
export async function updateListingImage(
  session: Session,
  listingId: string,
  imageId: string,
  input: UpdateListingImageInput,
  context?: AdminContext,
): Promise<AdminListingImage[]> {
  requirePermission(session, 'media:manage');

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockListing(tx, listingId);
    if (!listing) throw notFound();
    const images = await media.findImages(tx, listingId);
    const target = images.find((image) => image.id === imageId);
    if (!target) throw notFound();

    const fields: string[] = [];
    if (input.alt !== undefined && input.alt !== target.alt) {
      await media.updateImageAlt(tx, imageId, input.alt);
      target.alt = input.alt;
      fields.push('alt');
    }

    let ordered = images;
    if (input.position !== undefined) {
      const rest = images.filter((image) => image.id !== imageId);
      const at = Math.min(input.position, rest.length);
      ordered = [...rest.slice(0, at), target, ...rest.slice(at)];
      if (ordered.some((image, index) => image.id !== images[index]?.id)) fields.push('position');
    }
    // Also closes any gap left by rows written before positions were kept dense.
    await media.writePositions(tx, ordered);
    return { ordered, fields, isPublic: listing.status === 'published' };
  });

  if (outcome.fields.length > 0) {
    // Not a new upload or a removal: recorded as an edit of the listing it belongs to.
    await auditAdmin(session, 'listing.updated', { type: 'listing', id: listingId }, context, {
      media: imageId,
      fields: outcome.fields,
    });
    if (outcome.isPublic) invalidatePublicCache('listings');
  }
  return outcome.ordered.map((image, position) => toAdminImage({ ...image, position }));
}

/**
 * Detach an image. Returns the Cloudinary public id for the caller to delete once this
 * has committed — null for images that predate Cloudinary (seed photographs).
 */
export async function deleteListingImage(
  session: Session,
  listingId: string,
  imageId: string,
  context?: AdminContext,
): Promise<{ images: AdminListingImage[]; removedPublicId: string | null }> {
  requirePermission(session, 'media:manage');

  const outcome = await withTransaction(async (tx) => {
    const listing = await lockListing(tx, listingId);
    if (!listing) throw notFound();
    const images = await media.findImages(tx, listingId);
    const target = images.find((image) => image.id === imageId);
    if (!target) throw notFound();

    await media.deleteImageRow(tx, imageId);
    const remaining = images.filter((image) => image.id !== imageId);
    await media.writePositions(tx, remaining);
    return { remaining, publicId: target.cloudinaryPublicId, isPublic: listing.status === 'published' };
  });

  await auditAdmin(session, 'media.deleted', { type: 'media', id: imageId }, context, { listingId });
  if (outcome.isPublic) invalidatePublicCache('listings');
  return {
    images: outcome.remaining.map((image, position) => toAdminImage({ ...image, position })),
    removedPublicId: outcome.publicId,
  };
}

const UNATTACHED_GRACE_MS = 24 * 60 * 60_000;

/** Daily job: delete uploads no listing uses, once a day has passed for someone to attach them. */
export async function purgeUnattachedUploads(): Promise<number> {
  if (!isCloudinaryConfigured()) return 0;
  const uploads = await listUploadsBefore(new Date(Date.now() - UNATTACHED_GRACE_MS));
  const attached = await media.findAttachedAssets(uploads);
  const orphans = uploads.filter((publicId) => !attached.has(publicId));
  // Many uploads and not one in use means this is the wrong database for this Cloudinary
  // account, such as a preview deployment. Deleting then would empty the live site.
  if (attached.size === 0 && orphans.length > 20) {
    logger.error('media.cleanup_refused', { uploads: uploads.length });
    return 0;
  }
  for (const publicId of orphans) await deleteAsset(publicId);
  return orphans.length;
}
