'use client';

import 'leaflet/dist/leaflet.css';

import type { FeatureCollection } from 'geojson';
import type { LatLngExpression, Layer, Map as LeafletMap, Marker } from 'leaflet';
import { useRouter } from 'next/navigation';
import { type CSSProperties, useEffect, useMemo, useRef } from 'react';
import { formatCount } from '@/lib/format';
import { type StateFacet, stateSlug } from '@/domain/listing';
import { buildExploreHref } from '@/features/explore/lib/href';
import { exploreQuerySchema } from '@/lib/validation/listing';
import indiaStates from '../india-states.json';

/**
 * One pin per state, on the state's `label` point.
 *
 * The label is the pole of inaccessibility of the state's mainland — the point deepest
 * inside its outline — computed once when the boundary file was built. Not the
 * centroid: for a crescent like West Bengal or a ring like Goa-and-surroundings the
 * centroid can land outside the state, which on a map reads as the wrong place. Islands
 * are ignored for the same reason, or the Andamans would drag a pin out to sea.
 */
interface MapMarker {
  name: string;
  lon: number;
  lat: number;
  listings: number;
}

const LABEL_POINTS = new Map(
  indiaStates.features.map((feature) => [feature.properties.name, feature.properties.label] as const),
);

/** States are matched by name; one the map does not know is left off rather than guessed at. */
function toMarkers(states: readonly StateFacet[]): MapMarker[] {
  return states.flatMap((state) => {
    const [lon, lat] = LABEL_POINTS.get(state.name) ?? [];
    if (lon === undefined || lat === undefined || state.listingCount <= 0) return [];
    return [{ name: state.name, lon, lat, listings: state.listingCount }];
  });
}

// Leaflet takes colours as strings, not classes, so these mirror tokens in globals.css.
const STATE_FILL = '#c9ced6'; // ink-300
const STATE_FILL_COVERED = '#bfdbfe'; // brand-200
const BRAND = '#1570ef'; // brand-600

/**
 * India coverage map, drawn by Leaflet.
 *
 * The pins and their tooltip are the library's: Leaflet positions them and re-projects
 * everything when the container resizes. Hovering or focusing a pin shows a card with
 * its figure; a click on the pin or on the card opens the browse page filtered to that
 * state. That is the whole
 * reason this replaced a hand-drawn SVG with hand-written popover state.
 *
 * Deliberately no tile layer. The design calls for flat grey states on the page ground,
 * not a street map, so only the boundary GeoJSON is drawn. Which also means no tile
 * requests, no attribution obligation, no third-party host in the CSP and nothing to
 * pay for — the geometry ships in the bundle (51 KB, simplified from Natural Earth).
 *
 * Every navigation gesture is off. This is a coverage illustration inside a marketing
 * section: a pannable, zoomable map here would swallow page scroll on a phone and
 * wander out of its framing.
 *
 * BOUNDARY NOTE. Natural Earth draws the de facto line of control, which leaves out
 * territory the Government of India's official map shows, and Indian law requires that
 * depiction. `india-states.json` therefore keeps Natural Earth for every state but
 * extends Jammu & Kashmir and Ladakh to the official outline, with the missing area
 * taken from DataMeet's CC0 `india-composite.geojson` (github.com/datameet/maps,
 * `Country/`). It is split as in the Survey of India's 2019 map: PoK goes to Jammu &
 * Kashmir; Gilgit-Baltistan, the Shaksgam valley and Aksai Chin go to Ladakh. Two
 * slivers along the Tibet border went to Ladakh and Himachal Pradesh. Both sources need
 * no attribution, so the map still carries none. If this file is ever regenerated from
 * a fresh Natural Earth download, the extension has to be redone — and so do the
 * `label` points each state carries for its pin (shapely's `polylabel` on the largest
 * polygon of the state, tolerance 0.01°).
 */

/**
 * Pin footprint in screen pixels — just above the glyph's drawn height.
 *
 * Enough that two stacked pins clear each other, and no more. Pushing harder than the
 * artwork needs throws a pin clean off its state, which on a country-scale map reads as
 * the wrong state rather than a tidier cluster.
 *
 * It doubles as each pin's hit area, published to CSS as `--bs-pin-hit`. The two have
 * to be the same number: a larger hit area would overlap the neighbouring pin's centre
 * and swallow taps meant for it, which is exactly what happens at phone widths around
 * Delhi, where three states' pins sit inside 40px. That puts the target under the 44px
 * comfortable minimum, accepted here because the map is an illustration: the largest
 * states are repeated as text in the card beside it, and every pin's own tooltip carries
 * its figure.
 */
