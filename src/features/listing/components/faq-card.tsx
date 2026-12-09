import { Accordion } from "@/components/ui/accordion";
import { Card } from "@/components/ui/card";

/**
 * Frequently asked questions, in the listing's sidebar. The disclosure behaviour is
 * the shared `Accordion`; `/help/faq` carries the full set.
 *
 * The answers below are general guidance about bank auctions in India, deliberately
 * not per-listing legal advice.
 */
const FAQS = [
  {
    id: "listing-emd",
    question: "What is EMD and when do I have to pay it?",
    answer:
      "Earnest Money Deposit is a refundable pre-bid deposit, typically 10% of the reserve price. It must reach the bank before the submission deadline shown above, otherwise your bid is not accepted. Unsuccessful bidders are refunded.",
  },
  {
    id: "listing-possession",
    question:
      "What is the difference between physical and symbolic possession?",
    answer:
      "With physical possession the lender holds the keys and can hand the asset over on completion. With symbolic or constructive possession the lender holds title but an occupant may still be in place, and removing them can require a separate legal process. Factor that time and cost into your bid.",
  },
  {
    id: "listing-title",
    question: "Is the title guaranteed to be clear?",
    answer:
      'No. Bank auctions are conducted on an "as is where is, as is what is" basis. The lender does not warrant title, encumbrances or dues. Commission your own title search and check for unpaid taxes and society dues before bidding.',
  },
  {
    id: "listing-inspection",
    question: "Can I inspect the property before the auction?",
    answer:
      "Usually yes. Inspection windows are set by the bank and listed in the auction notice. Check the notice or contact the bank’s auction desk for the dates.",
  },
] as const;

export function FaqCard() {
  return (
    <Card className="p-card">
      <h2 className="text-h5 font-bold text-ink-900">
        Frequently asked questions
      </h2>

      <Accordion
        size="sm"
        className="mt-3"
        items={FAQS.map((faq) => ({
          id: faq.id,
          title: faq.question,
          content: <p>{faq.answer}</p>,
        }))}
      />
    </Card>
  );
}
