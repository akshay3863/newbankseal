import Link from 'next/link';
import { Container } from '@/components/ui/container';
import { siteConfig } from '@/lib/site-config';
import { SocialLinks } from './social-links';
import { StoreBadges } from './store-badges';
import { Wordmark } from './wordmark';

/**
 * Two-band footer from the design: a brand-blue block carrying the lockup, blurb,
 * store badges and link columns, sitting above a near-black legal strip.
 */
export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-brand-600 text-white">
      <Container className="grid gap-block py-section-lg lg:grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,1fr))] lg:gap-8">
        <div className="max-w-sm">
          <Wordmark tone="inverse" />

          <div className="mt-5 space-y-3 text-body leading-relaxed text-white/80">
            <p>Buying property doesn&apos;t have to be complicated or stressful.</p>
            <p>
              {siteConfig.name} brings buyers together, offers clear pricing insights, and helps you make confident,
              informed decisions at your own pace.
            </p>
          </div>

          <StoreBadges className="mt-6" />
        </div>

        {/* The link columns share one grid so they sit side by side on a phone too.
            Stacked one per row, three short lists ran the footer to more than a screen
            and a half of mostly empty blue. */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-block sm:grid-cols-3 lg:col-span-3 lg:gap-8">
          {Object.entries(siteConfig.footerNav).map(([heading, links]) => (
            <nav key={heading} aria-label={heading}>
              <h2 className="text-h5 font-extrabold text-white">{heading}</h2>
              <ul className="mt-3 sm:mt-4">
                {links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="inline-flex min-h-control-sm items-center text-body text-white/80 underline-offset-4 transition-colors hover:text-white hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </Container>

      {/* On every page, not only the listings: a buyer can land anywhere from a search
          result, and the limits of what the site vouches for apply to all of it. */}
      <div className="border-t border-white/15">
        {/* 11px and full width: at desktop widths the whole notice fits in two to three
            lines, so it informs without pushing the footer's own links out of view. */}
        <Container className="py-3">
          <p className="text-2xs leading-snug text-white/60">
            <strong className="font-semibold text-white">Disclaimer:</strong> {siteConfig.name} ({siteConfig.domain})
            is an information platform that brings together auction notices published by banks and financial
            institutions. It does not conduct, facilitate or take part in any auction. All property details, reserve
            prices and auction terms are provided by the respective banks and sellers, who are solely responsible for
            them. {siteConfig.name} does not guarantee the accuracy or completeness of any listing, the outcome of any
            auction, or the title, possession or encumbrance status of any property. Before bidding, check every
            detail against the bank&apos;s official auction notice and carry out your own legal and financial due
            diligence.
          </p>
        </Container>
      </div>

      <div className="bg-ink-950">
        <Container className="flex flex-col items-center justify-between gap-4 py-4 sm:flex-row">
          <p className="text-xs text-white/60">
            © Copyright {siteConfig.name}. All Rights Reserved · {year}
          </p>
          <SocialLinks />
        </Container>
      </div>
    </footer>
  );
}
