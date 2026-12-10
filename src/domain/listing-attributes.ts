import type { AssetType } from './listing';

/**
 * The details that depend on what is being sold: bedrooms for a flat, fuel and
 * kilometres for a vehicle, purity and weight for gold.
 *
 * One declaration drives every surface — the server's validation, the admin form, the
 * public detail page and the demo examples — so a field added here appears everywhere,
 * and a field that is not declared here cannot be stored at all. Values are kept in
 * `listings.attributes` (jsonb) under these keys.
 *
 * Deliberately absent: anything that pins down the exact asset, such as a survey
 * number, a flat number or a vehicle's full registration number. The exact address is a
 * gated field (`ListingDetail.fullAddress`); a public attribute that identified the same
 * thing would leak it. A vehicle's RTO code is as far as these go.
 */

export type AttributeValue = string | number | boolean;
export type ListingAttributes = Record<string, AttributeValue>;

interface FieldBase {
  key: string;
  label: string;
  hint?: string;
}

export interface NumberAttributeField extends FieldBase {
  kind: 'number';
  min: number;
  max: number;
  /** Decimals allowed; 0 for whole numbers. */
  decimals: number;
  unit?: string;
  example: number;
}

export interface SelectAttributeField extends FieldBase {
  kind: 'select';
  options: Readonly<Record<string, string>>;
  example: string;
}

export interface TextAttributeField extends FieldBase {
  kind: 'text';
  maxLength: number;
  example: string;
}

export interface BooleanAttributeField extends FieldBase {
  kind: 'boolean';
  example: boolean;
}

export type AttributeField = NumberAttributeField | SelectAttributeField | TextAttributeField | BooleanAttributeField;

/** How the rest of the listing form and the detail page treat an asset type. */
export interface AssetProfile {
  /** Heading of the details section, in the form and on the detail page. */
  detailsHeading: string;
  /** Land and buildings have an area; a car or a gold chain does not. */
  usesArea: boolean;
  /** A building or project name means something only for built property. */
  usesBuilding: boolean;
  /** The unit a new listing starts with, as notices of this kind usually quote it. */
  defaultAreaUnit: 'sqft' | 'sqyd' | 'acre';
  /** What the detail page calls the "type" row. */
  typeLabel: string;
  titleExample: string;
  fields: readonly AttributeField[];
}

const FURNISHING = { unfurnished: 'Unfurnished', semi_furnished: 'Semi-furnished', furnished: 'Fully furnished' } as const;
const FACING = {
  north: 'North',
  north_east: 'North-east',
  east: 'East',
  south_east: 'South-east',
  south: 'South',
  south_west: 'South-west',
  west: 'West',
  north_west: 'North-west',
} as const;

const floor: NumberAttributeField = { key: 'floor', label: 'Floor', kind: 'number', min: -3, max: 200, decimals: 0, example: 3, hint: '0 for the ground floor.' };
const totalFloors: NumberAttributeField = { key: 'totalFloors', label: 'Floors in the building', kind: 'number', min: 1, max: 200, decimals: 0, example: 12 };
const parking: NumberAttributeField = { key: 'parking', label: 'Parking spaces', kind: 'number', min: 0, max: 500, decimals: 0, example: 1 };
const ageYears: NumberAttributeField = { key: 'ageYears', label: 'Age of the building', kind: 'number', min: 0, max: 200, decimals: 0, unit: 'years', example: 8 };
const roadWidth: NumberAttributeField = { key: 'roadWidthFt', label: 'Approach road width', kind: 'number', min: 1, max: 500, decimals: 0, unit: 'ft', example: 40 };
const frontage: NumberAttributeField = { key: 'frontageFt', label: 'Road frontage', kind: 'number', min: 1, max: 5000, decimals: 0, unit: 'ft', example: 30 };
const make = (example: string): TextAttributeField => ({ key: 'make', label: 'Make', kind: 'text', maxLength: 60, example });
const manufactureYear: NumberAttributeField = { key: 'manufactureYear', label: 'Year of manufacture', kind: 'number', min: 1950, max: 2100, decimals: 0, example: 2019 };

