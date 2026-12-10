/**
 * Dummy data: reference tables plus about 200 demonstration listings, spread over every
 * city, bank and category so each page and filter has something to show.
 *
 * Loaded by `npm run dev:demo` into an in-memory database, and by `npm run db:seed` into
 * a real one. Every listing is marked as demonstration data (ADR §6). Nothing here is
 * random, so a re-run describes the same listings.
 *
 * Money is in whole rupees here and converted to paise on insert.
 */

import type { ArticleKind } from '@/domain/listing';

export interface SeedCity {
  slug: string;
  name: string;
  state: string;
  isPopular: boolean;
}

export interface SeedBank {
  slug: string;
  name: string;
  shortName: string;
  displayOrder: number;
  /**
   * Path under `public/`. Null where we don't hold the bank's mark — the UI falls back
   * to a monogram, so a missing logo degrades rather than breaking the row.
   */
  logoUrl: string | null;
}

export interface SeedCategory {
  slug: string;
  name: string;
  assetType: 'residential' | 'commercial' | 'industrial' | 'vehicle' | 'machinery' | 'gold' | 'land';
  iconKey: string;
  displayOrder: number;
}

export interface SeedListing {
  referenceNo: string;
  slug: string;
  title: string;
  assetType: SeedCategory['assetType'];
  saleType: 'sarfaesi' | 'liquidation' | 'drt' | 'private_treaty';
  citySlug: string;
  bankSlug: string;
  categorySlug: string;
  locality: string;
  /** Null for what isn't measured that way: vehicles, gold, machinery. */
  areaSqft: number | null;
  reservePriceInr: number;
  emdAmountInr: number;
  auctionStartsAt: string;
  publishedAt: string;
  isFeatured: boolean;
  imageUrl: string;
  possessionType: 'physical' | 'symbolic';
  isReauction: boolean;
  /** Prior reserve in rupees; only set where the bank actually revised downward. */
  previousReservePriceInr: number | null;
}

export interface SeedArticle {
  kind: ArticleKind;
  slug: string;
  title: string;
  excerpt: string;
  /** Plain text; a blank line starts a new paragraph. */
  body: string;
  coverImageUrl: string;
  readMinutes: number;
  publishedAt: string;
}

export const SEED_CITIES: SeedCity[] = [
  { slug: 'mumbai', name: 'Mumbai', state: 'Maharashtra', isPopular: true },
  { slug: 'kolkata', name: 'Kolkata', state: 'West Bengal', isPopular: true },
  { slug: 'ahmedabad', name: 'Ahmedabad', state: 'Gujarat', isPopular: true },
  { slug: 'north-24-parganas', name: 'North 24 Parganas', state: 'West Bengal', isPopular: false },
  { slug: 'nashik', name: 'Nashik', state: 'Maharashtra', isPopular: false },
  { slug: 'hyderabad', name: 'Hyderabad', state: 'Telangana', isPopular: true },
  { slug: 'bhopal', name: 'Bhopal', state: 'Madhya Pradesh', isPopular: false },
  { slug: 'krishna-district', name: 'Krishna District', state: 'Andhra Pradesh', isPopular: false },
  { slug: 'raipur', name: 'Raipur', state: 'Chhattisgarh', isPopular: false },
  { slug: 'belagavi', name: 'Belagavi', state: 'Karnataka', isPopular: false },
  { slug: 'palakkad', name: 'Palakkad', state: 'Kerala', isPopular: false },
  { slug: 'kanpur', name: 'Kanpur', state: 'Uttar Pradesh', isPopular: false },
  { slug: 'alwar', name: 'Alwar', state: 'Rajasthan', isPopular: false },
  { slug: 'jodhpur', name: 'Jodhpur', state: 'Rajasthan', isPopular: false },
  { slug: 'amravati', name: 'Amravati', state: 'Maharashtra', isPopular: false },
  { slug: 'junagadh', name: 'Junagadh', state: 'Gujarat', isPopular: false },
  { slug: 'bulandshahr', name: 'Bulandshahr', state: 'Uttar Pradesh', isPopular: false },
  { slug: 'kollam', name: 'Kollam', state: 'Kerala', isPopular: false },
  { slug: 'jalgaon', name: 'Jalgaon', state: 'Maharashtra', isPopular: false },
  { slug: 'surat', name: 'Surat', state: 'Gujarat', isPopular: true },
  { slug: 'delhi', name: 'Delhi', state: 'Delhi', isPopular: true },
  { slug: 'bengaluru', name: 'Bengaluru', state: 'Karnataka', isPopular: true },
  { slug: 'chennai', name: 'Chennai', state: 'Tamil Nadu', isPopular: true },
  { slug: 'jaipur', name: 'Jaipur', state: 'Rajasthan', isPopular: true },
  { slug: 'lucknow', name: 'Lucknow', state: 'Uttar Pradesh', isPopular: true },
  { slug: 'pune', name: 'Pune', state: 'Maharashtra', isPopular: true },
  { slug: 'amritsar', name: 'Amritsar', state: 'Punjab', isPopular: true },
  { slug: 'agra', name: 'Agra', state: 'Uttar Pradesh', isPopular: true },
];

