'use client';

import Image from 'next/image';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import type { ListingImageItem } from '@/domain/listing';
import { cn } from '@/lib/cn';

/**
 * Photo gallery: one lead image, with up to three more stacked in a column beside it.
 *
 * The layout follows the number of photographs rather than padding empty boxes:
 *   1 → the lead alone, full width
 *   2 → lead + one tile the lead's height
 *   3 → lead + two stacked tiles
 *   4 → lead + three stacked tiles
 *   5+ → as 4, with the last tile turned into "+N more"
 * On a phone the side tiles drop below the lead as a single row.
 *
 * Every photograph opens the slider at itself, so "+N more" is only a shortcut and no
 * photograph is reachable solely through it.
 */
const SIDE_SLOTS = 3;

export function ListingGallery({ images, title }: { images: ListingImageItem[]; title: string }) {
  const [openAt, setOpenAt] = useState<number | null>(null);

  if (images.length === 0) {
    return <div className="h-64 w-full rounded-card bg-ink-100 sm:h-80" aria-hidden="true" />;
  }

  const [lead, ...rest] = images;
  if (!lead) return null;

  const side = rest.slice(0, SIDE_SLOTS);
  // Photographs the tiles do not show. The last tile itself is counted too, because the
  // overlay hides it.
  const hidden = images.length - 1 - side.length;

  return (
    <section
      aria-label={`Photographs of ${title}`}
      className={cn('grid gap-3', side.length > 0 && 'lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]')}
    >
      <button
        type="button"
        onClick={() => setOpenAt(0)}
        aria-label={`Open photograph 1 of ${images.length}`}
        className="group relative h-64 overflow-hidden rounded-card bg-ink-100 sm:h-80 lg:h-[21.5rem]"
      >
        <Image
          src={lead.url}
          alt={lead.alt}
          fill
          priority
          sizes={side.length > 0 ? '(min-width: 1024px) 700px, 100vw' : '(min-width: 1280px) 1200px, 100vw'}
          className="object-cover transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <span
          aria-hidden="true"
          className="absolute right-3 bottom-3 inline-flex size-control items-center justify-center rounded-full bg-white/90 text-ink-700 shadow-card backdrop-blur transition-colors group-hover:bg-white"
        >
          <Expand className="size-4" />
        </span>
      </button>

      {side.length > 0 ? (
        <div
          className={cn(
            'grid gap-3 lg:h-[21.5rem] lg:grid-cols-1',
            side.length === 1 && 'grid-cols-1',
            side.length === 2 && 'grid-cols-2 lg:grid-rows-2',
            side.length === 3 && 'grid-cols-3 lg:grid-rows-3',
          )}
        >
          {side.map((image, index) => {
            const position = index + 1;
            const showOverlay = index === side.length - 1 && hidden > 0;

            return (
              <button
                key={`${image.url}-${position}`}
                type="button"
                onClick={() => setOpenAt(position)}
                aria-label={
                  showOverlay
                    ? `See all ${images.length} photographs`
                    : `Open photograph ${position + 1} of ${images.length}`
                }
                className="group relative h-24 overflow-hidden rounded-card bg-ink-100 sm:h-32 lg:h-auto"
              >
                <Image
                  src={image.url}
                  alt={showOverlay ? '' : image.alt}
                  fill
                  sizes="(min-width: 1024px) 400px, 33vw"
                  className="object-cover transition-transform duration-300 group-hover:scale-[1.04]"
                />
                {showOverlay ? (
                  <span className="absolute inset-0 flex flex-col items-center justify-center bg-ink-950/60 text-white transition-colors group-hover:bg-ink-950/70">
                    <span className="font-display text-h5 font-bold">+{hidden + 1}</span>
                    <span className="text-meta font-medium">See more</span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <GallerySlider images={images} title={title} openAt={openAt} onClose={() => setOpenAt(null)} />
    </section>
  );
}

/**
 * Full-screen slider on a native modal `<dialog>`: the browser supplies the top layer,
 * the focus trap, `inert` on the page behind and Escape to close. Slides are a
 * scroll-snap track, so swiping on a phone is the platform's own gesture; the buttons
 * and arrow keys only scroll that same track.
 */
function GallerySlider({
  images,
  title,
  openAt,
  onClose,
}: {
  images: ListingImageItem[];
  title: string;
  openAt: number | null;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  const goTo = useCallback(
    (index: number, behavior: ScrollBehavior = 'smooth') => {
      const track = trackRef.current;
      if (!track) return;
      const target = Math.max(0, Math.min(images.length - 1, index));
      track.scrollTo({ left: target * track.clientWidth, behavior });
      setCurrent(target);
    },
    [images.length],
  );

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (openAt === null) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    // A modal dialog does not stop the page behind it scrolling.
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    // The track has no width until the dialog is shown.
    goTo(openAt, 'instant');
    return () => {
      root.style.overflow = previous;
    };
  }, [openAt, goTo]);

  // Keep the active thumbnail in view as the slides move.
  useEffect(() => {
    const thumb = thumbsRef.current?.children[current];
    if (thumb instanceof HTMLElement) thumb.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [current]);

  function onScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    setCurrent(Math.round(track.scrollLeft / track.clientWidth));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      goTo(current + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      goTo(current - 1);
    }
  }

  const many = images.length > 1;

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Photographs of ${title}`}
      onClose={onClose}
      onKeyDown={onKeyDown}
      className="m-0 h-dvh max-h-none w-screen max-w-none bg-ink-950 p-0 text-white backdrop:bg-ink-950/90 open:flex open:flex-col"
    >
      <div className="flex items-center justify-between gap-4 px-gutter py-3">
        <p className="text-meta text-white/80" aria-live="polite" aria-atomic="true">
          {current + 1} / {images.length}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close photographs"
          className="inline-flex size-control items-center justify-center rounded-full bg-white/10 transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white"
        >
          <X className="size-5" />
        </button>
      </div>

      <div className="relative min-h-0 flex-1">
        <div
          ref={trackRef}
          onScroll={onScroll}
          className="no-scrollbar flex h-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        >
          {images.map((image, index) => (
            <figure
              key={`${image.url}-${index}`}
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${images.length}`}
              className="relative h-full w-full shrink-0 snap-center snap-always"
            >
              {openAt !== null ? (
                <Image
                  src={image.url}
                  alt={image.alt}
                  fill
                  sizes="100vw"
                  // The first slides likely to be seen load at once; the rest as they near.
                  loading={Math.abs(index - (openAt ?? 0)) <= 1 ? 'eager' : 'lazy'}
                  className="object-contain"
                />
              ) : null}
            </figure>
          ))}
        </div>

        {many ? (
          <>
            <button
              type="button"
              onClick={() => goTo(current - 1)}
              disabled={current === 0}
              aria-label="Previous photograph"
              className="absolute top-1/2 left-3 hidden size-control-lg -translate-y-1/2 items-center justify-center rounded-full bg-white/10 backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30 sm:inline-flex"
            >
              <ChevronLeft className="size-6" />
            </button>
            <button
              type="button"
              onClick={() => goTo(current + 1)}
              disabled={current === images.length - 1}
              aria-label="Next photograph"
              className="absolute top-1/2 right-3 hidden size-control-lg -translate-y-1/2 items-center justify-center rounded-full bg-white/10 backdrop-blur transition-colors hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-white disabled:opacity-30 sm:inline-flex"
            >
              <ChevronRight className="size-6" />
            </button>
          </>
        ) : null}
      </div>

      {many ? (
        <div ref={thumbsRef} className="no-scrollbar flex gap-2 overflow-x-auto px-gutter py-3">
          {images.map((image, index) => (
            <button
              key={`${image.url}-${index}`}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`Show photograph ${index + 1}`}
              aria-current={index === current || undefined}
              className={cn(
                'relative h-14 w-20 shrink-0 overflow-hidden rounded-md opacity-50 ring-2 ring-transparent transition hover:opacity-80 focus-visible:outline-2 focus-visible:outline-white',
                index === current && 'opacity-100 ring-white',
              )}
            >
              {openAt !== null ? (
                <Image src={image.url} alt="" fill sizes="80px" className="object-cover" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </dialog>
  );
}