export const ASSET_PROFILES: Readonly<Record<AssetType, AssetProfile>> = {
  residential: {
    detailsHeading: 'Home details',
    usesArea: true,
    usesBuilding: true,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Property Type',
    titleExample: '3 BHK Apartment in Shankar Nagar, Raipur',
    fields: [
      { key: 'bedrooms', label: 'Bedrooms (BHK)', kind: 'number', min: 0, max: 20, decimals: 0, example: 3, hint: '0 for a studio.' },
      { key: 'bathrooms', label: 'Bathrooms', kind: 'number', min: 0, max: 20, decimals: 0, example: 2 },
      floor,
      totalFloors,
      { key: 'furnishing', label: 'Furnishing', kind: 'select', options: FURNISHING, example: 'semi_furnished' },
      { key: 'facing', label: 'Facing', kind: 'select', options: FACING, example: 'east' },
      parking,
      ageYears,
    ],
  },
  commercial: {
    detailsHeading: 'Commercial details',
    usesArea: true,
    usesBuilding: true,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Property Type',
    titleExample: 'Office Space in Salt Lake Sector V, Kolkata',
    fields: [
      {
        key: 'use',
        label: 'Use',
        kind: 'select',
        options: { office: 'Office', shop: 'Shop', showroom: 'Showroom', restaurant: 'Restaurant', hotel: 'Hotel', other: 'Other' },
        example: 'office',
      },
      floor,
      totalFloors,
      frontage,
      { key: 'furnishing', label: 'Fit-out', kind: 'select', options: { bare_shell: 'Bare shell', warm_shell: 'Warm shell', furnished: 'Fully fitted' }, example: 'warm_shell' },
      parking,
      ageYears,
    ],
  },
  industrial: {
    detailsHeading: 'Industrial details',
    usesArea: true,
    usesBuilding: true,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Property Type',
    titleExample: 'Industrial Shed in MIDC Ambad, Nashik',
    fields: [
      {
        key: 'use',
        label: 'Use',
        kind: 'select',
        options: { factory: 'Factory', shed: 'Shed', warehouse: 'Warehouse', cold_storage: 'Cold storage', other: 'Other' },
        example: 'shed',
      },
      { key: 'builtUpSqft', label: 'Built-up area', kind: 'number', min: 1, max: 10_000_000, decimals: 0, unit: 'sq ft', example: 6400, hint: 'The area above is the plot, as the notice quotes it.' },
      { key: 'powerLoadKva', label: 'Sanctioned power load', kind: 'number', min: 1, max: 1_000_000, decimals: 0, unit: 'kVA', example: 150 },
      { key: 'ceilingHeightFt', label: 'Clear height', kind: 'number', min: 1, max: 200, decimals: 1, unit: 'ft', example: 24 },
      roadWidth,
      ageYears,
    ],
  },
  land: {
    detailsHeading: 'Land details',
    usesArea: true,
    usesBuilding: false,
    defaultAreaUnit: 'sqyd',
    typeLabel: 'Property Type',
    titleExample: 'Residential Plot in Vaishali Nagar, Jaipur',
    fields: [
      {
        key: 'landUse',
        label: 'Land use',
        kind: 'select',
        options: { residential: 'Residential', commercial: 'Commercial', industrial: 'Industrial', agricultural: 'Agricultural', mixed: 'Mixed use' },
        example: 'residential',
      },
      { key: 'approval', label: 'Approval', kind: 'text', maxLength: 80, example: 'JDA approved', hint: 'As the notice states it, e.g. the approving authority.' },
      roadWidth,
      frontage,
      { key: 'cornerPlot', label: 'Corner plot', kind: 'boolean', example: false },
      { key: 'boundaryWall', label: 'Boundary wall', kind: 'boolean', example: true },
    ],
  },
  vehicle: {
    detailsHeading: 'Vehicle details',
    usesArea: false,
    usesBuilding: false,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Asset Type',
    titleExample: 'Maruti Suzuki Swift VXi, 2019',
    fields: [
      {
        key: 'vehicleType',
        label: 'Vehicle type',
        kind: 'select',
        options: { car: 'Car', two_wheeler: 'Two-wheeler', truck: 'Truck', bus: 'Bus', tractor: 'Tractor', construction: 'Construction equipment', other: 'Other' },
        example: 'car',
      },
      make('Maruti Suzuki'),
      { key: 'model', label: 'Model', kind: 'text', maxLength: 60, example: 'Swift VXi' },
      manufactureYear,
      { key: 'fuel', label: 'Fuel', kind: 'select', options: { petrol: 'Petrol', diesel: 'Diesel', cng: 'CNG', electric: 'Electric', hybrid: 'Hybrid' }, example: 'petrol' },
      { key: 'transmission', label: 'Transmission', kind: 'select', options: { manual: 'Manual', automatic: 'Automatic' }, example: 'manual' },
      { key: 'kmDriven', label: 'Odometer', kind: 'number', min: 0, max: 5_000_000, decimals: 0, unit: 'km', example: 48_200 },
      { key: 'owners', label: 'Owners so far', kind: 'number', min: 1, max: 20, decimals: 0, example: 1 },
      {
        key: 'rtoCode',
        label: 'Registered at (RTO)',
        kind: 'text',
        maxLength: 10,
        example: 'CG-04',
        hint: 'The RTO code only, never the full registration number.',
      },
    ],
  },
  machinery: {
    detailsHeading: 'Machinery details',
    usesArea: false,
    usesBuilding: false,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Asset Type',
    titleExample: 'CNC Lathe and Tooling Lot, Pandesara',
    fields: [
      { key: 'machineType', label: 'Machine type', kind: 'text', maxLength: 80, example: 'CNC lathe' },
      make('Jyoti CNC'),
      { key: 'model', label: 'Model', kind: 'text', maxLength: 60, example: 'DX 200' },
      manufactureYear,
      { key: 'quantity', label: 'Units in the lot', kind: 'number', min: 1, max: 100_000, decimals: 0, example: 4 },
      { key: 'condition', label: 'Condition', kind: 'select', options: { working: 'Working', needs_repair: 'Needs repair', scrap: 'Sold as scrap' }, example: 'working' },
    ],
  },
  gold: {
    detailsHeading: 'Gold details',
    usesArea: false,
    usesBuilding: false,
    defaultAreaUnit: 'sqft',
    typeLabel: 'Asset Type',
    titleExample: 'Gold Ornaments, 46 g',
    fields: [
      { key: 'form', label: 'Form', kind: 'select', options: { ornaments: 'Ornaments', coins: 'Coins', bars: 'Bars', mixed: 'Mixed' }, example: 'ornaments' },
      { key: 'grossWeightG', label: 'Gross weight', kind: 'number', min: 0.001, max: 1_000_000, decimals: 3, unit: 'g', example: 46.2 },
      { key: 'netWeightG', label: 'Net gold weight', kind: 'number', min: 0.001, max: 1_000_000, decimals: 3, unit: 'g', example: 42.8 },
      { key: 'purityKarat', label: 'Purity', kind: 'select', options: { '24': '24 karat', '22': '22 karat', '20': '20 karat', '18': '18 karat', '14': '14 karat' }, example: '22' },
      { key: 'itemCount', label: 'Pieces', kind: 'number', min: 1, max: 10_000, decimals: 0, example: 5 },
    ],
  },
};

