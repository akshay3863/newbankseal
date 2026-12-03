import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { INDIAN_STATES } from './listing';

/**
 * The coverage map groups listings by state name, and city records must use the same
 * names (`createCitySchema`). If the map's GeoJSON is replaced, this fails until the
 * list is updated with it.
 */
describe('INDIAN_STATES', () => {
  it('names exactly the states the homepage map draws', () => {
    const geo = JSON.parse(readFileSync(join(process.cwd(), 'src/features/home/india-states.json'), 'utf8')) as {
      features: Array<{ properties: { name: string } }>;
    };
    const mapNames = [...new Set(geo.features.map((feature) => feature.properties.name))].sort();
    expect([...INDIAN_STATES].sort()).toEqual(mapNames);
  });
});
