import Link from 'next/link';
import { cn } from '@/lib/cn';
import { formatCount } from '@/lib/format';

/**
 * Details | Branches, under a bank's title. Links between two pages rather than ARIA tabs:
 * each is its own address, guarded on its own, and works without JavaScript.
 */
export function BankTabs({ bankId, current, branchCount }: { bankId: string; current: 'details' | 'branches'; branchCount: number }) {
  const tabs = [
    { key: 'details', href: `/admin/banks/${bankId}`, label: 'Details' },
    { key: 'branches', href: `/admin/banks/${bankId}/branches`, label: `Branches (${formatCount(branchCount)})` },
  ] as const;
  return (
    <nav aria-label="Bank sections" className="mb-block border-b border-border-subtle">
      <ul className="-mb-px flex gap-1">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
              className={cn(
                'inline-flex h-control-sm items-center border-b-2 px-3 text-sm font-medium',
                tab.key === current ? 'border-brand-600 text-brand-600' : 'border-transparent text-ink-500 hover:text-ink-900',
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
