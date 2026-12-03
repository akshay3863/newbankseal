'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Building2, Gavel, LayoutDashboard, MapPin, Users } from 'lucide-react';
import { cn } from '@/lib/cn';

const ITEMS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/listings', label: 'Listings', icon: Gavel },
  { href: '/admin/banks', label: 'Banks', icon: Building2 },
  { href: '/admin/locations', label: 'Locations', icon: MapPin },
  { href: '/admin/users', label: 'Users', icon: Users },
] as const;

/** A row that scrolls sideways on a phone, a column beside the page from `lg`. */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex gap-1 overflow-x-auto lg:flex-col">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = href === '/admin' ? pathname === href : pathname.startsWith(href);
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
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