export const SEED_BANKS: SeedBank[] = [
  { slug: 'state-bank-of-india', name: 'State Bank of India', shortName: 'SBI', displayOrder: 1, logoUrl: '/images/banks/state-bank-of-india.webp' },
  { slug: 'bank-of-baroda', name: 'Bank of Baroda', shortName: 'BoB', displayOrder: 2, logoUrl: '/images/banks/bank-of-baroda.webp' },
  { slug: 'punjab-national-bank', name: 'Punjab National Bank', shortName: 'PNB', displayOrder: 3, logoUrl: '/images/banks/punjab-national-bank.webp' },
  { slug: 'bank-of-india', name: 'Bank of India', shortName: 'BOI', displayOrder: 4, logoUrl: '/images/banks/bank-of-india.webp' },
  { slug: 'canara-bank', name: 'Canara Bank', shortName: 'Canara', displayOrder: 5, logoUrl: '/images/banks/canara-bank.webp' },
  { slug: 'union-bank-of-india', name: 'Union Bank of India', shortName: 'UBI', displayOrder: 6, logoUrl: '/images/banks/union-bank-of-india.webp' },
  { slug: 'central-bank-of-india', name: 'Central Bank of India', shortName: 'CBI', displayOrder: 7, logoUrl: '/images/banks/central-bank-of-india.webp' },
  { slug: 'uco-bank', name: 'UCO Bank', shortName: 'UCO', displayOrder: 8, logoUrl: '/images/banks/uco-bank.webp' },
  { slug: 'indian-overseas-bank', name: 'Indian Overseas Bank', shortName: 'IOB', displayOrder: 9, logoUrl: '/images/banks/indian-overseas-bank.webp' },
  { slug: 'bank-of-maharashtra', name: 'Bank of Maharashtra', shortName: 'BoM', displayOrder: 10, logoUrl: '/images/banks/bank-of-maharashtra.webp' },
  { slug: 'indian-bank', name: 'Indian Bank', shortName: 'IB', displayOrder: 11, logoUrl: '/images/banks/indian-bank.webp' },
  { slug: 'punjab-and-sind-bank', name: 'Punjab & Sind Bank', shortName: 'PSB', displayOrder: 12, logoUrl: '/images/banks/punjab-and-sind-bank.webp' },
];

export const SEED_CATEGORIES: SeedCategory[] = [
  { slug: 'vehicle-auctions', name: 'Vehicle Auctions', assetType: 'vehicle', iconKey: 'vehicle', displayOrder: 1 },
  { slug: 'residential-auctions', name: 'Residential Auctions', assetType: 'residential', iconKey: 'residential', displayOrder: 2 },
  { slug: 'industrial-auctions', name: 'Industrials Auctions', assetType: 'industrial', iconKey: 'industrial', displayOrder: 3 },
  { slug: 'commercial-auctions', name: 'Commercial Auctions', assetType: 'commercial', iconKey: 'commercial', displayOrder: 4 },
  { slug: 'scrap-plant-machinery', name: 'Scrap, Plant & Machinery', assetType: 'machinery', iconKey: 'machinery', displayOrder: 5 },
  { slug: 'gold-auctions', name: 'Gold Auctions', assetType: 'gold', iconKey: 'gold', displayOrder: 6 },
];

