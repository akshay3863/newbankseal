import 'server-only';

import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '@/db/client';
import { listingImages, listings, type ListingImage } from '@/db/schema';
import type { WriteTx } from '@/db/transaction';

/**
 * `listing_images` writes (04: "image ordering and deletion"). Callers hold the
 * listing's row lock (`lockListing`), which serialises every change to one listing's
 * images, so positions can be rewritten without a unique index fighting the reorder.
 */

export async function findImages(tx: WriteTx, listingId: string): Promise<ListingImage[]> {
  return tx
    .select()
    .from(listingImages)
    .where(eq(listingImages.listingId, listingId))
    .orderBy(asc(listingImages.position), asc(listingImages.createdAt), asc(listingImages.id));
}

/** Which of these Cloudinary assets a listing still uses. A deleted listing uses none. */
export async function findAttachedAssets(publicIds: readonly string[]): Promise<Set<string>> {
  if (publicIds.length === 0) return new Set();
  const rows = await db
    .select({ publicId: listingImages.cloudinaryPublicId })
    .from(listingImages)
    .innerJoin(listings, eq(listings.id, listingImages.listingId))
    .where(and(inArray(listingImages.cloudinaryPublicId, [...publicIds]), isNull(listings.deletedAt)));
  return new Set(rows.flatMap((row) => (row.publicId ? [row.publicId] : [])));
}

export async function insertImage(tx: WriteTx, values: typeof listingImages.$inferInsert): Promise<ListingImage> {
  const [row] = await tx.insert(listingImages).values(values).returning();
  if (!row) throw new Error('listing image insert returned no row');
  return row;
}

export async function updateImageAlt(tx: WriteTx, id: string, alt: string | null): Promise<void> {
  await tx.update(listingImages).set({ alt }).where(eq(listingImages.id, id));
}

export async function deleteImageRow(tx: WriteTx, id: string): Promise<void> {
  await tx.delete(listingImages).where(eq(listingImages.id, id));
}

/** Positions 0…n-1 in the given order, writing only the rows whose position changes. */
export async function writePositions(tx: WriteTx, ordered: readonly ListingImage[]): Promise<void> {
  for (const [position, image] of ordered.entries()) {
    if (image.position !== position) {
      await tx.update(listingImages).set({ position }).where(eq(listingImages.id, image.id));
    }
  }
}
