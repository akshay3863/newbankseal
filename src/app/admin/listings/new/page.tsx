import type { Metadata } from 'next';
import Link from 'next/link';
import { SectionPage } from '@/components/layout/section-page';
import { Card } from '@/components/ui/card';
import { ASSET_TYPE_LABEL, type AssetType } from '@/domain/listing';
import { LISTING_EXAMPLES } from '@/domain/listing-examples';
import { ListingForm } from '@/features/admin/components/listing-form';
import { requirePagePermission } from '@/server/auth/current-user';
import { isDemoMode } from '@/server/demo-mode';
import { getListingFormOptions } from '@/server/services/admin/catalog-admin-service';

export const metadata: Metadata = { title: 'New listing' };

/** What publishing takes, in order. Images wait for the draft: uploads go into its folder. */
const STEPS = [
  { title: 'Details, address and map', text: 'This page. Saved as a draft.' },
  { title: 'Auction and notice', text: "Reserve, EMD, dates and the link to the bank's notice. Needed to publish." },
  { title: 'Images', text: 'Added on the draft. The first is the cover.' },
  { title: 'Publish', text: 'The draft lists anything still missing.' },
];

export default async function NewListingPage() {
  const session = await requirePagePermission('listing:create', '/admin/listings/new');
  const demo = isDemoMode();

  return (
    <SectionPage title="New listing" description="Saved as a draft. Add the auction and images next, then publish.">
      <div className="grid items-start gap-gap xl:grid-cols-[minmax(0,1fr)_18rem]">
        <aside className="space-y-gap xl:sticky xl:top-6 xl:order-last">
          <Card className="p-card">
            <h2 className="text-h5 font-bold text-ink-900">Steps</h2>
            <ol className="mt-3 space-y-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="flex gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${index === 0 ? 'bg-brand-600 text-white' : 'bg-ink-100 text-ink-600'}`}
                  >
                    {index + 1}
                  </span>
                  <div>
                    <p className="text-meta font-medium text-ink-900">{step.title}</p>
                    <p className="text-xs text-ink-500">{step.text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {demo ? (
            <Card className="p-card">
              <h2 className="text-h5 font-bold text-ink-900">Examples to compare</h2>
              <p className="mt-1 text-xs text-ink-500">
                Published demo listings with every detail filled in, one per asset type. &ldquo;Fill with example&rdquo; uses the same values.
              </p>
              <ul className="mt-3 space-y-1.5">
                {(Object.keys(LISTING_EXAMPLES) as AssetType[]).map((type) => (
                  <li key={type}>
                    <Link href={`/listings/${LISTING_EXAMPLES[type].slug}`} target="_blank" className="text-meta text-brand-600 hover:underline">
                      {ASSET_TYPE_LABEL[type]}
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </aside>

        <div className="min-w-0">
          <ListingForm options={await getListingFormOptions(session)} examples={demo ? { publishedLinks: true } : undefined} />
        </div>
      </div>
    </SectionPage>
  );
}