/** A loose bound on the raw payload, before the per-type rules run. */
export const MAX_ATTRIBUTE_KEYS = 30;

export type AttributeIssues = Record<string, string[]>;

/** Where an attribute's error is reported: one flat key, so the form can put it under the field. */
export const attributeErrorKey = (key: string) => `attributes.${key}`;

function decimalsOf(value: number): number {
  const text = String(value);
  const dot = text.indexOf('.');
  return dot === -1 ? 0 : text.length - dot - 1;
}

/**
 * Check `raw` against `assetType`'s fields and return what may be stored.
 *
 * Strict for input: an unknown key, a value of the wrong kind or out of range is an
 * issue rather than silently dropped, so the admin learns the value was not saved. Blank
 * values (null, '') mean "not given" and are left out. Keys belonging to another asset
 * type are refused too — the form sends only the current type's.
 */
export function checkListingAttributes(
  assetType: AssetType,
  raw: Readonly<Record<string, unknown>>,
): { value: ListingAttributes; issues: AttributeIssues } {
  const fields = new Map(ASSET_PROFILES[assetType].fields.map((field) => [field.key, field]));
  const value: ListingAttributes = {};
  const issues: AttributeIssues = {};
  const fail = (key: string, message: string) => {
    (issues[attributeErrorKey(key)] ??= []).push(message);
  };

  for (const [key, input] of Object.entries(raw)) {
    if (input === null || input === undefined || input === '') continue;
    const field = fields.get(key);
    if (!field) {
      fail(key, `Not a detail of a ${ASSET_TYPE_NOUN[assetType]}`);
      continue;
    }
    switch (field.kind) {
      case 'number': {
        if (typeof input !== 'number' || !Number.isFinite(input)) fail(key, 'Enter a number');
        else if (input < field.min || input > field.max) fail(key, `Enter a value from ${field.min} to ${field.max}`);
        else if (decimalsOf(input) > field.decimals) fail(key, field.decimals === 0 ? 'Use a whole number' : `Use at most ${field.decimals} decimals`);
        else value[key] = input;
        break;
      }
      case 'select': {
        if (typeof input !== 'string' || !Object.hasOwn(field.options, input)) fail(key, 'Choose one of the options');
        else value[key] = input;
        break;
      }
      case 'text': {
        const text = typeof input === 'string' ? input.trim() : null;
        if (text === null) fail(key, 'Enter text');
        else if (text.length > field.maxLength) fail(key, `Keep this under ${field.maxLength} characters`);
        else if (text) value[key] = text;
        break;
      }
      case 'boolean': {
        if (typeof input !== 'boolean') fail(key, 'Choose yes or no');
        else value[key] = input;
        break;
      }
    }
  }
  return { value, issues };
}