const MIN_SEPARATION = 24;

/** Leaflet's `fitBounds` inset, in pixels, so pins near the coast are not clipped. */
const FIT_PADDING: [number, number] = [16, 26];

const PIN_SIZE: [number, number] = [15, 20];

/** The same teardrop the SVG map drew, so the swap is invisible. */
function pinSvg(): string {
  return `<svg width="15" height="20" viewBox="0 0 22 30" fill="none" aria-hidden="true">
    <path d="M11 0C4.925 0 0 4.925 0 11c0 7.7 11 19 11 19s11-11.3 11-19c0-6.075-4.925-11-11-11Z" class="bs-pin-body" />
    <circle cx="11" cy="11" r="4.2" fill="#fff" />
  </svg>`;
}

/** Goes into Leaflet's tooltip as a string, so the interpolations are escaped by hand. */
function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] ?? char,
  );
}

/**
 * The whole card is one link to the state's listings, so a reader who moves onto the
 * tooltip to click it lands where the pin would have taken them. `tabindex="-1"`:
 * the pin is already the keyboard stop for this state, and a second one inside a
 * hover card would be unreachable anyway.
 */
function tooltipHtml(marker: MapMarker, href: string): string {
  return `<a class="bs-tooltip-link" href="${escapeHtml(href)}" tabindex="-1">
    <span class="bs-popup-city">${escapeHtml(marker.name)}</span>
    <span class="bs-popup-count"><strong>${escapeHtml(formatCount(marker.listings))}</strong> listings</span>
    <span class="bs-tooltip-cta">View listings &rarr;</span>
  </a>`;
}

/**
 * How long the tooltip outlives the pointer leaving the pin. Long enough to cross the
 * few pixels between the pin and the card above it; short enough that sweeping across
 * the map does not leave a trail of stale cards.
 */
const TOOLTIP_GRACE_MS = 200;

/** Browse with every default applied, so the state is the only parameter written. */
const UNFILTERED = exploreQuerySchema.parse({});

/** The browse page, filtered to one state: where a pin leads. */
function stateHref(marker: MapMarker): string {
  return buildExploreHref(UNFILTERED, { state: stateSlug(marker.name) });
}

interface Placement {
  marker: MapMarker;
  /** Screen position of the state's label point. */
  anchor: { x: number; y: number };
  /** Where the pin is drawn, after collision resolution. */
  pin: { x: number; y: number };
  displaced: boolean;
}

/**
 * Spread overlapping pins apart, in screen space.
 *
 * Pins are a state apart, but small neighbours are not far apart on a phone — Delhi's
 * pin sits a few pixels from Haryana's and Uttar Pradesh's — and drawn at their true
 * positions the upper pin would swallow clicks meant for the lower one. This is the
 * standard cartographic answer: nudge colliding markers outward and draw a leader back
 * to the real coordinate, so every pin stays reachable without lying about location.
 *
 * Screen space rather than degrees, because the separation that matters is the one the
 * reader sees; the same nudge in degrees would be too small on a wide screen and too
 * large on a narrow one.
 */
function place(markers: readonly MapMarker[], project: (marker: MapMarker) => { x: number; y: number }): Placement[] {
  const placed: Placement[] = [];

  // North to south, so the fan reads naturally and ties break the same way every time.
  const ordered = [...markers].sort((a, b) => b.lat - a.lat || a.name.localeCompare(b.name));

  for (const marker of ordered) {
    const anchor = project(marker);
    let { x, y } = anchor;

    for (let pass = 0; pass < 24; pass += 1) {
      let collided = false;

      for (const other of placed) {
        const dx = x - other.pin.x;
        const dy = y - other.pin.y;
        const distance = Math.hypot(dx, dy);
        if (distance >= MIN_SEPARATION) continue;

        collided = true;
        // Exactly coincident: push straight down rather than dividing by zero.
        const angle = distance < 0.001 ? Math.PI / 2 : Math.atan2(dy, dx);
        const push = MIN_SEPARATION - distance;
        x += Math.cos(angle) * push;
        y += Math.sin(angle) * push;
      }

      if (!collided) break;
    }

    placed.push({ marker, anchor, pin: { x, y }, displaced: Math.hypot(x - anchor.x, y - anchor.y) > 1 });
  }

  return placed;
}

