import { nearbyQuerySchema } from '@/lib/validation/listing';
import { defineRoute } from '@/server/api/route-handler';
import { RATE_LIMITS } from '@/server/security/rate-limit';
import { getLocalListings } from '@/server/services/local-listings-service';

/**
 * The visitor's city and its newest open listings, for the homepage hero and rail.
 *
 * Public and read-only. With `lat`/`lng` the browser's own position picks the city;
 * without them, Vercel's IP geolocation header does. That header can be forged by a
 * client off Vercel, which is harmless: it only chooses which public city to show.
 *
 * The response depends on who asks, so it keeps the envelope's `no-store`, and the
 * coordinates are neither logged nor stored.
 */
export const GET = defineRoute(
  { query: nearbyQuerySchema, rateLimit: RATE_LIMITS.api },
  async ({ request, query, respond }) => {
    const country = request.headers.get('x-vercel-ip-country');
    const networkCity = country && country !== 'IN' ? null : decodeHeader(request.headers.get('x-vercel-ip-city'));
    const device = query.lat !== undefined && query.lng !== undefined ? { lat: query.lat, lng: query.lng } : undefined;
    return respond.ok(await getLocalListings({ device, networkCity }));
  },
);

/** Vercel URL-encodes the city so that non-ASCII names survive a header. */
function decodeHeader(value: string | null): string | null {
  if (!value) return null;
  try {
    return decodeURIComponent(value).slice(0, 80);
  } catch {
    return null;
  }
}

export const dynamic = 'force-dynamic';
