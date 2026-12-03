import type { Metadata } from 'next';
import Link from 'next/link';
import { Breadcrumb } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/ui/container';
import { RICH_TEXT_CLASS } from '@/components/ui/rich-text-view';
import { breadcrumbList, JsonLd } from '@/lib/seo/structured-data';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'About us',
  description: `${siteConfig.name} puts bank auctions from across India in one place: properties, vehicles and other assets, with reserve prices and dates.`,
  alternates: { canonical: '/about' },
};

const TRAIL = [{ label: 'Home', href: '/' }, { label: 'About us' }];

/** What the site does, as `/help/faq` describes it. Nothing here about the company itself: the owner hasn't supplied it. */
export default function AboutPage() {
  return (
    <Container className="py-block">
      <JsonLd data={breadcrumbList(TRAIL, '/about')} />
      <Breadcrumb items={TRAIL} />
      <div className="mx-auto mt-block max-w-2xl">
        <h1 className="mb-block font-display text-h2 font-extrabold text-ink-900">Bank auctions, in one place</h1>
        <div className={RICH_TEXT_CLASS}>
          <p>
            When a loan goes unpaid, the bank can sell what was pledged for it: a flat, a shop, a car, a machine. Each bank
            announces these sales on its own website and in newspapers, so finding one that suits you means checking them all.
          </p>
          <p>
            {siteConfig.name} gathers those notices so you can search them together, by city, bank, price and type of asset.
          </p>
          <h2>What you can do here</h2>
          <ul>
            <li>See the reserve price, the deposit and the auction date for each asset.</li>
            <li>Save the ones you like and get an email before they are auctioned.</li>
            <li>Save a search and hear about new auctions that match it.</li>
          </ul>
          <h2>What we don’t do</h2>
          <p>
            We are not a bank, and we don’t run the auctions. You bid and pay on the portal named in the bank’s notice. We never
            take bids or deposits. If anything here differs from that notice, the notice is right.
          </p>
          <p>
            New to this? <Link href="/help/faq">Read how bank auctions work</Link>, or <Link href="/contact">ask us a question</Link>.
          </p>
        </div>
        <Button asChild size="lg" className="mt-block">
          <Link href="/explore">See auctions</Link>
        </Button>
      </div>
    </Container>
  );
}