export const PROPERTY_IMAGES = [
  'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1512453979798-5ea266f8880c?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1560518883-ce09059eeffa?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1449844908441-8829872d2607?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1580587771525-78b9dba3b914?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=70',
] as const;

const PUNE_LOCALITIES = [
  'Pimpri Chinchwad',
  'Hadapsar',
  'Baner',
  'Kharadi',
  'Maval',
  'Bhosari',
  'Hinjewadi',
  'Wakad',
  'Mulshi',
  'Khed',
] as const;

/**
 * Pune inventory. The browse page is specified against Pune, so it needs enough rows
 * to exercise pagination, both possession types, a re-auction and a price drop.
 */
const PUNE_BLUEPRINTS = PUNE_LOCALITIES.flatMap((locality, index) =>
  [0, 1].map((offset) => {
    const n = index * 2 + offset;
    return {
      title: `Flat in ${locality}, Pune`,
      locality,
      citySlug: 'pune',
      bankSlug: n % 3 === 0 ? 'canara-bank' : n % 3 === 1 ? 'bank-of-maharashtra' : 'state-bank-of-india',
      categorySlug: 'residential-auctions',
      assetType: 'residential' as const,
      saleType: 'sarfaesi' as const,
      areaSqft: 900 + n * 37,
      reservePriceInr: 2722762 + n * 51_000,
      emdAmountInr: 450000,
      possessionType: (n % 4 === 3 ? 'symbolic' : 'physical') as 'physical' | 'symbolic',
      isReauction: n % 7 === 1,
      previousReservePriceInr: n % 5 === 2 ? Math.round((2722762 + n * 51_000) * 1.11) : null,
    };
  }),
);

interface Blueprint
  extends Pick<
    SeedListing,
    'title' | 'locality' | 'citySlug' | 'bankSlug' | 'categorySlug' | 'assetType' | 'saleType' | 'areaSqft' | 'reservePriceInr' | 'emdAmountInr'
  > {
  possessionType?: 'physical' | 'symbolic';
  isReauction?: boolean;
  previousReservePriceInr?: number | null;
  imageUrl?: string;
  startsInDays?: number;
}

