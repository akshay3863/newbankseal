import { siteConfig } from "@/lib/site-config";
import type { LegalDocument } from "./types";

/**
 * PLACEHOLDER COPY. Sample wording for layout and review only — it has not been
 * reviewed by counsel and must be replaced before launch. Contact addresses use
 * example.com, a reserved domain, so nothing here can route mail to a real inbox.
 */
export const privacyPolicy: LegalDocument = {
  slug: "privacy",
  title: "Privacy Policy",
  summary: `How ${siteConfig.name} collects, uses and protects your personal data when you browse bank auction listings, create an account${siteConfig.paidPlans ? " or subscribe to a premium plan" : ""}.`,
  lastUpdated: "2026-11-01",
  draft: true,
  sections: [
    {
      id: "who-we-are",
      title: "Who we are",
      body: [
        `${siteConfig.name} Technologies Private Limited ("${siteConfig.name}", "we", "us") operates an online marketplace that lists bank-seized and SARFAESI auction assets across India. For the purposes of the Digital Personal Data Protection Act, 2023, we are the Data Fiduciary for the personal data described in this policy.`,
        "This policy applies to our website, mobile applications and the emails we send. It does not apply to the e-auction portals of banks or their service providers, which have their own privacy policies.",
      ],
    },
    {
      id: "information-we-collect",
      title: "Information we collect",
      body: [
        "We collect only what we need to run the service:",
        {
          items: [
            "Account details: your name, email address, mobile number and a hashed version of your password.",
            "Preferences: the cities, banks and asset types you follow, saved searches and saved listings.",
            // Paid plans are not on sale yet (`siteConfig.paidPlans`), so there are no
            // subscription records or payment-funded features to describe.
            ...(siteConfig.paidPlans
              ? [
                  "Subscription records: the plan you chose, its dates and a payment reference from our payment partner. We never see or store your full card or bank details.",
                ]
              : []),
            "Job applications: your CV, contact details and anything you write to us when you apply for a job. Only our hiring team can see them.",
            "Usage data: pages viewed, searches made, approximate location derived from your IP address, and device and browser type.",
            "Communications: messages you send to our support team and questions you ask about a listing.",
          ],
        },
        "We do not collect bids. Auctions take place on the bank’s own e-auction portal, and any information you give there is governed by that portal.",
      ],
    },
    {
      id: "how-we-use-it",
      title: "How we use your information",
      body: [
        {
          items: [
            "To create and secure your account, and to keep you signed in.",
            "To show you listings, auction dates and alerts that match your preferences.",
            ...(siteConfig.paidPlans
              ? [
                  "To provide premium features you have paid for, such as full auction notices and complete addresses.",
                ]
              : []),
            `To send service emails — sign-in alerts, auction reminders${siteConfig.paidPlans ? " and receipts" : ""}. Marketing emails are sent only with your consent, and every one carries an unsubscribe link.`,
            "To detect and prevent fraud, abuse, scraping and attacks on the service.",
            "To understand how the service is used so we can improve it, using aggregated data wherever possible.",
          ],
        },
      ],
    },
    {
      id: "consent",
      title: "Consent and legal basis",
      body: [
        "We process your personal data on the basis of the consent you give when you create an account, and for the legitimate uses permitted by law — for example, complying with a court order or responding to a security incident.",
        "You can withdraw your consent at any time from your account settings or by writing to our Grievance Officer. Withdrawal does not affect processing that took place before it, and some features may stop working without the data they depend on.",
      ],
    },
    {
      id: "sharing",
      title: "Who we share it with",
      body: [
        "We do not sell your personal data. We share it only with:",
        {
          items: [
            "Service providers who host our infrastructure, send our emails and process payments, under contracts that limit them to acting on our instructions.",
            "Banks or their authorised officers, only when you explicitly ask us to pass on an enquiry about a specific listing.",
            "Authorities, where we are required to by law or to protect the rights, property or safety of our users and the public.",
            "A successor business, if we are involved in a merger or acquisition, subject to this policy.",
          ],
        },
      ],
    },
    {
      id: "cookies",
      title: "Cookies",
      body: [
        "We use a small number of strictly necessary cookies to keep you signed in and to protect forms against cross-site request forgery. These cannot be switched off, because the service does not work without them.",
        "With your consent, we may also use analytics cookies to measure which pages are visited. You can decline or clear these in your browser settings at any time.",
      ],
    },
    {
      id: "retention",
      title: "How long we keep it",
      body: [
        "We keep account data for as long as your account is open. If you close your account, we delete or anonymise your personal data within 90 days, except records we must keep for longer — such as invoices, which tax law requires us to retain for eight years.",
        "Security logs are kept for up to 180 days.",
      ],
    },
    {
      id: "security",
      title: "How we protect it",
      body: [
        "Data is encrypted in transit and at rest. Passwords are stored only as salted hashes. Access to production systems is limited to staff who need it and is logged.",
        "No system is perfectly secure. If a breach affects your personal data, we will notify you and the Data Protection Board of India as the law requires.",
      ],
    },
    {
      id: "your-rights",
      title: "Your rights",
      body: [
        "Subject to applicable law, you have the right to:",
        {
          items: [
            "Obtain a summary of the personal data we hold about you and how we process it.",
            "Have inaccurate or incomplete data corrected, and out-of-date data updated.",
            "Have your personal data erased when it is no longer needed for the purpose it was collected for.",
            "Nominate another person to exercise these rights on your behalf in the event of death or incapacity.",
            "Have your grievances addressed by our Grievance Officer, and escalate to the Data Protection Board of India if you are not satisfied.",
          ],
        },
        "We respond to verified requests within 30 days.",
      ],
    },
    {
      id: "children",
      title: "Children",
      body: [
        `${siteConfig.name} is intended for adults. We do not knowingly create accounts for, or collect personal data from, anyone under 18. If you believe a child has given us their data, contact us and we will delete it.`,
      ],
    },
    {
      id: "transfers",
      title: "Where your data is processed",
      body: [
        "Some of our service providers process data on servers outside India. Where they do, we transfer data only to countries not restricted by the Government of India, and under contractual safeguards.",
      ],
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: [
        "We will update this page when our practices change and revise the date at the top. If a change is material, we will tell you by email or with a notice on the site before it takes effect.",
      ],
    },
    {
      id: "contact",
      title: "Contact and Grievance Officer",
      body: [
        "For any question or complaint about this policy or your personal data, write to our Grievance Officer:",
        {
          items: [
            "Email: grievance@example.com",
            `Post: Grievance Officer, ${siteConfig.name} Technologies Pvt. Ltd., 4th Floor, Example Tower, Bandra Kurla Complex, Mumbai 400051`,
            "Hours: Monday to Friday, 10:00 to 18:00 IST",
          ],
        },
        "We acknowledge every grievance within 48 hours and aim to resolve it within 30 days.",
      ],
    },
  ],
};
