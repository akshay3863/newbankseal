import type { Metadata } from 'next';
import { AuctionTabs, type TabPanel } from '@/features/home/components/auction-tabs';
import { CategorySection } from '@/features/home/components/category-section';
import { HeroSearch } from '@/features/home/components/hero-search';
import { InviteSection } from '@/features/home/components/invite-section';
import { ListingRail } from '@/features/home/components/listing-rail';
import { LocalCityProvider, LocalLatestRail } from '@/features/home/components/local-city';
import { LocalityListingRail } from '@/features/home/components/locality-listing-rail';
import { NewsRail } from '@/features/home/components/news-rail';
import { TopCities } from '@/features/home/components/top-cities';
import { ValueProps } from '@/features/home/components/value-props';
import { clientEnv } from '@/lib/env';
import { JsonLd } from '@/lib/seo/structured-data';
import { siteConfig } from '@/lib/site-config';
import { getHomepageData, getSiteFigures } from '@/server/services/home-service';
import { getDefaultLocalListings } from '@/server/services/local-listings-service';

/*
 * Word for word what the previous site on this domain served, which Google ranks first
 * for searches on the name. Changing the wording here risks that position: reword it only
 * with Search Console's query report in hand. `absolute` keeps the layout's
 * "· Bank Seal" template from being appended.
 */
const HOME_TITLE = 'banksealproperty.com — bank auction properties across India';
const HOME_DESCRIPTION =
  "India's dedicated marketplace for bank-seized, NPA, and SARFAESI auction properties. Reserve prices, auction dates, EMD details — verified daily.";

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESCRIPTION,
  keywords: ['bank auction', 'bank auction properties', 'SARFAESI auction', 'NPA property', 'bank-seized property', 'bank seal', 'banksealproperty'],
  alternates: { canonical: '/' },
  openGraph: { title: HOME_TITLE, description: HOME_DESCRIPTION, url: '/' },
  twitter: { title: HOME_TITLE, description: HOME_DESCRIPTION },
};

/**
 * The marketplace homepage.
 *
 * A Server Component: every figure is fetched on the server through the cached
 * `getHomepageData` aggregate, so the browser receives markup rather than a data
 * waterfall, and no query shape or connection detail is exposed to the client.
 *
 * Revalidated every five minutes — auction inventory changes on the order of hours,
 * not seconds, so this trades negligible staleness for a homepage that survives a
 * traffic spike without touching Postgres.
 */
export const revalidate = 300;

export default async function HomePage() {
  // The default city is rendered here and swapped in the browser once its city is known,
  // so the page stays the same for everyone and can keep being served from cache.
  const [data, figures, localListings] = await Promise.all([
    getHomepageData(),
    getSiteFigures(),
    getDefaultLocalListings(),
  ]);

  const tabs: TabPanel[] = [
    {
      key: 'by-city',
      label: 'Bank Auctions by City',
      title: 'Bank Auctions by City',
      items: data.citiesWithListings.map((city) => ({
        label: city.name,
        count: city.listingCount,
        href: `/explore?city=${encodeURIComponent(city.slug)}`,
      })),
    },
    {
      key: 'top-banks',
      label: 'Top Banks',
      title: 'Auctions by Partner Bank',
      items: data.banks.map((bank) => ({
        label: bank.shortName ?? bank.name,
        count: bank.listingCount,
        href: `/banks/${encodeURIComponent(bank.slug)}`,
      })),
    },
    {
      key: 'car-auctions',
      label: 'Bank Car Auction',
      title: 'Vehicle Auctions by City',
      items: data.vehicleCities.map((city) => ({
        label: city.name,
        count: city.listingCount,
        href: `/explore?city=${encodeURIComponent(city.slug)}&category=vehicle-auctions`,
      })),
    },
    {
      key: 'commercial-auctions',
      label: 'Bank Commercial Auction',
      title: 'Commercial Auctions by City',
      items: data.commercialCities.map((city) => ({
        label: city.name,
        count: city.listingCount,
        href: `/explore?city=${encodeURIComponent(city.slug)}&category=commercial-auctions`,
      })),
    },
  ];

  return (
    <>
      <JsonLd
        data={{
          '@type': 'Organization',
          name: siteConfig.name,
          url: clientEnv.NEXT_PUBLIC_APP_URL,
          logo: `${clientEnv.NEXT_PUBLIC_APP_URL}/icon.png`,
        }}
      />
      <LocalCityProvider initial={localListings}>
        <HeroSearch categories={data.categories} />
        <LocalLatestRail />
      </LocalCityProvider>

      <AuctionTabs tabs={tabs} />

      <CategorySection categories={data.categories} banks={data.banks} />

      <ListingRail
        id="new-listed"
        lead="New Listed"
        highlight="Properties"
        viewAllHref="/explore?sort=newest"
        listings={data.recentListings}
        variant="overlay"
        priorityFirstCard
      />

      <LocalityListingRail
        id="top-properties"
        lead="Top"
        highlight="Properties"
        viewAllHref="/explore?sort=featured"
        listings={data.featuredListings}
      />

      <ValueProps />

      <TopCities cities={data.popularCities} />

      <NewsRail articles={data.articles} />

      <InviteSection states={data.states} figures={figures} />

    </>
  );
}
