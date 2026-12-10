import type { AssetType, PossessionType, SaleType } from './listing';
import { ASSET_PROFILES, exampleAttributes, type ListingAttributes } from './listing-attributes';

/**
 * One complete, made-up listing per asset type, for testing.
 *
 * The admin form's "Fill with example" button and the demo database both read these, so
 * a draft filled from the button can be checked field by field against the published
 * example of the same type at `/listings/<slug>`. Every value is fictitious; the
 * coordinates are locality centres, not buildings.
 */
export interface ListingExample {
  /** Public address of the demo copy (`npm run dev:demo`). */
  slug: string;
  referenceNo: string;
  title: string;
  description: string;
  saleType: SaleType;
  possessionType: PossessionType;
  /** Seed city and its state, as `INDIAN_STATES` names it. */
  citySlug: string;
  cityName: string;
  state: string;
  locality: string;
  pincode: string;
  addressLine: string;
  latitude: number;
  longitude: number;
  areaValue: number | null;
  areaUnit: 'sqft' | 'sqyd' | 'acre' | null;
  buildingName: string | null;
  borrowerName: string;
  attributes: ListingAttributes;
  reservePriceInr: number;
  emdAmountInr: number;
  bidIncrementInr: number;
}

const SAMPLE = 'Sample data for testing: it does not describe a real auction.';