const LISTING_BLUEPRINTS: readonly Blueprint[] = [
  { title: 'Flat in Nellikuppam, Kanchipuram', locality: 'Kanchipuram', citySlug: 'chennai', bankSlug: 'state-bank-of-india', categorySlug: 'residential-auctions', assetType: 'residential', saleType: 'liquidation', areaSqft: 1062, reservePriceInr: 1967000, emdAmountInr: 196700 },
  { title: '3 BHK Apartment in Powai', locality: 'Hiranandani Gardens', citySlug: 'mumbai', bankSlug: 'bank-of-baroda', categorySlug: 'residential-auctions', assetType: 'residential', saleType: 'sarfaesi', areaSqft: 1420, reservePriceInr: 14250000, emdAmountInr: 1425000 },
  { title: 'Commercial Showroom on SG Highway', locality: 'Bodakdev', citySlug: 'ahmedabad', bankSlug: 'punjab-national-bank', categorySlug: 'commercial-auctions', assetType: 'commercial', saleType: 'sarfaesi', areaSqft: 2400, reservePriceInr: 21600000, emdAmountInr: 2160000 },
  { title: 'Industrial Shed in MIDC Ambad', locality: 'MIDC Ambad', citySlug: 'nashik', bankSlug: 'canara-bank', categorySlug: 'industrial-auctions', assetType: 'industrial', saleType: 'drt', areaSqft: 8600, reservePriceInr: 34500000, emdAmountInr: 3450000 },
  { title: 'Residential Plot in Vaishali Nagar', locality: 'Vaishali Nagar', citySlug: 'jaipur', bankSlug: 'union-bank-of-india', categorySlug: 'residential-auctions', assetType: 'land', saleType: 'sarfaesi', areaSqft: 2160, reservePriceInr: 8900000, emdAmountInr: 890000 },
  { title: 'Office Space in Salt Lake Sector V', locality: 'Sector V', citySlug: 'kolkata', bankSlug: 'uco-bank', categorySlug: 'commercial-auctions', assetType: 'commercial', saleType: 'liquidation', areaSqft: 1850, reservePriceInr: 11750000, emdAmountInr: 1175000 },
  { title: 'Warehouse near Outer Ring Road', locality: 'Medchal', citySlug: 'hyderabad', bankSlug: 'indian-bank', categorySlug: 'industrial-auctions', assetType: 'industrial', saleType: 'sarfaesi', areaSqft: 12000, reservePriceInr: 46000000, emdAmountInr: 4600000 },
  { title: 'Villa in Whitefield', locality: 'Whitefield', citySlug: 'bengaluru', bankSlug: 'bank-of-india', categorySlug: 'residential-auctions', assetType: 'residential', saleType: 'sarfaesi', areaSqft: 3200, reservePriceInr: 28900000, emdAmountInr: 2890000 },
  { title: 'Retail Unit in Connaught Place', locality: 'Block A', citySlug: 'delhi', bankSlug: 'central-bank-of-india', categorySlug: 'commercial-auctions', assetType: 'commercial', saleType: 'sarfaesi', areaSqft: 940, reservePriceInr: 39500000, emdAmountInr: 3950000 },
  { title: '2 BHK Flat in Kalyani Nagar', locality: 'Kalyani Nagar', citySlug: 'pune', bankSlug: 'bank-of-maharashtra', categorySlug: 'residential-auctions', assetType: 'residential', saleType: 'liquidation', areaSqft: 1080, reservePriceInr: 9450000, emdAmountInr: 945000 },
  { title: 'Textile Unit with Machinery', locality: 'Pandesara', citySlug: 'surat', bankSlug: 'indian-overseas-bank', categorySlug: 'scrap-plant-machinery', assetType: 'machinery', saleType: 'drt', areaSqft: 6400, reservePriceInr: 18700000, emdAmountInr: 1870000 },
  { title: 'Commercial Land Parcel on NH-48', locality: 'Vapi Industrial Estate', citySlug: 'surat', bankSlug: 'punjab-and-sind-bank', categorySlug: 'commercial-auctions', assetType: 'land', saleType: 'sarfaesi', areaSqft: 21500, reservePriceInr: 62000000, emdAmountInr: 6200000 },
];

