import { siteConfig } from "@/lib/site-config";
import type { LegalDocument, LegalSection } from "./types";

/** Shown only once paid plans are on sale (`siteConfig.paidPlans`). */
const PREMIUM_PLANS: LegalSection = {
  id: "premium-plans",
  title: "Premium plans and payments",
  body: [
    "Premium plans unlock additional details, such as full auction notices, complete addresses, auction history and alerts across multiple cities. Prices are shown in Indian rupees and include applicable GST.",
    {
      items: [
        "Plans are paid in advance for the period you choose and do not renew automatically unless you opt in.",
        "You may cancel within 7 days of purchase for a full refund, provided you have not opened any premium-only listing details.",
        "After that, fees are non-refundable, except where the law requires otherwise or where we fail to provide the service.",
        "We may change prices for future periods. A change never affects a plan you have already paid for.",
      ],
    },
  ],
};

/**
 * PLACEHOLDER COPY. Sample wording for layout and review only — it has not been
 * reviewed by counsel and must be replaced before launch. Contact addresses use
 * example.com, a reserved domain, so nothing here can route mail to a real inbox.
 */
export const termsAndConditions: LegalDocument = {
  slug: "terms",
  title: "Terms & Conditions",
  summary: `The rules for using ${siteConfig.name}: what the service is and is not, what you agree to when you create an account${siteConfig.paidPlans ? " or buy a premium plan" : ""}, and how disputes are handled.`,
  lastUpdated: "2026-11-01",
  draft: true,
  sections: [
    {
      id: "acceptance",
      title: "Acceptance of these terms",
      body: [
        `These terms form an agreement between you and ${siteConfig.name} Technologies Private Limited ("${siteConfig.name}", "we", "us"). By using the website or apps, or by creating an account, you agree to them. If you do not agree, please do not use the service.`,
        "These terms are an electronic record under the Information Technology Act, 2000 and do not require a physical or digital signature.",
      ],
    },
    {
      id: "the-service",
      title: "What we do — and what we don’t",
      body: [
        `${siteConfig.name} gathers publicly announced bank auctions — including sales under the SARFAESI Act, 2002 — and presents them in one searchable place.`,
        {
          items: [
            "We are not a bank, an authorised officer or an auctioneer, and we are not a party to any auction or sale.",
            "Bids are placed, earnest money deposits (EMD) are paid and sales are confirmed on the bank’s own e-auction portal, under the bank’s terms.",
            "Scores, summaries and answers shown on a listing are general information, not valuation, legal or investment advice.",
          ],
        },
      ],
    },
    {
      id: "eligibility",
      title: "Eligibility",
      body: [
        "You must be at least 18 years old and competent to contract under the Indian Contract Act, 1872. If you use the service on behalf of a company, you confirm you are authorised to bind it to these terms.",
      ],
    },
    {
      id: "accounts",
      title: "Your account",
      body: [
        {
          items: [
            "Give accurate information when you register and keep it up to date.",
            "Keep your password confidential. You are responsible for activity under your account.",
            "Tell us straight away at security@example.com if you suspect someone else has accessed it.",
            "One person, one account. Accounts cannot be shared, sold or transferred.",
          ],
        },
      ],
    },
    // Left out while paid plans are not on sale (`siteConfig.paidPlans`).
    ...(siteConfig.paidPlans ? [PREMIUM_PLANS] : []),
    {
      id: "listing-information",
      title: "Listing information",
      body: [
        "We take care to reproduce auction details accurately, but they come from bank notices that can change, be postponed or be withdrawn without notice to us. The bank’s official auction notice always prevails over anything shown on our site.",
        "Before you bid, you are responsible for checking the auction notice, inspecting the asset, verifying title and encumbrances, and confirming the possession status with the bank. An auction shown as “ended” means its bidding window has closed — not that the asset was sold.",
      ],
    },
    {
      id: "acceptable-use",
      title: "Acceptable use",
      body: [
        "You agree not to:",
        {
          items: [
            "Copy, scrape, crawl or bulk-download listings, or use automated means to access the service, except as permitted by our robots.txt.",
            siteConfig.paidPlans
              ? "Resell, republish or redistribute premium content, or share your account to give others access to it."
              : "Share your account to give others access to it.",
            "Circumvent access controls, rate limits or other security measures, or probe the service for vulnerabilities without our written permission.",
            "Upload malicious code, or interfere with the service or other users’ use of it.",
            "Use the service for anything unlawful, misleading or fraudulent, including impersonating a bank or its officers.",
          ],
        },
        "Found a security issue? Please report it responsibly to security@example.com.",
      ],
    },
    {
      id: "intellectual-property",
      title: "Intellectual property",
      body: [
        `The ${siteConfig.name} name, logo, design, software and our original content belong to us or our licensors. Auction notices and bank names and logos remain the property of their respective owners and are shown for identification only.`,
        "We grant you a limited, personal, non-transferable licence to use the service for your own evaluation of auction assets.",
      ],
    },
    {
      id: "third-party-links",
      title: "Third-party sites",
      body: [
        "Listings link to bank websites and e-auction portals that we do not control. We are not responsible for their content, availability or practices, and your use of them is governed by their own terms.",
      ],
    },
    {
      id: "disclaimers",
      title: "Disclaimers",
      body: [
        "The service is provided “as is” and “as available”. To the extent the law allows, we disclaim all warranties, express or implied, including that listing information is complete, current or error-free, or that the service will be uninterrupted.",
      ],
    },
    {
      id: "liability",
      title: "Limitation of liability",
      body: [
        "To the extent the law allows, we are not liable for any indirect, incidental or consequential loss, or for any loss arising from an auction, a bid or a purchase you make with a bank. Our total liability to you for any claim is limited to the fees you paid us in the 12 months before the claim arose.",
      ],
    },
    {
      id: "indemnity",
      title: "Indemnity",
      body: [
        "You agree to indemnify us against claims, losses and costs arising from your breach of these terms or your misuse of the service.",
      ],
    },
    {
      id: "termination",
      title: "Suspension and termination",
      body: [
        "You can close your account at any time from your account settings. We may suspend or close an account that breaches these terms, with notice where practical. Sections that by their nature should survive — such as intellectual property, disclaimers and limitation of liability — continue to apply after termination.",
      ],
    },
    {
      id: "governing-law",
      title: "Governing law and disputes",
      body: [
        "These terms are governed by the laws of India. We encourage you to contact us first so we can try to resolve a dispute informally. Failing that, the courts at Mumbai, Maharashtra have exclusive jurisdiction.",
      ],
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: [
        "We may update these terms from time to time and will revise the date at the top of this page. If a change is material, we will give you at least 15 days’ notice by email or on the site. Continuing to use the service after a change takes effect means you accept it.",
      ],
    },
    {
      id: "contact",
      title: "Contact us",
      body: [
        {
          items: [
            "General and legal enquiries: legal@example.com",
            "Security reports: security@example.com",
            `Post: ${siteConfig.name} Technologies Pvt. Ltd., 4th Floor, Example Tower, Bandra Kurla Complex, Mumbai 400051`,
          ],
        },
      ],
    },
  ],
};
