import indiaStates from '@/features/home/india-states.json';

/**
 * State outlines for the listing form's map, from the same GeoJSON the homepage coverage
 * map draws. Using that file, and not a second source, keeps the state a pin falls in
 * named exactly as `INDIAN_STATES` and the cities table name it.
 *
 * The outlines are simplified for drawing at country scale, so near a border the answer
 * can be wrong by a kilometre or two. The form treats a mismatch as a warning, never as
 * an error, and the server does not use this at all.
 */

type Ring = ReadonlyArray<readonly [number, number]>;
type Polygon = readonly Ring[];

interface StateShape {
  name: string;
  polygons: readonly Polygon[];
  /** [[south, west], [north, east]], as Leaflet's `fitBounds` takes it. */
  bounds: [[number, number], [number, number]];
}

interface Feature {
  properties: { name: string };
  geometry: { type: string; coordinates: unknown };
}

function toPolygons(geometry: Feature['geometry']): Polygon[] {
  if (geometry.type === 'Polygon') return [geometry.coordinates as Polygon];
  if (geometry.type === 'MultiPolygon') return geometry.coordinates as Polygon[];
  return [];
}

const SHAPES: readonly StateShape[] = (indiaStates.features as Feature[]).map((feature) => {
  const polygons = toPolygons(feature.geometry);
  let south = 90;
  let west = 180;
  let north = -90;
  let east = -180;
  for (const polygon of polygons) {
    for (const [lng, lat] of polygon[0] ?? []) {
      south = Math.min(south, lat);
      north = Math.max(north, lat);
      west = Math.min(west, lng);
      east = Math.max(east, lng);
    }
  }
  return { name: feature.properties.name, polygons, bounds: [[south, west], [north, east]] };
});

/** Even-odd ray cast. GeoJSON rings are [longitude, latitude]. */
function inRing(ring: Ring, lat: number, lng: number): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i] as readonly [number, number];
    const [xj, yj] = ring[j] as readonly [number, number];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function inPolygon(polygon: Polygon, lat: number, lng: number): boolean {
  const [outer, ...holes] = polygon;
  return Boolean(outer && inRing(outer, lat, lng)) && !holes.some((hole) => inRing(hole, lat, lng));
}

/** The state a point falls in, by the map's name for it; null at sea or abroad. */
export function stateAt(lat: number, lng: number): string | null {
  return SHAPES.find((shape) => shape.polygons.some((polygon) => inPolygon(polygon, lat, lng)))?.name ?? null;
}

export function stateBounds(name: string): StateShape['bounds'] | null {
  return SHAPES.find((shape) => shape.name === name)?.bounds ?? null;
}

/** India, for a map with no state chosen yet. */
export const INDIA_VIEW = { center: [22.5, 80] as [number, number], zoom: 4 };
