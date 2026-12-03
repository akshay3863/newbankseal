import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';

/**
 * A table that scrolls inside its card when it is wider than the screen. The scroll area
 * is focusable so it can be moved with the keyboard.
 */
export function DataTable({
  label,
  columns,
  empty,
  children,
}: {
  label: string;
  columns: readonly string[];
  empty: string;
  children: ReactNode[];
}) {
  if (children.length === 0) return <Card className="p-card text-center text-sm text-ink-500">{empty}</Card>;

  return (
    <Card className="overflow-hidden">
      <div className="overflow-x-auto" role="region" aria-label={label} tabIndex={0}>
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border-subtle bg-ink-50 text-xs text-ink-500">
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className="px-4 py-3 font-medium whitespace-nowrap">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle [&_td]:px-4 [&_td]:py-3 [&_td]:align-top">{children}</tbody>
        </table>
      </div>
    </Card>
  );
}
