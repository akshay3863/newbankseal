import type { MetadataRoute } from "next";
import { ARTICLE_SECTION } from "@/domain/listing";
import { clientEnv } from "@/lib/env";
import { siteConfig } from "@/lib/site-config";
import { getSitemapData } from "@/server/services/catalog-service";

/** Built on request (and cached for an hour), because a build may have no database. */
export const dynamic = "force-dynamic";

const PAGES = [
  "/",
  "/explore",
  "/banks",
  "/cities",
  "/blog",
  "/case-studies",
  "/careers",
  "/about",
  "/contact",
  ...(siteConfig.paidPlans ? ["/pricing"] : []),
  "/help/faq",
  "/privacy",
  "/terms",
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { listings, banks, cities, articles, jobs } = await getSitemapData();
  const url = (path: string) => `${clientEnv.NEXT_PUBLIC_APP_URL}${path}`;

  return [
    ...PAGES.map((path) => ({ url: url(path) })),
    ...banks.map((slug) => ({ url: url(`/banks/${slug}`) })),
    ...cities.map((slug) => ({ url: url(`/cities/${slug}`) })),
    ...jobs.map((slug) => ({ url: url(`/careers/${slug}`) })),
    ...articles.map(({ kind, slug, publishedAt }) => ({
      url: url(`${ARTICLE_SECTION[kind].path}/${slug}`),
      lastModified: publishedAt ?? undefined,
    })),
    ...listings.map(({ slug, lastModified }) => ({
      url: url(`/listings/${slug}`),
      lastModified,
    })),
  ];
}
