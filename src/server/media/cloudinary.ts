import 'server-only';

import { createHash, randomUUID } from 'node:crypto';
import type { VerifiedListingAsset } from '@/domain/admin/media';
import { LISTING_IMAGE_POLICY, type MediaSignResponse } from '@/domain/media';
import { AppError, validationFailed } from '@/lib/errors';
import { parseCloudinaryUrl } from '@/lib/cloudinary-url';
import { getCloudinaryConfig, getServerEnv } from '@/lib/env';
import { logger } from '@/lib/logger';

/**
 * Cloudinary, over its HTTP API (ADR D15). The browser uploads straight to Cloudinary with
 * a signature from here; the file never passes through this server.
 *
 * A signature fixes where a file goes and which formats are accepted, but not its size, so
 * every upload is looked up afterwards and deleted if it breaks `LISTING_IMAGE_POLICY`.
 */
const TIMEOUT_MS = 10_000;

const unavailable = (cause?: unknown) =>
  new AppError('INTERNAL', 'Image storage is not available right now. Please try again.', { expose: true, cause });

export function isCloudinaryConfigured(): boolean {
  return parseCloudinaryUrl(getServerEnv().CLOUDINARY_URL) !== null;
}

function config() {
  try {
    return getCloudinaryConfig();
  } catch (error) {
    throw new AppError('CONFLICT', 'Image uploads are not set up on this server.', { expose: true, cause: error });
  }
}

/** Cloudinary's scheme: the parameters, sorted, then the secret, SHA-1. */
export function signParams(params: Record<string, string>, secret: string): string {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');
  return createHash('sha1').update(payload + secret).digest('hex');
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  const { cloudName } = config();
  try {
    return await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${path}`, {
      ...init,
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw unavailable(error);
  }
}

const adminAuth = () => {
  const { apiKey, apiSecret } = config();
  return { authorization: `Basic ${Buffer.from(`${apiKey}:${apiSecret}`).toString('base64')}` };
};

/** A signature for one new file in this listing's folder. Cloudinary accepts it for an hour. */
export function signListingUpload(listingId: string): MediaSignResponse {
  const { cloudName, apiKey, apiSecret } = config();
  const params = {
    allowed_formats: LISTING_IMAGE_POLICY.allowedFormats.join(','),
    // The full path as the id, rather than a `folder`: accounts in Cloudinary's dynamic
    // folder mode leave the folder out of the id, and the id is what we check later.
    public_id: `${LISTING_IMAGE_POLICY.folder}/${listingId}/${randomUUID()}`,
    timestamp: String(Math.floor(Date.now() / 1000)),
  };
  return {
    uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
    fields: { ...params, api_key: apiKey, signature: signParams(params, apiSecret) },
  };
}

interface CloudinaryResource {
  public_id: string;
  secure_url: string;
  format: string;
  bytes: number;
  width: number;
  height: number;
}

/** What Cloudinary actually holds, or a field error after deleting a file that breaks policy. */
export async function verifyListingAsset(publicId: string): Promise<VerifiedListingAsset> {
  const response = await request(`resources/image/upload/${publicId.split('/').map(encodeURIComponent).join('/')}`, {
    headers: adminAuth(),
  });
  if (response.status === 404) throw validationFailed({ publicId: ['That image was not found. Upload it again.'] });
  if (!response.ok) throw unavailable(`cloudinary ${response.status}`);

  const asset = (await response.json()) as CloudinaryResource;
  const formatAllowed = (LISTING_IMAGE_POLICY.allowedFormats as readonly string[]).includes(asset.format);
  if (!formatAllowed || asset.bytes > LISTING_IMAGE_POLICY.maxBytes) {
    await deleteAsset(asset.public_id);
    throw validationFailed({ publicId: ['Use a JPEG, PNG, WebP or AVIF image of up to 10 MB.'] });
  }
  return { publicId: asset.public_id, secureUrl: asset.secure_url, width: asset.width, height: asset.height };
}

/**
 * Best effort: the database row is already gone, so a failure is logged and the file is
 * left for the daily cleanup.
 */
export async function deleteAsset(publicId: string): Promise<void> {
  try {
    const { apiKey, apiSecret } = config();
    const params = { invalidate: 'true', public_id: publicId, timestamp: String(Math.floor(Date.now() / 1000)) };
    const response = await request('image/destroy', {
      method: 'POST',
      body: new URLSearchParams({ ...params, api_key: apiKey, signature: signParams(params, apiSecret) }),
    });
    if (!response.ok) throw new Error(`cloudinary ${response.status}`);
  } catch (error) {
    logger.error('media.delete_failed', { publicId, error });
  }
}

/** Uploads in the listings folder older than `before`: one page of up to 500. */
export async function listUploadsBefore(before: Date): Promise<string[]> {
  const query = new URLSearchParams({ prefix: `${LISTING_IMAGE_POLICY.folder}/`, type: 'upload', max_results: '500' });
  const response = await request(`resources/image?${query}`, { headers: adminAuth() });
  if (!response.ok) throw unavailable(`cloudinary ${response.status}`);
  const { resources } = (await response.json()) as { resources: Array<{ public_id: string; created_at: string }> };
  return resources.filter((asset) => new Date(asset.created_at) < before).map((asset) => asset.public_id);
}
