import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface AccordionItem {
  /** Stable key, also used as the element id so a single entry can be linked to. */
  id: string;
  title: ReactNode;
  content: ReactNode;
}

/**
 * `sm` is the compact list inside a sidebar card; `md` is a full-width list that is the
 * main content of a page, where the answers are the thing being read.
 */
const SIZES = {
  sm: { summary: 'py-3 text-sm', icon: 'text-lg', content: 'text-xs' },
  md: { summary: 'py-4 text-body', icon: 'text-xl', content: 'text-body' },
} as const;

/**
 * A list of expandable entries — FAQs, mostly.
 *
 * Built on native `<details>`/`<summary>`: it opens and closes without JavaScript, is
 * keyboard operable and correctly announced, and needs no ARIA of our own. A
 * hand-rolled accordion would be more code and less accessible. Chromium also searches
 * closed entries with find-in-page and opens the one a `#id` link points at.
 *
 * The padding sits on the `<summary>` rather than on the `<details>`, so the whole row
 * is the hit area and not just the line of text — that is what gets it to a 44px
 * target on a phone. The answer's negative top margin keeps the gap below the question
 * where it was.
 *
 * Entries open independently. Exclusive behaviour (`<details name>`) was left off on
 * purpose: someone comparing two answers should not have the first one snap shut.
 */
export function Accordion({
  items,
  size = 'md',
  className,
}: {
  items: readonly AccordionItem[];
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const styles = SIZES[size];

  return (
    <div className={cn('divide-y divide-border-subtle', className)}>
      {items.map((item) => (
        <details key={item.id} id={item.id} className="group">
          <summary
            className={cn(
              'flex cursor-pointer items-center justify-between gap-4 font-medium text-ink-900 marker:content-none [&::-webkit-details-marker]:hidden',
              styles.summary,
            )}
          >
            {item.title}
            <span
              aria-hidden="true"
              className={cn(
                'shrink-0 leading-none text-ink-400 transition-transform group-open:rotate-45',
                styles.icon,
              )}
            >
              +
            </span>
          </summary>
          <div className={cn('-mt-1 pr-8 pb-3 leading-relaxed text-ink-600', styles.content)}>{item.content}</div>
        </details>
      ))}
    </div>
  );
}
