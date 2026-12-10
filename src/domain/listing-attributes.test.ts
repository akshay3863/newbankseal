import { describe, expect, it } from 'vitest';
import { stateAt } from '@/features/admin/india-geo';
import { INDIAN_STATES, type AssetType } from './listing';
import { ASSET_PROFILES, checkListingAttributes, describeListingAttributes, INDIA_BOUNDS, readListingAttributes, roundCoordinate } from './listing-attributes';
import { LISTING_EXAMPLES } from './listing-examples';

describe('asset details', () => {
  it('keep what fits, drop blanks, and report the rest under each field', () => {
    const { value, issues } = checkListingAttributes('residential', {
      bedrooms: 3,
      bathrooms: '',
      floor: null,
      furnishing: 'semi_furnished',
      facing: 'up',
      parking: 1.5,
      fuel: 'petrol',
    });
    expect(value).toEqual({ bedrooms: 3, furnishing: 'semi_furnished' });
    expect(Object.keys(issues).sort()).toEqual(['attributes.facing', 'attributes.fuel', 'attributes.parking']);
  });

  it('enforce ranges and decimals per field', () => {
    expect(checkListingAttributes('gold', { grossWeightG: 12.345 }).issues).toEqual({});
    expect(checkListingAttributes('gold', { grossWeightG: 12.3456 }).issues).toHaveProperty(['attributes.grossWeightG']);
    expect(checkListingAttributes('vehicle', { manufactureYear: 1900 }).issues).toHaveProperty(['attributes.manufactureYear']);
    expect(checkListingAttributes('land', { cornerPlot: 'yes' }).issues).toHaveProperty(['attributes.cornerPlot']);
  });

  it('read stored values leniently, dropping what no longer fits the type', () => {
    expect(readListingAttributes('vehicle', { bedrooms: 3, fuel: 'diesel' })).toEqual({ fuel: 'diesel' });
    expect(readListingAttributes('vehicle', 'not an object')).toEqual({});
  });

  it('describe every field of the type for the detail page, with a gap for what is missing', () => {
    const facts = describeListingAttributes('land', { landUse: 'agricultural', roadWidthFt: 40, boundaryWall: false }, String);
    expect(facts.map((fact) => fact.label)).toEqual(ASSET_PROFILES.land.fields.map((field) => field.label));
    expect(facts).toEqual(
      expect.arrayContaining([
        { key: 'landUse', label: 'Land use', value: 'Agricultural' },
        { key: 'roadWidthFt', label: 'Approach road width', value: '40 ft' },
        { key: 'boundaryWall', label: 'Boundary wall', value: 'No' },
        { key: 'cornerPlot', label: 'Corner plot', value: null },
      ]),
    );
  });

  it('round a map pin to about 100 metres', () => {
    expect(roundCoordinate(21.251_437)).toBe(21.251);
    expect(roundCoordinate(81.659_6)).toBe(81.66);
  });
});

describe('testing examples', () => {
  const types = Object.keys(LISTING_EXAMPLES) as AssetType[];

  it('cover every asset type', () => {
    expect([...types].sort()).toEqual((Object.keys(ASSET_PROFILES) as AssetType[]).sort());
  });

  it.each(types)('%s: fills every detail, validly, and uses the area only where the type has one', (type) => {
    const example = LISTING_EXAMPLES[type];
    const { value, issues } = checkListingAttributes(type, example.attributes);
    expect(issues).toEqual({});
    expect(Object.keys(value)).toHaveLength(ASSET_PROFILES[type].fields.length);
    expect(example.areaValue !== null).toBe(ASSET_PROFILES[type].usesArea);
  });

  it.each(types)('%s: pins a point inside India, in the state its city is in', (type) => {
    const example = LISTING_EXAMPLES[type];
    expect(INDIAN_STATES).toContain(example.state);
    expect(example.latitude).toBeGreaterThan(INDIA_BOUNDS.minLatitude);
    expect(example.longitude).toBeLessThan(INDIA_BOUNDS.maxLongitude);
    expect(stateAt(example.latitude, example.longitude)).toBe(example.state);
  });
});
