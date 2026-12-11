'use client';

import { LocateFixed } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectItemText,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { stateSlug, type LocalListings, type LocationIndex } from '@/domain/listing';
import { requestApi } from '@/lib/csrf-client';
import type { ExploreQuery } from '@/lib/validation/listing';
import { buildExploreHref } from '../lib/href';

const ALL = '__all__';

/** Two decimals is about a kilometre: plenty to pick a city, too coarse to find a house. */
const coarse = (value: number) => (Math.round(value * 100) / 100).toFixed(2);

/**
 * State and city, inside the browse page's GET form.
 *
 * Renders its two dropdowns as grid items of the form (`contents`), beside Category and
 * Bank. The city list narrows to the chosen state, and choosing a city sets its state.
 * Hidden inputs carry the values, as `FacetSelect` does. Choosing neither submits
 * `loc=all`, so the page shows all of India instead of the visitor's own location.
 */
export function LocationSelects({ query, locations }: { query: ExploreQuery; locations: LocationIndex }) {
  const [state, setState] = useState(query.state ?? ALL);
  const [city, setCity] = useState(query.city ?? ALL);

  const cities = useMemo(
    () => locations.cities.filter((entry) => state === ALL || stateSlug(entry.state) === state),
    [locations.cities, state],
  );

  function chooseState(value: string) {
    setState(value);
    // A city from another state would make the two filters contradict each other.
    const current = locations.cities.find((entry) => entry.slug === city);
    if (value === ALL || (current && stateSlug(current.state) !== value)) setCity(ALL);
  }

  function chooseCity(value: string) {
    setCity(value);
    const chosen = locations.cities.find((entry) => entry.slug === value);
    if (chosen) setState(stateSlug(chosen.state));
  }

  return (
    <div className="contents">
      {state !== ALL ? <input type="hidden" name="state" value={state} /> : null}
      {city !== ALL ? <input type="hidden" name="city" value={city} /> : null}
      {state === ALL && city === ALL ? <input type="hidden" name="loc" value="all" /> : null}

      <FilterField label="State">
        <Select value={state} onValueChange={chooseState}>
          <SelectTrigger aria-label="Filter by state" className={TRIGGER}>
            {/* Named here, not left to Radix, which fills it in only after hydration. */}
            <SelectValue>{locations.states.find((entry) => entry.slug === state)?.name ?? 'All states'}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value={ALL}>
              <SelectItemText>All states</SelectItemText>
            </SelectItem>
            {locations.states.map((entry) => (
              <SelectItem key={entry.slug} value={entry.slug}>
                <SelectItemText>{entry.name}</SelectItemText>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterField>

      <FilterField label="City">
        <Select value={city} onValueChange={chooseCity}>
          <SelectTrigger aria-label="Filter by city" className={TRIGGER}>
            <SelectValue>{locations.cities.find((entry) => entry.slug === city)?.name ?? 'All cities'}</SelectValue>
          </SelectTrigger>
          <SelectContent className="max-h-72">
            <SelectItem value={ALL}>
              <SelectItemText>All cities</SelectItemText>
            </SelectItem>
            {cities.map((entry) => (
              <SelectItem key={entry.slug} value={entry.slug}>
                <SelectItemText>{entry.name}</SelectItemText>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FilterField>
    </div>
  );
}

const TRIGGER = 'h-control w-full rounded-lg border-border-subtle text-sm text-ink-800';

/**
 * A visible caption over a dropdown. The trigger keeps its own `aria-label`, so the
 * caption is for sighted users and is hidden from assistive tech to avoid saying it twice.
 */
export function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <span aria-hidden="true" className="mb-1.5 block text-meta font-medium text-ink-600">
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * "Use my current location": asks the browser for the device's position and opens the
 * nearest city with auctions. The position goes to our nearby lookup, rounded, and only
 * the city comes back.
 */
export function UseMyLocation({ query }: { query: ExploreQuery }) {
  const router = useRouter();
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function locate() {
    if (!('geolocation' in navigator)) {
      setNotice('Your browser cannot share its location.');
      return;
    }
    setLocating(true);
    setNotice(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const result = await requestApi<LocalListings | null>(
            `/api/locations/nearby?lat=${coarse(position.coords.latitude)}&lng=${coarse(position.coords.longitude)}`,
          );
          // Only a city that is actually near the device counts, not the busiest-city fallback.
          if (result.error || !result.data || result.data.source !== 'device') {
            setNotice('No auctions near your location yet. Choose a state or city instead.');
            return;
          }
          const near = result.data.city;
          router.push(buildExploreHref(query, { city: near.slug, state: stateSlug(near.state), loc: undefined, page: 1 }));
        } catch {
          setNotice('We could not look up your location. Please try again.');
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setNotice('Location access was not allowed. Choose a state or city instead.');
      },
      { enableHighAccuracy: false, maximumAge: 600_000, timeout: 10_000 },
    );
  }

  return (
    <div className="flex min-w-0 flex-col">
      <button
        type="button"
        onClick={locate}
        disabled={locating}
        className="inline-flex min-h-control-sm items-center gap-2 self-start rounded-md text-meta font-medium text-brand-600 hover:underline disabled:opacity-60"
      >
        <LocateFixed aria-hidden="true" className="size-4" />
        {locating ? 'Finding you…' : 'Use my current location'}
      </button>
      <p aria-live="polite" className="text-meta text-ink-500 empty:hidden">
        {notice}
      </p>
    </div>
  );
}
