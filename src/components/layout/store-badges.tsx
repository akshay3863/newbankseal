import { AppleGlyph, GooglePlayGlyph } from '@/components/ui/store-glyphs';
import { cn } from '@/lib/cn';

/**
 * "Get it on Google Play" / "Download on the App Store" badges from the footer.
 *
 * The apps are not in the stores yet, so the badges say "Coming soon" and are not links:
 * an `href="#"` that goes nowhere reads as broken. When a store listing goes live, give
 * its badge an `href` and it becomes a link again; drop the label once both have one.
 */
export function StoreBadges({ className }: { className?: string }) {
  return (
    <div className={className}>
      <p className="inline-flex items-center rounded-full bg-white/15 px-3 py-1 text-meta font-semibold text-white">
        Mobile app coming soon
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <StoreBadge
          label="Google Play, coming soon"
          caption="GET IT ON"
          name="Google Play"
          glyph={<GooglePlayGlyph className="h-6 w-auto" />}
        />
        <StoreBadge
          label="App Store, coming soon"
          caption="Download on the"
          name="App Store"
          glyph={<AppleGlyph className="h-6 w-auto text-white" />}
        />
      </div>
    </div>
  );
}

function StoreBadge({
  href,
  label,
  caption,
  name,
  glyph,
}: {
  /** The store listing. Without one the badge is shown but is not a link. */
  href?: string;
  label: string;
  caption: string;
  name: string;
  glyph: React.ReactNode;
}) {
  const content = (
    <>
      {glyph}
      <span className="leading-tight">
        <span className="block text-[0.5rem] tracking-wide text-white uppercase">{caption}</span>
        <span className="block text-body leading-tight font-semibold text-white">{name}</span>
      </span>
    </>
  );
  const shape = 'inline-flex items-center gap-2.5 rounded-lg bg-ink-950 px-3.5 py-2';

  if (!href) {
    return (
      <span role="img" aria-label={label} className={cn(shape, 'cursor-default opacity-80')}>
        {content}
      </span>
    );
  }
  return (
    <a href={href} aria-label={label} className={cn(shape, 'transition-opacity hover:opacity-90')}>
      {content}
    </a>
  );
}
