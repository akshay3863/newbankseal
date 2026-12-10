'use client';

import 'leaflet/dist/leaflet.css';

import type { CircleMarker, Map as LeafletMap } from 'leaflet';
import { useEffect, useRef } from 'react';
import { INDIA_VIEW, stateBounds } from '../india-geo';

/**
 * The listing form's map: click to drop the pin, which the parent stores.
 *
 * Same stack as the public "Nearby Places" map (Leaflet, OpenStreetMap tiles, bundled
 * rather than from a CDN), so the CSP needs nothing new. Loaded by its parent through
 * `next/dynamic` with SSR off: Leaflet touches `window` at import time.
 */
export default function LocationMap({
  latitude,
  longitude,
  focusState,
  onPick,
}: {
  latitude: number | null;
  longitude: number | null;
  /** Fit the map to this state while no pin is set. */
  focusState: string | null;
  onPick: (latitude: number, longitude: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const markerRef = useRef<CircleMarker | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  // The latest callback, so the map's click handler, bound once, never calls a stale one.
  const onPickRef = useRef(onPick);
  onPickRef.current = onPick;
  const hasPin = latitude !== null && longitude !== null;

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const L = await import('leaflet');
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: INDIA_VIEW.center,
        zoom: INDIA_VIEW.zoom,
        // The form scrolls; the wheel belongs to the page until the admin uses the buttons.
        scrollWheelZoom: false,
      });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18,
        // Attribution is a licence condition of ODbL, not decoration — do not remove.
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(map);
      map.on('click', (event) => onPickRef.current(event.latlng.lat, event.latlng.lng));
      mapRef.current = map;
      // Draw whatever the props already hold, now that the map exists.
      setView();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // Created once; the effect below follows the props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function setView() {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!L || !map) return;

    if (latitude !== null && longitude !== null) {
      // The colour comes from the theme, so the pin matches the rest of the admin.
      const brand = getComputedStyle(document.documentElement).getPropertyValue('--color-brand-600').trim();
      const surface = getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim();
      if (!markerRef.current) {
        markerRef.current = L.circleMarker([latitude, longitude], {
          radius: 9,
          weight: 3,
          color: surface || 'white',
          fillColor: brand || 'blue',
          fillOpacity: 1,
        })
          .addTo(map)
          .bindTooltip('Listing location (public, approximate)', { direction: 'top' });
      } else {
        markerRef.current.setLatLng([latitude, longitude]);
      }
      if (!map.getBounds().contains([latitude, longitude]) || map.getZoom() < 10) {
        map.setView([latitude, longitude], Math.max(map.getZoom(), 13));
      }
      return;
    }

    markerRef.current?.remove();
    markerRef.current = null;
    const bounds = focusState ? stateBounds(focusState) : null;
    if (bounds) map.fitBounds(bounds, { padding: [12, 12] });
    else map.setView(INDIA_VIEW.center, INDIA_VIEW.zoom);
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(setView, [latitude, longitude, hasPin ? null : focusState]);

  return (
    <div
      ref={containerRef}
      // The latitude and longitude inputs beside it do the same job by keyboard.
      role="presentation"
      className="relative isolate z-0 h-full w-full cursor-crosshair [&_.leaflet-container]:font-sans"
    />
  );
}
