import type { Metadata } from "next";
import Link from "next/link";
import { Accordion } from "@/components/ui/accordion";
import { Breadcrumb, type BreadcrumbItem } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Chip } from "@/components/ui/chip";
import { Container } from "@/components/ui/container";
import { SectionHeading } from "@/components/ui/section-heading";
import { FAQ_SECTIONS } from "@/features/help/faqs";
import { clientEnv } from "@/lib/env";
import { breadcrumbList, JsonLd } from "@/lib/seo/structured-data";
import { siteConfig } from "@/lib/site-config";

const PATH = "/help/faq";

export const metadata: Metadata = {
  title: "Frequently Asked Questions",
  description: siteConfig.paidPlans
    ? "How bank auctions work in India: EMD, reserve prices, SARFAESI sales, possession, title checks and what a Bank Seal premium membership includes."
    : "How bank auctions work in India: EMD, reserve prices, SARFAESI sales, possession and title checks.",
  alternates: { canonical: PATH },
};

const BREADCRUMB: readonly BreadcrumbItem[] = [
  { label: "Home", href: "/" },
  { label: "FAQ" },
];

/**
 * FAQ.
 *
 * Static — the content is configuration and identical for every visitor.
 *
 * Every section is on the page at once, with the topic chips as in-page anchors rather
 * than tabs that hide the others. That keeps the page usable without JavaScript, lets
 * find-in-page reach every answer, and means each topic has a URL that can be shared.
 *
 * Structured data is built from the same content and trail the visitor sees. FAQPage
 * markup no longer earns a rich result for a commercial site, but it is still read as
 * a description of the page, and the BreadcrumbList is what the SEO workstream asks of
 * every public page.
 */
export default function FaqPage() {
  const origin = clientEnv.NEXT_PUBLIC_APP_URL;

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "FAQPage",
        url: `${origin}${PATH}`,
        mainEntity: FAQ_SECTIONS.flatMap((section) =>
          section.entries.map((entry) => ({
            "@type": "Question",
            name: entry.question,
            acceptedAnswer: { "@type": "Answer", text: entry.answer },
          })),
        ),
      },
      breadcrumbList(BREADCRUMB, PATH),
    ],
  };

  return (
    <Container className="py-block">
      <JsonLd data={structuredData} />

      <Breadcrumb items={BREADCRUMB} />

      <header className="mx-auto mt-block max-w-2xl text-center">
        <h1 className="font-display text-h1 font-extrabold text-ink-900">
          Frequently Asked <span className="text-brand-600">Questions</span>
        </h1>
        <p className="mx-auto mt-4 max-w-xl text-body text-ink-500">
          How bank auctions work and what to check before you bid
          {siteConfig.paidPlans
            ? ", and what a premium membership gets you"
            : ""}
          .
        </p>
      </header>

      <div className="mt-block grid gap-block lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start">
        {/* Sticky on desktop only: on a phone the topics sit above the first section and
            scroll away, rather than taking a band of an already short screen. */}
        <nav aria-label="FAQ topics" className="lg:sticky lg:top-32">
          <Card className="p-card">
            <p className="text-meta font-semibold text-ink-500">On this page</p>
            <ul className="mt-3 flex flex-wrap gap-2 lg:flex-col">
              {FAQ_SECTIONS.map((section) => (
                <li key={section.id}>
                  <Chip href={`#${section.id}`} className="lg:flex lg:w-full">
                    {section.lead} {section.highlight}
                  </Chip>
                </li>
              ))}
            </ul>
          </Card>
        </nav>

        <div className="min-w-0 space-y-section">
          {FAQ_SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              aria-labelledby={`${section.id}-heading`}
              // Clears the sticky header (4.5rem on a phone, 6rem on desktop) when a
              // topic chip scrolls the section into view.
              className="scroll-mt-24 lg:scroll-mt-32"
            >
              <SectionHeading
                id={`${section.id}-heading`}
                lead={section.lead}
                highlight={section.highlight}
              />
              <Card className="px-card py-1">
                <Accordion
                  items={section.entries.map((entry) => ({
                    id: entry.id,
                    title: entry.question,
                    content: <p>{entry.answer}</p>,
                  }))}
                />
              </Card>
            </section>
          ))}

          <p className="text-meta text-ink-500">
            This page is general guidance about bank auctions in India, not
            legal advice about any one sale. The bank’s auction notice is
            authoritative: where it differs from anything on Bank Seal, follow
            the notice.
          </p>

          <Card className="flex flex-col gap-4 p-card sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-h5 font-bold text-ink-900">
                Ready to find your next asset?
              </h2>
              <p className="mt-1 text-body text-ink-500">
                {siteConfig.paidPlans
                  ? "Search bank auctions across India, or compare plans to unlock full notices and daily alerts."
                  : "Search bank auctions across India, or contact us if you have a question we haven’t answered here."}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <Button asChild>
                <Link href="/explore">Explore auctions</Link>
              </Button>
              {/* Plans are offered only once they are on sale (`siteConfig.paidPlans`);
                  until then the second way on is a question to us. */}
              <Button asChild variant="outline">
                {siteConfig.paidPlans ? <Link href="/pricing">View plans</Link> : <Link href="/contact">Contact us</Link>}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    </Container>
  );
}
