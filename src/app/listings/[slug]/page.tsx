import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Card } from "@/components/ui/card";
import { Container } from "@/components/ui/container";
import { TrackView } from "@/components/layout/analytics";
import { SaveButton, ShareButton } from "@/components/listing/saved-listings";
import { ActionIcon } from "@/components/ui/action-icon";
import { BankLogo } from "@/components/ui/bank-logo";
import { ShareIcon, type ShareIconKey } from "@/components/ui/share-icon";
import { DEMO_REFERENCE_PREFIX, type ListingDetail } from "@/domain/listing";
import { AdSlot } from "@/features/explore/components/ad-slot";
import { AskPanel } from "@/features/listing/components/ask-panel";
import { EmiCalculator } from "@/features/listing/components/emi-calculator";
import { FaqCard } from "@/features/listing/components/faq-card";
import { ListingGallery } from "@/features/listing/components/listing-gallery";
import {
  LockedCard,
  SignInToView,
} from "@/features/listing/components/locked-card";
import { NearbyPlaces } from "@/features/listing/components/nearby-places";
import { NoticeCard } from "@/features/listing/components/notice-card";
import { OverviewCard } from "@/features/listing/components/overview-card";
import { PremiumCard } from "@/features/listing/components/premium-card";
import { ScoreCard } from "@/features/listing/components/score-card";
import { SignUpCard } from "@/features/listing/components/sign-up-card";
import { SimilarListings } from "@/features/listing/components/similar-listings";
import { cn } from "@/lib/cn";
import { clientEnv } from "@/lib/env";
import { formatDate, formatInr } from "@/lib/format";
import { breadcrumbList, JsonLd } from "@/lib/seo/structured-data";
import { siteConfig } from "@/lib/site-config";
import { getCurrentSession } from "@/server/auth/current-user";
import {
  getListingDetail,
  getPublicListing,
  getRedirectedSlug,
} from "@/server/services/listing-detail-service";
import { SUGGESTED_QUESTIONS } from "@/server/services/listing-qa";

/**
 * Listing detail.
 *
 * Dynamic because the payload depends on the viewer: an entitled viewer's response
 * carries the borrower, address and bank contact, and an ordinary visitor's does not.
 * Caching this route would risk serving one viewer's entitled payload to another.
 */
export const dynamic = "force-dynamic";

/** Slugs are user-supplied path segments; bound them before they reach a query. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,199}$/;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  if (!SLUG_PATTERN.test(slug)) return { title: "Listing not found" };

  const listing = await getPublicListing(slug, null).catch(() => null);
  if (!listing) return { title: "Listing not found" };

  const reserve = formatInr(listing.reservePriceInr);
  const when = listing.auctionStartsAt
    ? ` Auction on ${formatDate(listing.auctionStartsAt)}.`
    : "";
  const description = `${listing.propertyTypeLabel} in ${listing.cityName}, auctioned by ${listing.bankName}. Reserve price ${reserve}.${when}`;
  const image = listing.images[0];

  return {
    // The price tells apart listings that share a title, such as two flats in one locality.
    title: `${listing.title}, reserve ${reserve}`,
    description,
    alternates: { canonical: `/listings/${listing.slug}` },
    openGraph: {
      title: listing.title,
      description,
      url: `/listings/${listing.slug}`,
      ...(image ? { images: [{ url: image.url, alt: image.alt }] } : {}),
    },
    ...(isWorthIndexing(listing)
      ? {}
      : { robots: { index: false, follow: true } }),
  };
}

/** Finished auctions stay reachable for people following them, but not in search results. */
function isWorthIndexing(listing: ListingDetail): boolean {
  const open =
    listing.auction?.status === "UPCOMING" ||
    listing.auction?.status === "LIVE";
  return open && !listing.referenceNo.startsWith(DEMO_REFERENCE_PREFIX);
}

