import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Search, SearchX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { CategoryIcon, type CategoryIconKey } from '@/components/ui/category-icon';
import { Chip } from '@/components/ui/chip';
import { Container } from '@/components/ui/container';
import { Input } from '@/components/ui/input';

export const metadata: Metadata = {
  title: 'Page not found',
};

/**
 * Hard-coded rather than read from the categories table: this page also renders when
 * a lookup has already failed, so it should not depend on another query succeeding.
 * The slugs match the seed and the hero's popular searches. A renamed slug would not
 * break the page, but /explore would show no results for it, so keep this list in step.
 */
const SHORTCUTS: ReadonlyArray<{ label: string; icon: CategoryIconKey; slug: string }> = [
  { label: 'Residential', icon: 'residential', slug: 'residential-auctions' },
  { label: 'Commercial', icon: 'commercial', slug: 'commercial-auctions' },
  { label: 'Vehicles', icon: 'vehicle', slug: 'vehicle-auctions' },
  { label: 'Industrial', icon: 'industrial', slug: 'industrial-auctions' },
  { label: 'Gold', icon: 'gold', slug: 'gold-auctions' },
];

/**
 * The root 404. It renders for unmatched URLs and for every `notFound()`. That
 * includes a listing hidden by `publicScope()`, so the copy must not say whether the
 * id exists.
 *
 * Most visitors arrive from an old auction link, so the page offers a way to keep
 * looking rather than only a way home. The search is the same plain GET form as the
 * homepage hero: it works without JavaScript and needs no CSRF token because it cannot
 * change anything. /explore validates `q` again on the server.
 */
export default function NotFound() {
  return (
    <div className="relative isolate overflow-hidden">
      {/* A brand wash from the top edge, as on the auth screens, so the page reads as
          part of the site rather than a bare error. Gradients cost no request. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(44rem_26rem_at_50%_-4rem,var(--color-brand-100),transparent_70%)]"
      />

      <Container className="flex flex-col items-center py-section-lg text-center">
        <span
          aria-hidden="true"
          className="inline-flex size-16 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lift ring-8 ring-brand-600/10"
        >
          <SearchX className="size-7" strokeWidth={2} />
        </span>

        <p className="mt-6 text-meta font-semibold tracking-wider text-brand-600 uppercase">Error 404</p>
        <h1 className="mt-2 max-w-2xl text-h1 font-extrabold text-ink-900">We couldn’t find that page</h1>
        <p className="mt-4 max-w-lg text-body text-ink-500">
          The auction may have been withdrawn, or the link may be mistyped or out of date. Search for what you
          were after, or start from a category.
        </p>

        <Card className="mt-block w-full max-w-2xl p-card text-left">
          <form action="/explore" method="get" role="search" className="flex flex-col gap-2 sm:flex-row">
            <label htmlFor="not-found-query" className="sr-only">
              Search auctions
            </label>
            <div className="relative min-w-0 flex-1">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-400"
              />
              <Input
                id="not-found-query"
                name="q"
                type="search"
                // Same bound as the hero and the server, so a long URL stops here.
                maxLength={120}
                autoComplete="off"
                placeholder="Search by city, bank or property"
                className="pl-10"
              />
            </div>
            <Button type="submit">Search</Button>
          </form>

          <p id="not-found-categories" className="mt-5 text-meta font-medium text-ink-500">
            Or browse a category
          </p>
          <ul aria-labelledby="not-found-categories" className="mt-3 flex flex-wrap gap-2">
            {SHORTCUTS.map((item) => (
              <li key={item.slug}>
                <Chip href={`/explore?category=${item.slug}`} className="gap-2">
                  <CategoryIcon icon={item.icon} className="size-4 text-brand-600" />
                  {item.label}
                </Chip>
              </li>
            ))}
          </ul>
        </Card>

        <div className="mt-block flex flex-wrap justify-center gap-3">
          <Button asChild variant="outline">
            <Link href="/">
              <ArrowLeft aria-hidden="true" />
              Back to home
            </Link>
          </Button>
          <Button asChild variant="soft">
            <Link href="/explore">
              Browse all auctions
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        </div>
      </Container>
    </div>
  );
}
