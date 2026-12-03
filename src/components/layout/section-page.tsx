import type { ReactNode } from 'react';

/** Title row and body shared by the admin and account pages. */
export function SectionPage({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <header className="mb-block flex flex-wrap items-start justify-between gap-gap">
        <div className="min-w-0">
          <h1 className="font-display text-h3 font-extrabold text-ink-900">{title}</h1>
          {description ? <div className="mt-1.5 text-sm text-ink-500">{description}</div> : null}
        </div>
        {action}
      </header>
      {children}
    </>
  );
}