export default function CoverageMap({ states }: { states: readonly StateFacet[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const markers = useMemo(() => toMarkers(states), [states]);
  const covered = useMemo(() => new Set(markers.map((marker) => marker.name)), [markers]);
  const mapRef = useRef<LeafletMap | null>(null);
  const router = useRouter();

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let cancelled = false;
    let teardown: (() => void) | undefined;

    void (async () => {
      // Leaflet touches `window` at import time, so it is pulled in here rather than at
      // module scope. The parent already renders this client-only for the same reason.
      const L = await import('leaflet');
      if (cancelled || mapRef.current) return;

      const map = L.map(container, {
        zoomControl: false,
        attributionControl: false,
        // An illustration, not a tool: nothing here should move under the reader.
        dragging: false,
        scrollWheelZoom: false,
        doubleClickZoom: false,
        boxZoom: false,
        touchZoom: false,
        keyboard: false,
        // Fractional zoom, so the country fills whatever width the column happens to
        // be instead of snapping to the next whole level and leaving a margin.
        zoomSnap: 0,
      });

      const boundary = L.geoJSON(indiaStates as FeatureCollection, {
        // The flat grey-on-white treatment the design uses, with the states we list in
        // lifted to a pale brand tint so coverage reads before any pin is opened.
        style: (feature) => ({
          fillColor: covered.has(feature?.properties?.name) ? STATE_FILL_COVERED : STATE_FILL,
          fillOpacity: 1,
          color: '#ffffff',
          weight: 1.4,
          lineJoin: 'round',
        }),
        // Only the pins are interactive; a click on Rajasthan should do nothing.
        interactive: false,
      }).addTo(map);

      const bounds = boundary.getBounds();
      const overlays: Layer[] = [];

      // One tooltip shared by every pin, opened and closed by hand rather than bound to
      // each marker. A bound tooltip closes the instant the pointer leaves the pin, so
      // the reader can never reach it to click; this one waits out a short grace period
      // and stays open while the pointer is over it.
      const tooltip = L.tooltip({
        className: 'bs-tooltip',
        direction: 'top',
        opacity: 1,
        interactive: true,
        // Unbound, so the icon's `tooltipAnchor` does not apply: lift it clear of the pin.
        offset: [0, -PIN_SIZE[1]],
      });
      let activePin: Marker | null = null;
      let closeTimer: ReturnType<typeof setTimeout> | undefined;
      let tooltipWired = false;

      const cancelClose = () => clearTimeout(closeTimer);
      const closeTooltip = () => {
        cancelClose();
        activePin?.getElement()?.classList.remove('is-open');
        activePin = null;
        tooltip.close();
      };
      const scheduleClose = () => {
        cancelClose();
        closeTimer = setTimeout(closeTooltip, TOOLTIP_GRACE_MS);
      };

      // Plain clicks go through the router, so the page swaps without a full load;
      // a modified click (new tab, new window) is left to the browser's own link.
      const onTooltipClick = (event: MouseEvent) => {
        const link = (event.target as Element).closest('a');
        if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        router.push(link.getAttribute('href') ?? '/explore');
      };

      const openTooltip = (pin: Marker, marker: MapMarker, href: string) => {
        cancelClose();
        if (activePin === pin) return;
        activePin?.getElement()?.classList.remove('is-open');
        activePin = pin;
        // Leaflet marks nothing on the marker for a tooltip, so the darker active pin
        // is flagged here rather than derived in React state.
        pin.getElement()?.classList.add('is-open');
        tooltip.setLatLng(pin.getLatLng()).setContent(tooltipHtml(marker, href)).openOn(map);

        // The container exists only after the first open, and Leaflet keeps it across
        // closes, so its listeners are attached once.
        const element = tooltip.getElement();
        if (!tooltipWired && element) {
          tooltipWired = true;
          element.addEventListener('mouseenter', cancelClose);
          element.addEventListener('mouseleave', scheduleClose);
          element.addEventListener('click', onTooltipClick);
        }
      };

      const draw = () => {
        // Positions are about to be recomputed; a card left open would point at nothing.
        closeTooltip();
        map.fitBounds(bounds, { padding: FIT_PADDING, animate: false });

        for (const layer of overlays) layer.remove();
        overlays.length = 0;

        const placements = place(markers, (marker) => map.latLngToContainerPoint([marker.lat, marker.lon]));

        for (const { marker, anchor, pin, displaced } of placements) {
          const anchorLatLng = map.containerPointToLatLng([anchor.x, anchor.y]);
          const pinLatLng = map.containerPointToLatLng([pin.x, pin.y]);

          if (displaced) {
            // Leader back to the true coordinate, so a nudged pin still tells the truth.
            overlays.push(
              L.polyline([anchorLatLng, pinLatLng] as LatLngExpression[], {
                color: BRAND,
                opacity: 0.6,
                weight: 1.5,
                interactive: false,
              }).addTo(map),
              L.circleMarker(anchorLatLng, {
                radius: 2,
                color: BRAND,
                fillColor: BRAND,
                fillOpacity: 1,
                weight: 0,
                interactive: false,
              }).addTo(map),
            );
          }

          const label = `${marker.name}: ${formatCount(marker.listings)} listings`;
          const href = stateHref(marker);

          const pinMarker = L.marker(pinLatLng, {
            icon: L.divIcon({
              className: 'bs-pin',
              html: pinSvg(),
              iconSize: PIN_SIZE,
              // The tip, not the centre, sits on the point.
              iconAnchor: [PIN_SIZE[0] / 2, PIN_SIZE[1]],
            }),
            // Focusable and Enter-activated: Leaflet fires `click` on Enter. No `title`,
            // which would stack the browser's own tooltip on top of ours.
            keyboard: true,
            riseOnHover: true,
          }).addTo(map);

          // The pin navigates, so it is announced as a link to the state's listings,
          // not as Leaflet's default `role="button"`.
          const element = pinMarker.getElement();
          element?.setAttribute('role', 'link');
          element?.setAttribute('aria-label', `${label}. View listings in ${marker.name}`);

          pinMarker.on('click', () => router.push(href));
          pinMarker.on('mouseover', () => {
            openTooltip(pinMarker, marker, href);
            // Warm the route on intent, so the click lands on a page already fetched.
            router.prefetch(href);
          });
          pinMarker.on('mouseout', scheduleClose);
          // Keyboard readers get the same card on focus; the figures are also in the
          // pin's own label, so nothing is lost if it is dismissed.
          element?.addEventListener('focus', () => openTooltip(pinMarker, marker, href));
          element?.addEventListener('blur', scheduleClose);

          overlays.push(pinMarker);
        }
      };

      draw();

      // Re-project when the column changes width — Leaflet does not watch its own box,
      // and the pin placement above is computed in pixels, so it has to be redone.
      const observer = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
        draw();
      });
      observer.observe(container);

      // Content that appears on hover or focus must be dismissible without moving
      // either (WCAG 1.4.13). Leaflet's Escape handling rides on the keyboard handler
      // switched off above, so it is wired at the document here.
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') closeTooltip();
      };

      document.addEventListener('keydown', onKeyDown);

      mapRef.current = map;
      teardown = () => {
        observer.disconnect();
        cancelClose();
        document.removeEventListener('keydown', onKeyDown);
      };
    })();

    return () => {
      cancelled = true;
      teardown?.();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [markers, covered, router]);

  return (
    <div
      ref={containerRef}
      // The aspect the SVG map drew at, so nothing around it shifts.
      //
      // `isolate` is load-bearing: Leaflet gives its panes z-index values up to 1000,
      // and without a stacking context of their own those resolve against the root and
      // paint over the sticky header and the mobile menu panel.
      // `bs-map` carries the flat, transparent look; it has to be a plain class in
      // globals.css rather than utilities here, because Leaflet's own stylesheet paints
      // this same element and loads after Tailwind's.
      className="bs-map relative isolate z-0 aspect-1000/1071 w-full"
      style={{ '--bs-pin-hit': `${MIN_SEPARATION}px` } as CSSProperties}
      role="group"
      aria-label="States where we currently list auctions"
    />
  );
}