export default async function ListingDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  if (!SLUG_PATTERN.test(slug)) notFound();

  const session = await getCurrentSession();
  const data = await getListingDetail(slug, session);
  if (!data) {
    // The address changed after it was published: shared links and search results follow it.
    const current = await getRedirectedSlug(slug);
    if (current) permanentRedirect(`/listings/${current}`);
    notFound();
  }

  const { listing, similar, score, canViewProtected } = data;
  const trail = [
    { label: "Home", href: "/" },
    { label: listing.cityName, href: `/cities/${listing.citySlug}` },
  ];
  const shareUrl = `${clientEnv.NEXT_PUBLIC_APP_URL}/listings/${listing.slug}`;
  const path = `/listings/${listing.slug}`;
  // While access is free, signing in is all a visitor needs to unlock the hidden fields:
  // each locked card offers it, and the sidebar invites them to sign up.
  const invite = !session && !siteConfig.paidPlans;
  const lockedAction = invite ? <SignInToView returnTo={path} /> : undefined;

  return (
    <Container className="py-block">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TrackView event="view_property" listing={listing.slug} />
        <JsonLd
          data={breadcrumbList(
            [...trail, { label: listing.title }],
            `/listings/${listing.slug}`,
          )}
        />
        <Breadcrumb items={[...trail, { label: "Product Details" }]} />

        <div className="flex items-center gap-2">
          <ShareButton listing={listing} className={HEADER_ACTION}>
            <ActionIcon icon="share" className="size-3.5" />
            Share
          </ShareButton>
          <SaveButton
            listing={listing}
            className={cn(
              HEADER_ACTION,
              "aria-pressed:border-danger-500/30 aria-pressed:bg-danger-soft aria-pressed:text-danger-500",
            )}
          >
            <ActionIcon icon="heart" className="size-3.5" />
            Favorite
          </SaveButton>
        </div>
      </div>

      <div className="mt-4">
        <ListingGallery images={listing.images} title={listing.title} />
      </div>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h1 className="font-display text-h4 font-extrabold text-brand-600">
            {listing.title}
          </h1>
          <Link
            href={`/banks/${encodeURIComponent(listing.bankSlug)}`}
            className="mt-1 inline-flex min-h-control-sm items-center gap-2 text-sm text-brand-600 hover:underline sm:mt-2"
          >
            <BankLogo
              name={listing.bankName}
              slug={listing.bankSlug}
              logoUrl={listing.bankLogoUrl}
            />
            {listing.bankName}
          </Link>
        </div>

        <div className="text-right">
          <p className="font-display text-xl font-bold text-success-500 sm:text-2xl">
            {formatInr(listing.reservePriceInr)}
          </p>
          {listing.priceDropPercent ? (
            <p className="mt-0.5 text-xs text-ink-500">
              Reduced {listing.priceDropPercent}% from{" "}
              {formatInr(listing.previousReservePriceInr ?? 0)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mt-block grid gap-block lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <div className="min-w-0 space-y-4">
          <LockedCard
            title="Borrower Name"
            field={listing.borrowerName}
            action={lockedAction}
          />
          <OverviewCard listing={listing} />
          <NoticeCard listing={listing} />
          <LockedCard
            title="Location"
            field={listing.fullAddress}
            action={lockedAction}
          />

          <BankContactCard
            contact={listing.bankContact}
            bankName={listing.bankName}
            action={lockedAction}
          />

          <LockedCard
            title="Download Auction File"
            field={listing.auctionFileUrl}
            emptyText="The bank has not published the notice for this lot yet."
            action={lockedAction}
          />

          <NearbyPlaces
            latitude={listing.latitude}
            longitude={listing.longitude}
            places={listing.nearbyPlaces}
          />

          <AdSlot className="h-40" />
          <FaqCard />
        </div>

        <aside className="min-w-0 space-y-4">
          <Card className="p-card">
            <h2 className="text-h5 font-bold text-ink-900">Share</h2>
            <ul className="mt-4 flex items-center gap-4">
              {shareTargets(shareUrl).map((target) => (
                <li key={target.label}>
                  <a
                    href={target.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={target.label}
                    className="inline-flex size-11.5 items-center justify-center rounded-xl bg-glyph-well text-glyph transition-colors hover:bg-brand-50 hover:text-brand-600"
                  >
                    <ShareIcon icon={target.icon} />
                  </a>
                </li>
              ))}
            </ul>
          </Card>

          <AskPanel slug={listing.slug} suggestions={SUGGESTED_QUESTIONS} />
          <ScoreCard score={score} />
          <EmiCalculator
            reservePriceInr={listing.reservePriceInr}
            emdAmountInr={listing.emdAmountInr}
          />

          {/* The upgrade prompt waits until paid plans are on sale. */}
          {invite ? <SignUpCard returnTo={path} /> : null}
          {canViewProtected || !siteConfig.paidPlans ? null : <PremiumCard />}
          <AdSlot className="h-52" />
        </aside>
      </div>

      <div className="mt-section">
        <SimilarListings
          listings={similar}
          viewAllHref={`/explore?city=${encodeURIComponent(listing.citySlug)}`}
        />
      </div>
    </Container>
  );
}

function shareTargets(
  url: string,
): ReadonlyArray<{ label: string; href: string; icon: ShareIconKey }> {
  const encoded = encodeURIComponent(url);
  return [
    {
      label: "Share on WhatsApp",
      href: `https://wa.me/?text=${encoded}`,
      icon: "whatsapp",
    },
    {
      label: "Share on Facebook",
      href: `https://www.facebook.com/sharer/sharer.php?u=${encoded}`,
      icon: "facebook",
    },
    {
      label: "Share on Twitter",
      href: `https://twitter.com/intent/tweet?url=${encoded}`,
      icon: "twitter",
    },
    { label: "Share by email", href: `mailto:?body=${encoded}`, icon: "email" },
  ];
}

const HEADER_ACTION =
  "relative inline-flex h-control-sm items-center gap-1.5 rounded-btn border border-border-subtle bg-surface px-4 text-xs font-medium text-ink-700 transition-colors hover:border-brand-200 hover:bg-brand-50 hover:text-brand-700 sm:px-3.5";

function BankContactCard({
  contact,
  bankName,
  action,
}: {
  contact: {
    locked: boolean;
    name: string | null;
    phone: string | null;
    email: string | null;
  };
  bankName: string;
  action?: React.ReactNode;
}) {
  return (
    <LockedCard
      title="Bank Contact Details"
      action={action}
      field={
        contact.locked
          ? { locked: true }
          : {
              locked: false,
              value:
                [contact.name, contact.phone, contact.email]
                  .filter(Boolean)
                  .join(" · ") ||
                `${bankName} has not published a direct contact for this lot.`,
            }
      }
    />
  );
}
