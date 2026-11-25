import { ChevronDown, TriangleAlert } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Container } from '@/components/ui/container';
import { formatDate } from '@/lib/format';
import type { LegalBlock, LegalDocument, LegalSection } from '../types';

const TITLE_ID = 'legal-title';

/**
 * The layout shared by every legal document: the title and effective date, a table of
 * contents and the numbered sections. Each document stands alone at its own route; the
 * footer is what links them to each other.
 *
 * Entirely server-rendered, with no client JavaScript. The contents are plain fragment
 * links, so jumping to a section, sharing a link to one and the browser's back button
 * all work natively; on a phone they fold into a `<details>` rather than a scripted
 * disclosure.
 */
export function LegalPage({ doc }: { doc: LegalDocument }) {
  return (
    <Container as="article" aria-labelledby={TITLE_ID} className="py-section-lg">
      <header className="max-w-3xl">
        <h1 id={TITLE_ID} className="font-display text-h1 font-extrabold text-ink-900">
          {doc.title}
        </h1>
        <p className="mt-4 text-body text-ink-500">{doc.summary}</p>
        <p className="mt-3 text-meta text-ink-500">
          Last updated <time dateTime={doc.lastUpdated}>{formatDate(doc.lastUpdated)}</time>
        </p>
      </header>

      {doc.draft ? <DraftNotice /> : null}

      {/* `items-start` keeps the contents column from stretching to the article's
          height, which is what lets it stick while the sections scroll past. */}
      <div className="mt-block grid items-start gap-block lg:grid-cols-[16rem_minmax(0,1fr)]">
        <Contents sections={doc.sections} />

        <Card className="divide-y divide-border-subtle px-card">
          {doc.sections.map((section, index) => (
            <section key={section.id} aria-labelledby={section.id} className="py-card">
              {/* The sticky header would otherwise cover a heading reached by its
                  fragment link. */}
              <h2 id={section.id} className="scroll-mt-header text-h5 font-bold text-ink-900">
                <span className="mr-2 text-brand-600 tabular-nums">{index + 1}.</span>
                {section.title}
              </h2>
              <div className="mt-3 space-y-3 text-body text-ink-600">
                {section.body.map((block, blockIndex) => (
                  <Block key={blockIndex} block={block} />
                ))}
              </div>
            </section>
          ))}
        </Card>
      </div>
    </Container>
  );
}

/**
 * Shown while the copy is placeholder text. A note rather than an alert: it is static
 * context for the whole page, not a change a screen reader should interrupt for.
 */
function DraftNotice() {
  return (
    <p
      role="note"
      className="mt-block flex max-w-3xl gap-3 rounded-card border border-warning-500/30 bg-warning-soft p-card text-body text-ink-700"
    >
      <TriangleAlert aria-hidden className="mt-0.5 size-5 shrink-0 text-warning-500" />
      <span>
        <strong className="font-semibold text-ink-900">Sample text.</strong> This page holds placeholder
        content for design and review. It has not been approved by counsel and is not a binding policy.
      </span>
    </p>
  );
}

/**
 * Two renderings of one list. A phone gets a collapsed `<details>` above the sections,
 * so a dozen links do not push the first paragraph off the screen; a wide screen gets a
 * sticky sidebar. Only one is ever displayed, and `display: none` takes the other out
 * of the accessibility tree, so a screen reader meets a single navigation landmark.
 */
function Contents({ sections }: { sections: readonly LegalSection[] }) {
  const list = (
    <ol className="space-y-0.5">
      {sections.map((section, index) => (
        <li key={section.id}>
          <a
            href={`#${section.id}`}
            className="flex min-h-control-sm items-center gap-2 rounded-lg px-3 text-meta text-ink-600 transition-colors hover:bg-card-well hover:text-ink-900"
          >
            <span className="w-5 shrink-0 text-ink-400 tabular-nums">{index + 1}.</span>
            {section.title}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <details className="group rounded-card border border-border-subtle bg-surface shadow-card lg:hidden">
        <summary className="flex min-h-control cursor-pointer list-none items-center justify-between gap-3 px-card text-body font-semibold text-ink-900 [&::-webkit-details-marker]:hidden">
          On this page
          <ChevronDown aria-hidden className="size-4 text-ink-500 transition-transform group-open:rotate-180" />
        </summary>
        <nav aria-label="On this page" className="px-2 pb-3">
          {list}
        </nav>
      </details>

      <nav
        aria-label="On this page"
        className="hidden lg:sticky lg:top-[calc(var(--spacing-header)_+_var(--spacing-gap))] lg:block lg:max-h-[calc(100dvh_-_var(--spacing-header)_-_2_*_var(--spacing-gap))] lg:overflow-y-auto"
      >
        <p className="mb-2 px-3 text-meta font-semibold tracking-wide text-ink-500 uppercase">On this page</p>
        {list}
      </nav>
    </>
  );
}

function Block({ block }: { block: LegalBlock }) {
  if (typeof block === 'string') return <p>{withEmailLinks(block)}</p>;

  return (
    <ul className="list-disc space-y-2 pl-5 marker:text-ink-300">
      {block.items.map((item) => (
        <li key={item}>{withEmailLinks(item)}</li>
      ))}
    </ul>
  );
}

const EMAIL = /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/;

/**
 * Turns email addresses in the copy into `mailto:` links, so the content stays plain
 * strings instead of carrying markup. `split` with a capture group keeps the matches,
 * at every odd index.
 */
function withEmailLinks(text: string) {
  return text.split(EMAIL).map((part, index) =>
    index % 2 === 1 ? (
      <a key={index} href={`mailto:${part}`} className="font-medium text-brand-600 hover:underline">
        {part}
      </a>
    ) : (
      part
    ),
  );
}