const photo = (id: string) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1200&q=70`;

const CARS = [photo('1541899481282-d53bffe3c35d'), photo('1533473359331-0135ef1b58bf'), photo('1550355291-bbee04a92027'), photo('1565043666747-69f6646db940')];
const TRUCKS = [photo('1601584115197-04ecc0da31d7'), photo('1519003722824-194d4455a60c')];
const GOLD = [photo('1610375461246-83df859d849d'), photo('1611591437281-460bfbe1220a')];
const FACTORY = [photo('1567789884554-0b844b597180'), photo('1504328345606-18bbc8c9d7d1')];
const WAREHOUSE = [photo('1553413077-190dd305871c'), photo('1586528116311-ad8dd3c8310d')];
const OFFICE = [photo('1497366216548-37526070297c'), photo('1497366811353-6870744d04b2')];
const SHOP = [photo('1441986300917-64674bd600d8')];
const LAND = [photo('1500382017468-9049fed747ef')];

/**
 * Stock photographs by asset type, for the demo's "Add sample photographs" action, so a
 * gallery can be tested where Cloudinary uploads are switched off (`npm run dev:demo`).
 */
export const SAMPLE_PHOTOS_BY_ASSET_TYPE: Readonly<Record<SeedCategory['assetType'], readonly string[]>> = {
  residential: PROPERTY_IMAGES.slice(0, 4),
  commercial: [...OFFICE, ...SHOP],
  industrial: [...FACTORY, ...WAREHOUSE],
  land: [...LAND, PROPERTY_IMAGES[4]],
  vehicle: CARS,
  machinery: FACTORY,
  gold: GOLD,
};

const VEHICLES: ReadonlyArray<{ title: string; price: number; images: readonly string[] }> = [
  { title: 'Maruti Suzuki Swift, 2019', price: 385_000, images: CARS },
  { title: 'Tata 407 Goods Carrier, 2017', price: 540_000, images: TRUCKS },
  { title: 'Hyundai Creta, 2020', price: 890_000, images: CARS },
  { title: 'Mahindra Bolero, 2018', price: 465_000, images: CARS },
  { title: 'Ashok Leyland Truck, 2016', price: 1_150_000, images: TRUCKS },
];

const LOCALITIES: Record<string, readonly [string, string, string]> = {
  mumbai: ['Andheri East', 'Borivali', 'Thane West'],
  kolkata: ['New Town', 'Howrah', 'Salt Lake'],
  ahmedabad: ['Satellite', 'Bopal', 'Naroda'],
  'north-24-parganas': ['Barasat', 'Madhyamgram', 'Habra'],
  nashik: ['Gangapur Road', 'Panchavati', 'Satpur'],
  hyderabad: ['Kukatpally', 'Gachibowli', 'Uppal'],
  bhopal: ['Kolar Road', 'MP Nagar', 'Govindpura'],
  'krishna-district': ['Machilipatnam', 'Gudivada', 'Nuzvid'],
  raipur: ['Shankar Nagar', 'Tatibandh', 'Urla'],
  belagavi: ['Tilakwadi', 'Shahapur', 'Udyambag'],
  palakkad: ['Chandranagar', 'Olavakkode', 'Kanjikode'],
  kanpur: ['Kidwai Nagar', 'Govind Nagar', 'Panki'],
  alwar: ['Aravali Vihar', 'Bhiwadi', 'Matsya Industrial Area'],
  jodhpur: ['Shastri Nagar', 'Paota', 'Basni'],
  amravati: ['Camp', 'Rajapeth', 'Badnera'],
  junagadh: ['Zanzarda Road', 'Moti Baug', 'Dolatpara'],
  bulandshahr: ['Yamunapuram', 'Khurja', 'Sikandrabad'],
  kollam: ['Kadappakada', 'Chinnakada', 'Kottiyam'],
  jalgaon: ['Mehrun', 'Ring Road', 'MIDC'],
  surat: ['Adajan', 'Varachha', 'Sachin'],
  delhi: ['Dwarka', 'Rohini', 'Okhla'],
  bengaluru: ['Yelahanka', 'Electronic City', 'Peenya'],
  chennai: ['Velachery', 'Porur', 'Ambattur'],
  jaipur: ['Mansarovar', 'Malviya Nagar', 'Sitapura'],
  lucknow: ['Gomti Nagar', 'Aliganj', 'Chinhat'],
  pune: ['Viman Nagar', 'Kothrud', 'Chakan'],
  amritsar: ['Ranjit Avenue', 'Majitha Road', 'Focal Point'],
  agra: ['Kamla Nagar', 'Tajganj', 'Sikandra'],
};

const pick = <T,>(items: readonly T[], n: number): T => items[n % items.length] as T;

type Lot = Pick<Blueprint, 'title' | 'locality' | 'categorySlug' | 'assetType' | 'areaSqft' | 'reservePriceInr'> & { images: readonly string[] };

/** Six lots per city, one in each category. Neighbouring cities get different kinds. */
const CITY_BLUEPRINTS: Blueprint[] = SEED_CITIES.flatMap((city, c) => {
  const [homes, shops, works] = LOCALITIES[city.slug] ?? [city.name, city.name, city.name];
  const odd = c % 2 === 1;
  const vehicle = pick(VEHICLES, c);

  const lots: Lot[] = [
    { title: `${2 + (c % 3)} BHK Flat in ${homes}`, locality: homes, categorySlug: 'residential-auctions', assetType: 'residential', areaSqft: 780 + c * 41, reservePriceInr: 2_400_000 + c * 310_000, images: PROPERTY_IMAGES },
    odd
      ? { title: `Residential Plot in ${shops}`, locality: shops, categorySlug: 'residential-auctions', assetType: 'land', areaSqft: 1_200 + c * 60, reservePriceInr: 1_800_000 + c * 140_000, images: LAND }
      : { title: `Independent House in ${shops}`, locality: shops, categorySlug: 'residential-auctions', assetType: 'residential', areaSqft: 1_450 + c * 35, reservePriceInr: 5_200_000 + c * 260_000, images: PROPERTY_IMAGES },
    odd
      ? { title: `Shop in ${shops}`, locality: shops, categorySlug: 'commercial-auctions', assetType: 'commercial', areaSqft: 240 + c * 12, reservePriceInr: 1_650_000 + c * 95_000, images: SHOP }
      : { title: `Office Space in ${shops}`, locality: shops, categorySlug: 'commercial-auctions', assetType: 'commercial', areaSqft: 900 + c * 30, reservePriceInr: 6_100_000 + c * 180_000, images: OFFICE },
    odd
      ? { title: `Industrial Shed in ${works}`, locality: works, categorySlug: 'industrial-auctions', assetType: 'industrial', areaSqft: 6_500 + c * 210, reservePriceInr: 14_500_000 + c * 420_000, images: FACTORY }
      : { title: `Warehouse in ${works}`, locality: works, categorySlug: 'industrial-auctions', assetType: 'industrial', areaSqft: 9_800 + c * 260, reservePriceInr: 21_000_000 + c * 510_000, images: WAREHOUSE },
    { title: vehicle.title, locality: works, categorySlug: 'vehicle-auctions', assetType: 'vehicle', areaSqft: null, reservePriceInr: vehicle.price + c * 4_000, images: vehicle.images },
    odd
      ? { title: 'Plant and Machinery Lot', locality: works, categorySlug: 'scrap-plant-machinery', assetType: 'machinery', areaSqft: null, reservePriceInr: 3_200_000 + c * 120_000, images: FACTORY }
      : { title: `Gold Ornaments, ${40 + c * 3} g`, locality: homes, categorySlug: 'gold-auctions', assetType: 'gold', areaSqft: null, reservePriceInr: (40 + c * 3) * 9_500, images: GOLD },
  ];

  return lots.map(({ images, title, ...lot }, l): Blueprint => {
    const n = c * lots.length + l;
    return {
      ...lot,
      title: `${title}, ${city.name}`,
      citySlug: city.slug,
      bankSlug: pick(SEED_BANKS, c * 5 + l * 7).slug,
      saleType: lot.assetType === 'vehicle' ? 'private_treaty' : pick(['sarfaesi', 'sarfaesi', 'drt', 'liquidation'] as const, n),
      emdAmountInr: Math.round(lot.reservePriceInr / 10),
      possessionType: lot.areaSqft !== null && n % 5 === 4 ? 'symbolic' : 'physical',
      isReauction: n % 9 === 4,
      previousReservePriceInr: n % 6 === 1 ? Math.round(lot.reservePriceInr * 1.12) : null,
      imageUrl: pick(images, c),
      startsInDays: 2 + ((n * 17) % 75),
    };
  });
});

const DAY_MS = 86_400_000;

/** Dates are relative to today, so demonstration data never looks stale. */
export function buildSeedListings(now = new Date()): SeedListing[] {
  const original = LISTING_BLUEPRINTS.length + PUNE_BLUEPRINTS.length;

  return [...LISTING_BLUEPRINTS, ...PUNE_BLUEPRINTS, ...CITY_BLUEPRINTS].map((blueprint: Blueprint, index) => {
    const { startsInDays = 14 + index * 5, ...listing } = blueprint;
    const auctionStartsAt = new Date(now.getTime() + startsInDays * DAY_MS);
    // 11:00 in India, when most bank auctions open.
    auctionStartsAt.setUTCHours(5, 30, 0, 0);

    return {
      ...listing,
      // `DEMO-` marks every seeded lot as demonstration data (ADR §6).
      referenceNo: `DEMO-${String(index + 1).padStart(6, '0')}`,
      slug: `${slugify(listing.title)}-${String(index + 1).padStart(3, '0')}`,
      auctionStartsAt: auctionStartsAt.toISOString(),
      // Spread over a month. Each city holds six lots in a fixed order, so these steps avoid
      // multiples of two and three: "newest" and "featured" then mix every category.
      publishedAt: new Date(now.getTime() - ((index * 7) % 31) * DAY_MS - index * 60_000).toISOString(),
      isFeatured: index < original ? index % 2 === 0 : index % 7 === 0,
      imageUrl: listing.imageUrl ?? pick(PROPERTY_IMAGES, index),
      possessionType: listing.possessionType ?? 'physical',
      isReauction: listing.isReauction ?? false,
      previousReservePriceInr: listing.previousReservePriceInr ?? null,
    };
  });
}

export function buildSeedArticles(now = new Date()): SeedArticle[] {
  const blueprints: Array<Omit<SeedArticle, 'kind' | 'readMinutes' | 'publishedAt'> & { kind?: ArticleKind }> = [
    {
      slug: 'ultimate-checklist-for-selling-your-home-faster',
      title: 'The Ultimate Checklist for Selling Your Home Faster',
      excerpt:
        'From paperwork to presentation — the steps that consistently shorten time-to-sale in a bank auction context.',
      body: `Gather the paperwork first: the title deed, the latest tax receipts, the society's no-objection certificate and any loan closure letter. Missing papers delay more sales than price does.

