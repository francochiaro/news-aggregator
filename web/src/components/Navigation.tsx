'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandMark } from '@/components/ui/icons';

const navItems = [
  { href: '/', label: 'Report' },
  { href: '/articles', label: 'Articles' },
  { href: '/chat', label: 'Chat' },
  { href: '/settings', label: 'Settings' },
];

export default function Navigation() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-canvas/80 backdrop-blur-md supports-[backdrop-filter]:bg-canvas/70">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="-ml-1 flex h-10 items-center gap-2 rounded-lg px-1 text-fg focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="flex size-7 items-center justify-center rounded-lg bg-accent-solid text-on-accent">
            <BrandMark className="size-4" />
          </span>
          <span className="sr-only text-[15px] font-semibold tracking-tight sm:not-sr-only">Newsletter Digest</span>
        </Link>

        <nav aria-label="Primary">
          <ul className="flex items-center gap-0.5 sm:gap-1">
            {navItems.map((item) => {
              const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex h-10 items-center rounded-lg px-2.5 text-sm transition-colors sm:px-3 ${
                      isActive
                        ? 'bg-accent-soft font-semibold text-accent'
                        : 'font-medium text-fg-2 hover:bg-subtle hover:text-fg'
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </header>
  );
}
