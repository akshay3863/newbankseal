/**
 * Content for `/help/faq`.
 *
 * Answers are plain strings, not markup, because the same text is published twice: as
 * the visible page and as FAQPage structured data. Search engines treat structured data
 * that differs from what a visitor sees as spam, so the two are built from one source
 * and cannot drift apart.
 *
 * This is general guidance about bank auctions in India, deliberately not legal advice
 * about any one sale. Where an answer depends on the lender, it says so and points at
 * the sale notice, which is authoritative over anything on this site.
 *
 * Product claims are kept to what the product does today. Nothing here promises a
 * payment method, a free-unlock allowance or an alert setting that has not been built —
 * an FAQ is where a buyer goes to check what they are paying for.
 */

import { siteConfig } from "@/lib/site-config";

export interface FaqEntry {
  /** Stable fragment id, so a support reply can link straight to one answer. */
  id: string;
  question: string;
  answer: string;
}

export interface FaqSection {
  id: string;
  /** Rendered as a two-tone title: `lead` in ink, `highlight` in brand blue. */
  lead: string;
  highlight: string;
  entries: readonly FaqEntry[];
}

const ALL_SECTIONS: readonly FaqSection[] = [
  {
    id: "getting-started",
    lead: "Getting",
    highlight: "Started",
    entries: [
      {
        id: "what-is-bank-seal",
        question: "What is Bank Seal?",
        answer:
          "Bank Seal brings auction notices for properties, vehicles and other assets from lenders across India into one searchable marketplace. Instead of checking each bank’s website and newspaper notices separately, you can search auctions by city, bank, category and possession type in one place.",
      },
      {
        id: "who-runs-the-auction",
        question: "Does Bank Seal run the auctions?",
        answer:
          "No. Every auction is conducted by the lender, usually on an e-auction portal named in its sale notice. Bank Seal does not accept bids or deposits and is not a party to the sale. The bank’s notice is the authoritative record: if anything on this site differs from it, the notice is correct.",
      },
      {
        id: "what-is-sarfaesi",
        question: "What is a SARFAESI auction?",
        answer:
          "When a borrower defaults on a secured loan, the SARFAESI Act, 2002 lets the lender take possession of the asset pledged as security and sell it by public auction to recover its dues, without first going to court. Most bank property auctions in India are held under this Act; others are ordered by a Debt Recovery Tribunal or held in insolvency proceedings.",
      },
      {
        id: "account-to-browse",
        question: "Do I need an account to browse auctions?",
        answer: siteConfig.paidPlans
          ? "No. Anyone can search listings and see the reserve price, EMD, auction dates and city. A premium membership unlocks the complete address, the bank’s auction notice and the authorised officer’s contact details."
          : "No. Anyone can search listings and see the reserve price, EMD, auction dates and city. An account lets you save listings and searches and get auction reminders.",
      },
      {
        id: "how-often-updated",
        question: "How often are listings updated?",
        answer:
          "Listings are updated daily as banks publish new sale notices. A bank can still postpone, cancel or re-price an auction after it is published, so always check the latest notice before you pay a deposit.",
      },
    ],
  },
  {
    id: "bidding",
    lead: "Bidding &",
    highlight: "EMD",
    entries: [
      {
        id: "how-to-bid",
        question: "How do I take part in a bank auction?",
        answer:
          "Start with the sale notice: it sets the reserve price, the EMD, the deadlines and the e-auction portal. Register on that portal, complete its KYC and obtain a digital signature certificate if it asks for one. Then pay the EMD and submit your bid form before the deadline, and bid online during the auction window.",
      },
      {
        id: "what-is-emd",
        question: "What is EMD and when do I have to pay it?",
        answer:
          "Earnest Money Deposit is a refundable deposit, typically 10% of the reserve price, that qualifies you to bid. It must reach the bank before the deadline in the notice, otherwise your bid is not accepted. If you do not win, the bank refunds it, normally without interest.",
      },
      {
        id: "reserve-price",
        question: "What is the reserve price?",
        answer:
          "The lowest price at which the bank will sell. Your opening bid must be at least the reserve price, and every later bid must rise by the increment stated in the notice.",
      },
      {
        id: "after-winning",
        question: "What happens if I win?",
        answer:
          "Under the SARFAESI rules the winning bidder usually pays 25% of the sale price, including the EMD already paid, on the same day or by the next working day, and the balance within 15 days of the bank confirming the sale. Miss a payment and the deposit can be forfeited. The bank then issues a sale certificate, which you register to complete the transfer. Your notice gives the exact schedule.",
      },
      {
        id: "auction-ended",
        question: "An auction has ended. Does that mean the asset sold?",
        answer:
          "No. An ended auction only means the bidding window has closed; it says nothing about whether anyone bought the asset. Banks often re-auction unsold assets, sometimes at a lower reserve price, and the new auction appears on the same listing.",
      },
    ],
  },
  {
    id: "legal",
    lead: "Legal &",
    highlight: "Title",
    entries: [
      {
        id: "clear-title",
        question: "Is the title guaranteed to be clear?",
        answer:
          "No. Bank auctions are held on an “as is where is, as is what is” basis: the lender does not warrant the title, encumbrances or outstanding dues. Commission your own title search and check for unpaid property tax, society maintenance and utility dues before you bid.",
      },
      {
        id: "possession",
        question:
          "What is the difference between physical and symbolic possession?",
        answer:
          "With physical possession the lender holds the keys and can hand the asset over once the sale completes. With symbolic possession the lender has the right to sell, but an occupant may still be in place and removing them can need a separate legal process. Factor that time and cost into your bid.",
      },
      {
        id: "inspection",
        question: "Can I inspect the property before the auction?",
        answer:
          "Usually, yes. The bank sets the inspection dates and lists them in the sale notice, along with the officer to contact to arrange a visit.",
      },
      {
        id: "home-loan",
        question: "Can I get a home loan to buy an auctioned property?",
        answer:
          "Often, yes. Many banks finance auction purchases, subject to their usual eligibility checks and valuation. Arrange the loan before you bid: the balance payment deadline is short, and a loan that is not sanctioned in time does not stop the deposit from being forfeited.",
      },
      {
        id: "stamp-duty-and-dues",
        question: "Who pays stamp duty, registration and outstanding dues?",
        answer:
          "The buyer. Stamp duty and registration charges on the sale certificate are payable by the purchaser, and so are any statutory dues on the asset unless the notice says otherwise. Add them to your budget before you decide how much to bid.",
      },
    ],
  },
  {
    id: "premium",
    lead: "Plans &",
    highlight: "Premium",
    entries: [
      {
        id: "premium-includes",
        question: "What does a premium membership include?",
        answer:
          "The complete property address, the bank’s auction notice, the authorised officer’s contact details and the asset’s auction history, plus daily email and mobile alerts for new auctions across multiple cities, and email support.",
      },
      {
        id: "gst",
        question: "Do plan prices include GST?",
        answer:
          "Yes. The price shown for each plan on the pricing page includes GST.",
      },
      {
        id: "premium-advantage",
        question: "Does premium give me an advantage in the auction?",
        answer:
          "No. Bank Seal is not part of the auction, so a membership cannot affect who wins. It gives you the information and alerts to find and assess auctions sooner; the bidding itself is between you and the bank.",
      },
    ],
  },
];

/** The plans section is left out while paid plans are not on sale (`siteConfig.paidPlans`). */
export const FAQ_SECTIONS: readonly FaqSection[] = ALL_SECTIONS.filter(
  (section) => siteConfig.paidPlans || section.id !== "premium",
);