Fix what a visitor notices in the first minute. A clean entrance, working lights and a fresh coat of paint cost little beside the offers they change.

Price from recent sales nearby rather than from hope, and decide in advance the lowest figure you will accept.`,
      coverImageUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1200&q=70',
    },
    {
      slug: 'short-term-rentals-vs-long-term-leases',
      title: "Short-Term Rentals vs. Long-Term Leases: Which One's Right for You?",
      excerpt:
        'Yield, vacancy risk and management overhead compared, so you can pick a strategy before you bid, not after.',
      body: `A long lease is steady: one tenant, one agreement and few empty months. Short stays can earn more per night, but cleaning, furnishing and empty weeks come out of that.

Check the rules before you choose. Many housing societies limit short stays, and some cities ask for registration.

Work out both on a full year, with a month or two empty, and compare what is left after costs.`,
      coverImageUrl: 'https://images.unsplash.com/photo-1600880292203-757bb62b4baf?auto=format&fit=crop&w=1200&q=70',
    },
    {
      slug: 'luxury-living-trends-what-buyers-really-want',
      title: 'Luxury Living Trends: What Buyers Really Want',
      excerpt:
        'The amenities and layouts driving premium resale values, and what that means for reserve-price negotiation.',
      body: `Buyers at the top of the market ask about light, storage and quiet before they ask about marble. A good layout outlasts any finish.

