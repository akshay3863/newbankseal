import 'server-only';

import { unstable_cache } from 'next/cache';
import { CITY_CENTRES } from '@/domain/city-coordinates';
import type { CityFacet, ListingCard, LocalCitySource, LocalListings } from '@/domain/listing';
import { findOpenCityCentres, type CityCentre } from '@/server/repositories/catalog-repository';
import { searchListings } from '@/server/repositories/listing-repository';

/**
 * The homepage's "your city" hero line and rail.
 *
 * The homepage itself stays statically cached (`revalidate = 300`): reading a request
 * header there would make every visit render on the server. Instead the page ships with
 * the default city, and the browser asks `GET /api/locations/nearby` which city it is in.
 *
 * Nothing about the visitor's position is stored or logged here. It is used once, to
 * choose among cities that already have public inventory, and only the city is returned.
 */

/** How many cards the "Latest Listings" rail carries. */
export const LOCAL_LISTING_LIMIT = 10;

/**
 * Beyond this a visitor is not "in" the nearest city. 60 km covers a metro's suburbs
 * without claiming that someone in a town between two cities lives in either.
 */
const MAX_DEVICE_DISTANCE_KM = 60;

/**
 * Names the network's geolocation database uses that differ from ours. It reports the
 * name in common English use, which for several cities is the older one.
 */
const CITY_ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  calcutta: 'kolkata',
  madras: 'chennai',
  gurgaon: 'gurugram',
  'new delhi': 'delhi',
  poona: 'pune',
  baroda: 'vadodara',
  trivandrum: 'thiruvananthapuram',
  mysore: 'mysuru',
};

/** A known centre beats the average of whatever listings happen to carry a pin. */
async function openCityCentres(): Promise<CityCentre[]> {
  return (await findOpenCityCentres()).map((city) => {
    const known = CITY_CENTRES[city.slug];
    return known ? { ...city, latitude: known[0], longitude: known[1] } : city;
  });
}

const loadCityCentres = unstable_cache(openCityCentres, ['open-city-centres-v2'], {
  revalidate: 300,
  tags: ['listings', 'catalog'],
});

const loadLatestInCity = unstable_cache(
  async (citySlug: string): Promise<ListingCard[]> =>
    (await searchListings({ city: citySlug, sort: 'newest', perPage: LOCAL_LISTING_LIMIT, page: 1 })).items,
  ['latest-in-city-v1'],
  { revalidate: 300, tags: ['listings'] },
);

function normaliseName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Great-circle distance; more than accurate enough to pick a city. */
function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const toRad = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function nearestCity(centres: CityCentre[], lat: number, lng: number): CityCentre | null {
  let best: { city: CityCentre; km: number } | null = null;
  for (const city of centres) {
    if (city.latitude === null || city.longitude === null) continue;
    const km = distanceKm(lat, lng, city.latitude, city.longitude);
    if (km <= MAX_DEVICE_DISTANCE_KM && (!best || km < best.km)) best = { city, km };
  }
  return best?.city ?? null;
}

/**
 * The catalog city a free-text name refers to — a geolocation header's, or the city a
 * user typed at sign-up — allowing for case, accents and the older English names.
 */
export function cityNamed<T extends { slug: string; name: string }>(cities: readonly T[], rawName: string): T | null {
  const name = normaliseName(rawName);
  if (!name) return null;
  const wanted = CITY_ALIASES[name] ?? name;
  return cities.find((city) => normaliseName(city.name) === wanted || city.slug === wanted.replace(/ /g, '-')) ?? null;
}

function toFacet({ slug, name, state, listingCount }: CityCentre): CityFacet {
  return { slug, name, state, listingCount };
}

export interface LocateInput {
  /** From the browser's geolocation, once the visitor has allowed it. */
  device?: { lat: number; lng: number };
  /** The hosting edge's city for the request's IP address, if it sent one. */
  networkCity?: string | null;
}

/**
 * The visitor's city and its newest open listings.
 *
 * Only cities with open auctions are candidates, so the hero never names a city whose
 * "View Listings" link leads to an empty page. Returns null only when the site has no
 * open auctions anywhere.
 */
export async function getLocalListings(input: LocateInput): Promise<LocalListings | null> {
  const centres = await loadCityCentres();
  if (centres.length === 0) return null;

  let city: CityCentre | null = null;
  let source: LocalCitySource = 'default';

  if (input.device) {
    city = nearestCity(centres, input.device.lat, input.device.lng);
    if (city) source = 'device';
  }
  if (!city && input.networkCity) {
    city = cityNamed(centres, input.networkCity);
    if (city) source = 'network';
  }
  // Neither matched: the city with the most open auctions, the likeliest to be useful.
  if (!city) city = centres[0] ?? null;
  if (!city) return null;

  return { city: toFacet(city), source, listings: await loadLatestInCity(city.slug) };
}

/** What the statically cached homepage renders before the browser has asked. */
export function getDefaultLocalListings(): Promise<LocalListings | null> {
  return getLocalListings({});
}