/**
 * Lenient read of what is stored: whatever no longer fits the listing's asset type is
 * dropped rather than shown. Used on the way out, where an old or hand-edited value must
 * not break a page.
 */
export function readListingAttributes(assetType: AssetType, stored: unknown): ListingAttributes {
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)) return {};
  const value: ListingAttributes = {};
  for (const field of ASSET_PROFILES[assetType].fields) {
    const single = checkListingAttributes(assetType, { [field.key]: (stored as Record<string, unknown>)[field.key] });
    const kept = single.value[field.key];
    if (kept !== undefined) value[field.key] = kept;
  }
  return value;
}

/** One row of the details grid: label and display text, or null when not given. */
export interface AttributeFact {
  key: string;
  label: string;
  value: string | null;
}

/**
 * Every field of the asset type, in declared order, ready to display. Missing values are
 * kept as null so the page can show a dash: a missing figure should read as missing.
 * `formatNumber` is passed in so this module stays free of locale code.
 */
export function describeListingAttributes(
  assetType: AssetType,
  attributes: ListingAttributes,
  formatNumber: (value: number) => string,
): AttributeFact[] {
  return ASSET_PROFILES[assetType].fields.map((field) => {
    const raw = attributes[field.key];
    let value: string | null = null;
    if (raw !== undefined) {
      switch (field.kind) {
        case 'number':
          value = typeof raw === 'number' ? `${formatNumber(raw)}${field.unit ? ` ${field.unit}` : ''}` : null;
          break;
        case 'select':
          value = typeof raw === 'string' ? (field.options[raw] ?? null) : null;
          break;
        case 'text':
          value = typeof raw === 'string' ? raw : null;
          break;
        case 'boolean':
          value = raw === true ? 'Yes' : raw === false ? 'No' : null;
          break;
      }
    }
    return { key: field.key, label: field.label, value };
  });
}

/** The example values, for the demo data and the form's "Fill with example" button. */
export function exampleAttributes(assetType: AssetType): ListingAttributes {
  return Object.fromEntries(ASSET_PROFILES[assetType].fields.map((field) => [field.key, field.example]));
}

const ASSET_TYPE_NOUN: Record<AssetType, string> = {
  residential: 'home',
  commercial: 'commercial property',
  industrial: 'industrial property',
  land: 'plot of land',
  vehicle: 'vehicle',
  machinery: 'machinery lot',
  gold: 'gold lot',
};

// --- Map location ------------------------------------------------------------------------

/**
 * India's extent, with a margin for the islands. A pin outside it is a slip of the mouse
 * or swapped coordinates, never a real Indian auction.
 */
export const INDIA_BOUNDS = { minLatitude: 6, maxLatitude: 37.5, minLongitude: 68, maxLongitude: 97.5 } as const;

/**
 * Decimals a stored coordinate keeps: three is about 110 metres. The map pin is public,
 * while the exact address is gated, so the pin must not resolve to a single building
 * (see `listings.latitude`). Rounding happens on the server, whatever the client sent.
 */
export const COORDINATE_DECIMALS = 3;

export function roundCoordinate(value: number): number {
  const factor = 10 ** COORDINATE_DECIMALS;
  return Math.round(value * factor) / factor;
}