Running costs matter too. Maintenance charges, parking and power back-up are part of the price, whether or not they are in the brochure.

At a bank auction, look past the photographs. Check possession, dues and the title before you compare amenities.`,
      coverImageUrl: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=70',
    },
    // Invented, and saying so: a made-up buyer must never read as a real customer.
    {
      kind: 'case_study',
      slug: 'example-first-home-at-a-bank-auction',
      title: 'Example: buying a first home at a bank auction',
      excerpt: 'An invented example of a couple buying a flat at auction, from the first search to the sale certificate.',
      body: `This is an invented example, not a real customer. It shows the steps in order.

A couple looking for a two-bedroom flat in Pune find one with a reserve price of ₹42 lakh. They visit on the inspection day and pay a lawyer to check the title and the unpaid society dues.

They arrange a loan before bidding, because the balance is due within days of the sale being confirmed. Then they pay the deposit of ₹4.2 lakh and bid up to the limit they set beforehand.

They win at ₹45 lakh, pay a quarter of it by the next working day and the rest within 15 days. The bank issues a sale certificate, and they register it.`,
      coverImageUrl: 'https://images.unsplash.com/photo-1560448204-e02f11c3d0e2?auto=format&fit=crop&w=1200&q=70',
    },
    {
      kind: 'case_study',
      slug: 'example-walking-away-from-a-shop',
      title: 'Example: walking away from a cheap shop',
      excerpt: 'An invented example of a buyer whose checks showed that a low reserve price was not a bargain.',
      body: `This is an invented example, not a real customer. It shows why the checks come before the deposit.

