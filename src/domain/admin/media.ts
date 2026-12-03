/**
 * An uploaded image that Admin's media module (`src/server/media/**`) has checked with
 * Cloudinary — type, size and folder against `LISTING_IMAGE_POLICY` — and now hands to
 * the write service to attach. The values come from Cloudinary's answer, never from the
 * browser: the browser only names the asset it uploaded.
 */
export interface VerifiedListingAsset {
  publicId: string;
  /** Cloudinary's `secure_url`. */
  secureUrl: string;
  width: number;
  height: number;
}
