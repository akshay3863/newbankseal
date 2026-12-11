'use client';

import Link from 'next/link';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { LocalListings } from '@/domain/listing';
import { requestApi } from '@/lib/csrf-client';
import { LocalityListingRail } from './locality-listing-rail';

/**
 * The homepage's city-aware pieces: the hero's "<City>'s bank" line, its "View Listings"
 * link, and the "<City> Latest Listings" rail below it.
 *
 * The server renders the city with the most open auctions, so the page works without
 * JavaScript and is identical for every visitor, which is what lets it be cached. In the
 * browser the city is then replaced twice over: first by the network's guess from the IP
 * address, then by the device's own position once the visitor allows it. Only cities
 * with open auctions are ever named, so "View Listings" never leads to an empty page.
 */

interface LocalCityState {
  data: LocalListings | null;
}

const LocalCityContext = createContext<LocalCityState | null>(null);

function useLocalCity(): LocalCityState {
  const value = useContext(LocalCityContext);
  if (!value) throw new Error('useLocalCity must be used inside <LocalCityProvider>.');
  return value;
}

/** Two decimals is about a kilometre: plenty to pick a city, too coarse to find a house. */
function coarse(value: number): string {
  return (Math.round(value * 100) / 100).toFixed(2);
}

async function fetchNearby(position?: GeolocationPosition): Promise<LocalListings | null> {
  const query = position
    ? `?lat=${coarse(position.coords.latitude)}&lng=${coarse(position.coords.longitude)}`
    : '';
  const result = await requestApi<LocalListings | null>(`/api/locations/nearby${query}`);
  return result.error ? null : result.data;
}

export function LocalCityProvider({ initial, children }: { initial: LocalListings | null; children: ReactNode }) {
  const [data, setData] = useState(initial);

  useEffect(() => {
    let cancelled = false;
    // A device fix outranks the network guess; a slower network reply must not undo it.
    let hasDeviceFix = false;

    // First the network's guess, which needs no permission and usually lands first.
    fetchNearby()
      .then((next) => {
        if (!cancelled && !hasDeviceFix && next) setData(next);
      })
      .catch(() => {
        // Offline or blocked: the server-rendered city stays, which is still a real one.
      });

    // Then the device's own position. The browser asks the visitor once; a refusal, or
    // a browser without geolocation, leaves the network's city in place.
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          fetchNearby(position)
            .then((next) => {
              // Only a city actually near the device replaces the network's guess.
              if (cancelled || next?.source !== 'device') return;
              hasDeviceFix = true;
              setData(next);
            })
            .catch(() => undefined);
        },
        () => undefined,
        // A fix up to ten minutes old is fine for choosing a city, and saves a GPS wake-up.
        { enableHighAccuracy: false, maximumAge: 600_000, timeout: 10_000 },
      );
    }

    return () => {
      cancelled = true;
    };
  }, []);

  return <LocalCityContext.Provider value={{ data }}>{children}</LocalCityContext.Provider>;
}

/** The highlighted first line of the hero headline. */
export function LocalCityHeadline({ fallback }: { fallback: string }) {
  const { data } = useLocalCity();
  return <>{data ? `${data.city.name}'s bank` : fallback}</>;
}

/**
 * "View <City> Listings", inline at the end of the hero's description. `nowrap` keeps
 * the city and the arrow together when the sentence wraps.
 */
export function LocalCityActions() {
  const { data } = useLocalCity();
  if (!data) return null;

  const { city } = data;

  return (
    <Link
      href={`/explore?city=${encodeURIComponent(city.slug)}`}
      aria-live="polite"
      className="group inline-flex items-center gap-1 whitespace-nowrap rounded-sm font-semibold text-white underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-ink-950"
    >
      View {city.name} Listings
      <ChevronRight aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
    </Link>
  );
}

/** "<City> Latest Listings": the city's newest open lots, on the Top Properties rail. */
export function LocalLatestRail() {
  const { data } = useLocalCity();
  if (!data || data.listings.length === 0) return null;

  const { city } = data;
  return (
    <LocalityListingRail
      // Keyed by city so a change of city resets the locality tab to "All".
      key={city.slug}
      id="city-latest"
      lead={city.name}
      highlight="Latest Listings"
      viewAllHref={`/explore?city=${encodeURIComponent(city.slug)}&sort=newest`}
      listings={data.listings}
    />
  );
}
