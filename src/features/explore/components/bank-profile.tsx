import Link from 'next/link';
import { ExternalLink, MapPin } from 'lucide-react';
import { BranchTree } from '@/components/ui/branch-tree';
import { Card } from '@/components/ui/card';
import { formatAddress, groupBranches, type BankProfile } from '@/domain/bank-branch';
import { stateSlug } from '@/domain/listing';
import { formatCount } from '@/lib/format';

/**
 * The head office, and the branches as State › City › Branch, each level a link into the
 * browse page with that filter applied. Shows nothing for a bank with neither.
 */
export function BankProfileCards({ bank }: { bank: BankProfile }) {
  const address = formatAddress(bank);
  const hasOffice = Boolean(bank.about || address || bank.website);
  const label = bank.shortName ?? bank.name;
  if (!hasOffice && bank.branches.length === 0) return null;

  return (
    <div className="mt-block grid items-start gap-gap lg:grid-cols-[20rem_minmax(0,1fr)]">
      {hasOffice ? (
        <Card role="region" aria-labelledby="bank-office-heading" className="space-y-3 p-card">
          <h2 id="bank-office-heading" className="text-sm font-semibold text-ink-900">
            About {label}
          </h2>
          {bank.about ? <p className="text-body text-ink-600">{bank.about}</p> : null}
          {address ? (
            <div className="flex gap-2 text-meta text-ink-600">
              <MapPin className="mt-0.5 size-4 shrink-0 text-ink-400" aria-hidden="true" />
              <p>
                <span className="block font-medium text-ink-800">Head office</span>
                {address}
              </p>
            </div>
          ) : null}
          {bank.website ? (
            <a
              href={bank.website}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex items-center gap-1 text-meta font-medium text-brand-600 hover:underline"
            >
              Official website
              <ExternalLink className="size-3.5" aria-hidden="true" />
              <span className="sr-only">(opens in a new tab)</span>
            </a>
          ) : null}
        </Card>
      ) : null}

      {bank.branches.length > 0 ? (
        <Card role="region" aria-labelledby="bank-branches-heading" className={hasOffice ? 'overflow-hidden' : 'overflow-hidden lg:col-span-2'}>
          <h2 id="bank-branches-heading" className="px-card pt-card pb-2 text-sm font-semibold text-ink-900">
            {label} branches by state and city
          </h2>
          <BranchTree
            label={`${bank.name} branches`}
            tree={groupBranches(bank.branches)}
            stateHref={(state) => `/explore?bank=${bank.slug}&state=${stateSlug(state)}`}
            cityHref={(_state, branch) => `/explore?bank=${bank.slug}&city=${branch.citySlug}`}
            renderBranch={(branch) => (
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <div className="min-w-0">
                  <Link
                    href={`/explore?bank=${bank.slug}&branch=${branch.slug}`}
                    className="text-sm font-medium text-ink-900 hover:text-brand-600 hover:underline"
                  >
                    {branch.name}
                  </Link>
                  {branch.ifsc ? <span className="ml-2 font-mono text-xs text-ink-500">IFSC {branch.ifsc}</span> : null}
                  {branch.addressLine || branch.pincode ? (
                    <p className="text-xs text-ink-500">{formatAddress({ addressLine: branch.addressLine, pincode: branch.pincode })}</p>
                  ) : null}
                </div>
                <span className="text-xs text-ink-500 tabular-nums">
                  {branch.listingCount === 0 ? 'No open auctions' : `${formatCount(branch.listingCount)} open`}
                </span>
              </div>
            )}
          />
        </Card>
      ) : null}
    </div>
  );
}
