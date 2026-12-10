import { Card } from '@/components/ui/card';
import { ShareIcon, type ShareIconKey } from '@/components/ui/share-icon';
import { cn } from '@/lib/cn';

/**
 * Share links: a card with one boxed button per network.
 *
 * Each is a plain outbound link to the network's share endpoint with the page URL
 * encoded — no third-party SDK, so no script from those networks runs on our pages and
 * nothing tracks the visitor unless they actually click through.
 *
 * At rest the boxes are neutral so the card stays quiet beside the listing; on hover or
 * keyboard focus each takes its network's colour, which tells the visitor where the
 * click goes before they make it. The hover classes are written out in full per target
 * because Tailwind only generates classes it can find as literal strings.
 */

type ShareTarget = {
  label: string;
  icon: ShareIconKey;
  /** Reported to analytics as the share's `method`. */
  method: string;
  href: (encodedUrl: string) => string;
  tone: string;
};

const SHARE_TARGETS: ReadonlyArray<ShareTarget> = [
  {
    label: 'Share on WhatsApp',
    icon: 'whatsapp',
    method: 'whatsapp',
    href: (u) => `https://wa.me/?text=${u}`,
    tone: 'hover:border-whatsapp hover:bg-whatsapp/10 hover:text-whatsapp focus-visible:text-whatsapp',
  },
  {
    label: 'Share on Facebook',
    icon: 'facebook',
    method: 'facebook',
    href: (u) => `https://www.facebook.com/sharer/sharer.php?u=${u}`,
    tone: 'hover:border-facebook hover:bg-facebook/10 hover:text-facebook focus-visible:text-facebook',
  },
  {
    label: 'Share on X (Twitter)',
    icon: 'twitter',
    method: 'x',
    href: (u) => `https://twitter.com/intent/tweet?url=${u}`,
    tone: 'hover:border-x-brand hover:bg-x-brand/10 hover:text-x-brand focus-visible:text-x-brand',
  },
  {
    label: 'Share by email',
    icon: 'email',
    method: 'email',
    href: (u) => `mailto:?body=${u}`,
    tone: 'hover:border-email hover:bg-email/10 hover:text-email focus-visible:text-email',
  },
];

export function ShareCard({
  url,
  listing,
  headingClassName,
}: {
  url: string;
  /** The listing's slug, when the card shares one, so analytics can say which. */
  listing?: string;
  headingClassName?: string;
}) {
  const encoded = encodeURIComponent(url);

  return (
    <Card className="p-card">
      <h2 className={cn('text-h5 font-bold text-ink-900', headingClassName)}>Share</h2>

      <ul className="mt-4 grid grid-cols-4 gap-3">
        {SHARE_TARGETS.map((target) => (
          <li key={target.icon}>
            <a
              href={target.href(encoded)}
              target="_blank"
              // noopener defeats reverse-tabnabbing; noreferrer stops the Referer leak.
              rel="noopener noreferrer"
              aria-label={target.label}
              title={target.label}
              data-track="share"
              data-track-method={target.method}
              data-track-listing={listing}
              className={cn(
                'flex h-control-lg w-full items-center justify-center rounded-xl border border-border-subtle bg-surface text-glyph transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                target.tone,
              )}
            >
              <ShareIcon icon={target.icon} />
            </a>
          </li>
        ))}
      </ul>
    </Card>
  );
}
