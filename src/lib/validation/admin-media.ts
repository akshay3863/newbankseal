import { z } from 'zod';
import { LISTING_IMAGE_POLICY } from '@/domain/media';

/**
 * Admin listing-image requests (04: "image ordering and deletion").
 *
 * Attaching names only the Cloudinary public id the browser just uploaded. Everything
 * stored about the image — URL, dimensions — comes from Admin's verification against
 * Cloudinary, never from this body.
 */

const alt = z
  .string()
  .trim()
  .max(200, 'Keep the description under 200 characters')
  .transform((value) => (value === '' ? null : value))
  .nullable();

/** `bank-seal/listings/<listingId>/<name>`: the only folder an upload is ever signed for. */
const publicId = z
  .string()
  .trim()
  .max(255)
  .regex(/^[A-Za-z0-9_/-]+$/, 'Invalid image');

/** Size and type here give early feedback; the upload itself is checked afterwards. */
export const signListingUploadSchema = z
  .object({
    listingId: z.string().uuid(),
    mimeType: z.enum(LISTING_IMAGE_POLICY.allowedMimeTypes, {
      errorMap: () => ({ message: 'Use a JPEG, PNG, WebP or AVIF image' }),
    }),
    bytes: z.number().int().min(1).max(LISTING_IMAGE_POLICY.maxBytes, 'Use an image of up to 10 MB'),
  })
  .strict();

export const attachListingImageSchema = z.object({ publicId, alt: alt.optional() }).strict();

export const updateListingImageSchema = z
  .object({
    alt,
    /** Zero-based. Moving an image shifts the others; out-of-range values move it to the end. */
    position: z.number().int().min(0).max(LISTING_IMAGE_POLICY.maxImagesPerListing - 1),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: 'Nothing to update' });

export const listingImageParamSchema = z.object({ id: z.string().uuid(), mediaId: z.string().uuid() });

/** Whether `publicId` sits in `listingId`'s upload folder. */
export function isListingAssetId(publicIdValue: string, listingId: string): boolean {
  const prefix = `${LISTING_IMAGE_POLICY.folder}/${listingId}/`;
  return publicIdValue.startsWith(prefix) && publicIdValue.length > prefix.length && !publicIdValue.includes('..');
}

export type AttachListingImageInput = z.infer<typeof attachListingImageSchema>;
export type UpdateListingImageInput = z.infer<typeof updateListingImageSchema>;