export const LISTING_EXAMPLES: Readonly<Record<AssetType, ListingExample>> = {
  residential: {
    slug: 'example-residential-3-bhk-apartment-shankar-nagar-raipur',
    referenceNo: 'DEMO-910001',
    title: ASSET_PROFILES.residential.titleExample,
    description: `A third-floor 3 BHK apartment with a covered parking bay, a modular kitchen and an east-facing balcony. The society has a lift, power back-up and security. ${SAMPLE}`,
    saleType: 'sarfaesi',
    possessionType: 'physical',
    citySlug: 'raipur',
    cityName: 'Raipur',
    state: 'Chhattisgarh',
    locality: 'Shankar Nagar',
    pincode: '492007',
    addressLine: 'Flat 302, Tower B, Sunrise Residency, Shankar Nagar Main Road, Raipur 492007',
    latitude: 21.251,
    longitude: 81.66,
    areaValue: 1550,
    areaUnit: 'sqft',
    buildingName: 'Sunrise Residency',
    borrowerName: 'Demo Borrower One',
    attributes: exampleAttributes('residential'),
    reservePriceInr: 5_580_000,
    emdAmountInr: 558_000,
    bidIncrementInr: 50_000,
  },
  commercial: {
    slug: 'example-commercial-office-space-salt-lake-sector-v-kolkata',
    referenceNo: 'DEMO-910002',
    title: ASSET_PROFILES.commercial.titleExample,
    description: `A warm-shell office on the fourth floor of an IT park, with two reserved parking spaces and 24-hour access. ${SAMPLE}`,
    saleType: 'liquidation',
    possessionType: 'symbolic',
    citySlug: 'kolkata',
    cityName: 'Kolkata',
    state: 'West Bengal',
    locality: 'Salt Lake Sector V',
    pincode: '700091',
    addressLine: 'Unit 402, Demo Tech Park, Block EP, Sector V, Salt Lake, Kolkata 700091',
    latitude: 22.576,
    longitude: 88.433,
    areaValue: 1850,
    areaUnit: 'sqft',
    buildingName: 'Demo Tech Park',
    borrowerName: 'Demo Borrower Two Pvt. Ltd.',
    attributes: { ...exampleAttributes('commercial'), floor: 4, parking: 2 },
    reservePriceInr: 11_750_000,
    emdAmountInr: 1_175_000,
    bidIncrementInr: 100_000,
  },
  industrial: {
    slug: 'example-industrial-shed-midc-ambad-nashik',
    referenceNo: 'DEMO-910003',
    title: ASSET_PROFILES.industrial.titleExample,
    description: `A pre-engineered industrial shed on a corner plot with a 150 kVA connection, an overhead crane rail and a loading bay. ${SAMPLE}`,
    saleType: 'drt',
    possessionType: 'physical',
    citySlug: 'nashik',
    cityName: 'Nashik',
    state: 'Maharashtra',
    locality: 'MIDC Ambad',
    pincode: '422010',
    addressLine: 'Plot D-17, MIDC Ambad, Nashik 422010',
    latitude: 19.953,
    longitude: 73.737,
    areaValue: 1.2,
    areaUnit: 'acre',
    buildingName: 'Demo Engineering Works',
    borrowerName: 'Demo Borrower Three Industries',
    attributes: exampleAttributes('industrial'),
    reservePriceInr: 34_500_000,
    emdAmountInr: 3_450_000,
    bidIncrementInr: 250_000,
  },
  land: {
    slug: 'example-land-residential-plot-vaishali-nagar-jaipur',
    referenceNo: 'DEMO-910004',
    title: ASSET_PROFILES.land.titleExample,
    description: `A rectangular residential plot in an approved colony, with a boundary wall and a 40-foot approach road. ${SAMPLE}`,
    saleType: 'sarfaesi',
    possessionType: 'symbolic',
    citySlug: 'jaipur',
    cityName: 'Jaipur',
    state: 'Rajasthan',
    locality: 'Vaishali Nagar',
    pincode: '302021',
    addressLine: 'Plot 88, Demo Vihar, Vaishali Nagar, Jaipur 302021',
    latitude: 26.912,
    longitude: 75.74,
    areaValue: 240,
    areaUnit: 'sqyd',
    buildingName: null,
    borrowerName: 'Demo Borrower Four',
    attributes: exampleAttributes('land'),
    reservePriceInr: 8_900_000,
    emdAmountInr: 890_000,
    bidIncrementInr: 50_000,
  },
  vehicle: {
    slug: 'example-vehicle-maruti-suzuki-swift-vxi-2019-raipur',
    referenceNo: 'DEMO-910005',
    title: ASSET_PROFILES.vehicle.titleExample,
    description: `A repossessed hatchback in running condition, with service records and two keys. Inspection at the bank's yard by appointment. ${SAMPLE}`,
    saleType: 'private_treaty',
    possessionType: 'physical',
    citySlug: 'raipur',
    cityName: 'Raipur',
    state: 'Chhattisgarh',
    locality: 'Tatibandh',
    pincode: '492099',
    addressLine: "Demo Bank repossession yard, Tatibandh, Raipur 492099",
    latitude: 21.248,
    longitude: 81.588,
    areaValue: null,
    areaUnit: null,
    buildingName: null,
    borrowerName: 'Demo Borrower Five',
    attributes: exampleAttributes('vehicle'),
    reservePriceInr: 385_000,
    emdAmountInr: 38_500,
    bidIncrementInr: 5_000,
  },
  machinery: {
    slug: 'example-machinery-cnc-lathe-and-tooling-lot-surat',
    referenceNo: 'DEMO-910006',
    title: ASSET_PROFILES.machinery.titleExample,
    description: `Four CNC lathes with tooling, sold as one lot from a closed unit. Buyers dismantle and remove at their own cost. ${SAMPLE}`,
    saleType: 'liquidation',
    possessionType: 'physical',
    citySlug: 'surat',
    cityName: 'Surat',
    state: 'Gujarat',
    locality: 'Pandesara GIDC',
    pincode: '394221',
    addressLine: 'Shed 41, Pandesara GIDC, Surat 394221',
    latitude: 21.152,
    longitude: 72.836,
    areaValue: null,
    areaUnit: null,
    buildingName: null,
    borrowerName: 'Demo Borrower Six Textiles',
    attributes: exampleAttributes('machinery'),
    reservePriceInr: 3_200_000,
    emdAmountInr: 320_000,
    bidIncrementInr: 25_000,
  },
  gold: {
    slug: 'example-gold-ornaments-46-g-lucknow',
    referenceNo: 'DEMO-910007',
    title: ASSET_PROFILES.gold.titleExample,
    description: `Five 22-karat ornaments pledged against a gold loan that was not repaid. Weighed and tested by the branch's appraiser. ${SAMPLE}`,
    saleType: 'sarfaesi',
    possessionType: 'physical',
    citySlug: 'lucknow',
    cityName: 'Lucknow',
    state: 'Uttar Pradesh',
    locality: 'Hazratganj',
    pincode: '226001',
    addressLine: 'Demo Bank, Hazratganj branch, Lucknow 226001',
    latitude: 26.85,
    longitude: 80.946,
    areaValue: null,
    areaUnit: null,
    buildingName: null,
    borrowerName: 'Demo Borrower Seven',
    attributes: exampleAttributes('gold'),
    reservePriceInr: 437_000,
    emdAmountInr: 43_700,
    bidIncrementInr: 2_000,
  },
};