A shop in Nagpur is listed well below similar ones nearby. The notice says the bank has symbolic possession, so a tenant may still be inside.

The buyer visits and finds the shop open for business. A lawyer explains that removing the tenant could take a separate case, and the city records show four years of unpaid property tax.

With both costs added, the shop is dearer than the others. The buyer does not pay the deposit and keeps looking.`,
      coverImageUrl: 'https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=1200&q=70',
    },
  ];

  return blueprints.map((blueprint, index) => {
    const publishedAt = new Date(now);
    publishedAt.setDate(publishedAt.getDate() - (index + 1) * 6);
    return { kind: 'article', ...blueprint, readMinutes: 6, publishedAt: publishedAt.toISOString() };
  });
}

/**
 * Where a demo listing's "bank notice" points. `example.com` is reserved by RFC 2606, so
 * the link is unmistakably not a real bank's notice and can never resolve to one.
 */
export function demoNoticeUrl(referenceNo: string): string {
  return `https://example.com/demo-notice/${referenceNo.toLowerCase()}`;
}

/** Shown on every seeded listing so a demo lot is never mistaken for a live auction. */
export const DEMO_DESCRIPTION =
  'Demonstration listing. This lot, its reserve price, EMD and auction date are sample data for development and do not describe a real auction.';

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-');
}

/** Dummy jobs. Marked as such, so search engines never list them. */
export const SEED_JOBS = [
  {
    slug: 'auction-research-associate',
    title: 'Auction Research Associate',
    summary: 'Check bank auction notices and keep our listings accurate. A good first job for a careful reader.',
    city: 'Pune',
    state: 'Maharashtra',
    employmentType: 'full_time',
    workplace: 'onsite',
    salaryMinInr: 360_000,
    salaryMaxInr: 480_000,
    body: `You will read auction notices from banks across India and turn them into clear listings.

You will check dates, reserve prices and EMD terms, and correct a listing the same day a bank changes its notice.

We are looking for someone who reads carefully, writes plain English, and can also read Hindi or Marathi.`,
  },
  {
    slug: 'customer-support-executive',
    title: 'Customer Support Executive',
    summary: 'Help buyers understand EMD, possession and auction dates, by phone and email.',
    city: 'Mumbai',
    state: 'Maharashtra',
    employmentType: 'full_time',
    workplace: 'hybrid',
    salaryMinInr: 300_000,
    salaryMaxInr: 420_000,
    body: `You will answer questions from people buying at a bank auction, often for the first time.

Most questions are about deposits, documents and dates. You will learn all of it in your first month.

You need a patient phone manner, good written English and Hindi, and at least a year in a customer-facing job.`,
  },
  {
    slug: 'frontend-engineer',
    title: 'Frontend Engineer',
    summary: 'Build the pages people use to find and follow auctions, with React and TypeScript.',
    city: 'Bengaluru',
    state: 'Karnataka',
    employmentType: 'contract',
    workplace: 'remote',
    salaryMinInr: 1_400_000,
    salaryMaxInr: 2_000_000,
    body: `You will work on search, listings and accounts, from the first sketch to the live page.

We care about pages that load fast on a cheap phone and work with a keyboard and a screen reader.

You should have built and looked after a public website in React and TypeScript.`,
  },
] as const;
