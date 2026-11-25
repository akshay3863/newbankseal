import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface BreadcrumbItem {
  label: string;
  /** Omit on the last item: it is the current page and is not a link. */
  href?: string;
}

const PILL = 'inline-flex h-control-sm items-center rounded-md bg-ink-100 px-3 font-medium';

/**
 * The trail of grey pills above a page title.
 *
 * An ordered list inside a labelled `nav`, so a screen reader announces it as
 * "Breadcrumb, list, 3 items" and knows its position in the trail. The last item is
 * the current page: it carries `aria-current` and is never a link, since a link to the
 * page you are on is a dead end for a keyboard user.
 *
 * The trail is not emitted as JSON-LD here. Structured data needs absolute URLs and
 * belongs to the page's metadata, so a page that wants a BreadcrumbList builds one from
 * the same items.
 */
export function Breadcrumb({ items, className }: { items: readonly BreadcrumbItem[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="flex flex-wrap items-center gap-1.5 text-xs">
        {items.map((item, index) => {
          const isCurrent = index === items.length - 1;

          return (
            <li key={`${index}-${item.label}`} className="flex items-center gap-1.5">
              {index > 0 ? <ChevronRight aria-hidden="true" className="size-3.5 text-ink-400" /> : null}
              {item.href && !isCurrent ? (
                <Link href={item.href} className={cn(PILL, 'text-ink-600 hover:bg-ink-200')}>
                  {item.label}
                </Link>
              ) : (
                <span aria-current={isCurrent ? 'page' : undefined} className={cn(PILL, 'text-ink-700')}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
