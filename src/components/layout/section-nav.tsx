'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BarChart3, Bell, Briefcase, Building2, FileUser, Gavel, Heart, LayoutDashboard, Mail, MapPin, MessageSquare, Newspaper, Search, Settings, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/cn';

/** Defined here because icons are components, which a Server Component cannot pass down. */
const SECTIONS = {
  admin: [
    { href: '/admin', label: 'Overview', icon: LayoutDashboard },
    { href: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
    { href: '/admin/listings', label: 'Listings', icon: Gavel },
    { href: '/admin/banks', label: 'Banks', icon: Building2 },
    { href: '/admin/locations', label: 'Locations', icon: MapPin },
    { href: '/admin/users', label: 'Users', icon: Users },
    { href: '/admin/articles', label: 'Articles', icon: Newspaper },
    { href: '/admin/jobs', label: 'Jobs', icon: Briefcase },
    { href: '/admin/applications', label: 'Applications', icon: FileUser },
    { href: '/admin/messages', label: 'Messages', icon: MessageSquare },
    { href: '/admin/notifications', label: 'Notifications', icon: Mail },
  ],
  account: [
    { href: '/account', label: 'Overview', icon: LayoutDashboard },
    { href: '/account/saved-properties', label: 'Saved properties', icon: Heart },
    { href: '/account/saved-searches', label: 'Saved searches', icon: Search },
    { href: '/account/notifications', label: 'Notifications', icon: Bell },
    { href: '/account/applications', label: 'Job applications', icon: Briefcase },
    { href: '/account/settings', label: 'Settings', icon: Settings },
  ],
} satisfies Record<string, Array<{ href: string; label: string; icon: LucideIcon }>>;

/**
 * A row that scrolls sideways on a phone, a column beside the page from `lg`.
 *
 * From `lg` the column is sticky, so the section's links stay in reach down a long
 * table or form. `self-start` is what lets it stick: as a grid item it would otherwise
 * stretch to the full height of the page beside it, leaving nothing to stick within.
 * Each layout passes its own `lg:top-*`, because what sits above differs — the site's
 * sticky header on account pages, a header that scrolls away on admin pages — and the
 * matching `lg:max-h-*`, so on a short screen the list scrolls inside itself rather
 * than running off the bottom.
 */
export function SectionNav({
  section,
  label,
  className,
}: {
  section: keyof typeof SECTIONS;
  label: string;
  className?: string;
}) {
  const pathname = usePathname();
  const items = SECTIONS[section];
  return (
    <nav
      aria-label={label}
      className={cn(
        'flex gap-1 overflow-x-auto lg:sticky lg:flex-col lg:self-start lg:overflow-y-auto lg:overscroll-contain',
        className,
      )}
    >
      {items.map(({ href, label: text, icon: Icon }) => {
        const active = href === items[0]?.href ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex h-control shrink-0 items-center gap-2.5 rounded-btn px-3.5 text-sm font-medium transition-colors',
              active ? 'bg-brand-50 text-brand-700' : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
            {text}
          </Link>
        );
      })}
    </nav>
  );
}
