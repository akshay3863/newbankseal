import Link from 'next/link';
import { ChevronRight, MapPin } from 'lucide-react';
import type { ReactNode } from 'react';
import type { BranchTreeState } from '@/domain/bank-branch';
import { formatCount } from '@/lib/format';

/**
 * A bank's branches as State › City › Branch. Each state is a native `<details>`, so the
 * tree opens and closes without JavaScript and with the keyboard. The first state starts
 * open; with one state that is the whole tree.
 *
 * The admin page and the public bank page differ only in where the links go, so both are
 * passed in.
 */
export function BranchTree<T extends { name: string }>({
  tree,
  stateHref,
  cityHref,
  renderBranch,
  label,
}: {
  tree: ReadonlyArray<BranchTreeState<T>>;
  stateHref?: (state: string) => string;
  cityHref?: (state: string, city: T) => string;
  renderBranch: (branch: T) => ReactNode;
  label: string;
}) {
  return (
    <ul aria-label={label} className="divide-y divide-border-subtle">
      {tree.map((node, index) => {
        const branchTotal = node.cities.reduce((sum, city) => sum + city.branches.length, 0);
        return (
          <li key={node.state}>
            <details open={index === 0} className="group">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-card py-3 hover:bg-ink-50 [&::-webkit-details-marker]:hidden">
                <ChevronRight className="size-4 shrink-0 text-ink-400 transition-transform group-open:rotate-90" aria-hidden="true" />
                <span className="font-semibold text-ink-900">{node.state}</span>
                <span className="text-meta text-ink-500">
                  {formatCount(node.cities.length)} {node.cities.length === 1 ? 'city' : 'cities'} · {formatCount(branchTotal)}{' '}
                  {branchTotal === 1 ? 'branch' : 'branches'}
                </span>
              </summary>
              {stateHref ? (
                <p className="px-card pb-3 pl-10">
                  <Link href={stateHref(node.state)} className="text-meta font-medium text-brand-600 hover:underline">
                    All auctions in {node.state}
                  </Link>
                </p>
              ) : null}
              <ul className="space-y-4 px-card pb-4 pl-10">
                {node.cities.map((city) => (
                  <li key={city.name}>
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-800">
                      <MapPin className="size-3.5 text-ink-400" aria-hidden="true" />
                      {cityHref && city.branches[0] ? (
                        <Link href={cityHref(node.state, city.branches[0])} className="hover:text-brand-600 hover:underline">
                          {city.name}
                        </Link>
                      ) : (
                        city.name
                      )}
                    </p>
                    <ul className="mt-2 space-y-2 border-l border-border-subtle pl-4">
                      {city.branches.map((branch) => (
                        <li key={branch.name}>{renderBranch(branch)}</li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ul>
  );
}
