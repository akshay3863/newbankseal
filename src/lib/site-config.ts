/**
 * Product-level constants. Kept in one place so the wordmark, nav and legal links
 * can be updated without touching component code.
 */
export const siteConfig = {
  name: "Bank Seal",
  /** Rendered in the header/footer lockup. */
  wordmark: "BANK SEAL",
  /** The public domain, as named in legal text such as the footer disclaimer. */
  domain: "banksealproperty.com",
  tagline:
    "Verified bank-seized and SARFAESI auction assets, in one marketplace.",
  description:
    "Browse verified bank-seized and SARFAESI auction properties, vehicles and assets across India. Reserve prices, EMD details and auction dates, updated daily.",

  /**
   * Routes that draw their own full-screen shell and render without the site header
   * and footer (see `SiteChrome`). Matched as a prefix, so `/sign-in/x` is covered too.
   * `/admin` has its own navigation.
   * Every page in `src/app/(auth)` must be listed: its layout fills the whole viewport
   * and would sit under a header it no longer leaves room for. A test holds that.
   */
  /**
   * Paid plans are not on sale yet: there is no payment provider and no subscription
   * model behind them (see `rbac.ts`). While this is false, `/pricing` answers 404 and
   * every "premium", "plans" and "Unlock" prompt is hidden, so nothing offers a
   * purchase the product cannot complete. Flip it once checkout exists.
   */
  paidPlans: false as boolean,

  chromelessPaths: [
    "/admin",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
  ],

  primaryNav: [
    { label: "Explore", href: "/explore" },
    { label: "Auctions", href: "/explore?sort=soonest" },
    { label: "Banks", href: "/banks" },
    { label: "Help", href: "/help/faq" },
  ],

  footerNav: {
    Explore: [
      { label: "Properties", href: "/explore" },
      { label: "FAQ", href: "/help/faq" },
      { label: "Case Studies", href: "/case-studies" },
    ],
    "For Buyers": [
      { label: `About ${"Bank Seal"}`, href: "/about" },
      { label: "Blogs", href: "/blog" },
      { label: "Jobs", href: "/careers" },
    ],
    Links: [
      { label: "Privacy Policy", href: "/privacy" },
      { label: "Terms & Conditions", href: "/terms" },
      { label: "Contact Us", href: "/contact" },
      { label: "Sitemap", href: "/sitemap.xml" },
    ],
  },

  social: [
    { label: "X", href: "https://x.com", icon: "x" },
    { label: "YouTube", href: "https://youtube.com", icon: "youtube" },
    { label: "Facebook", href: "https://facebook.com", icon: "facebook" },
    { label: "Instagram", href: "https://instagram.com", icon: "instagram" },
  ],
} as const;

export type SiteConfig = typeof siteConfig;
