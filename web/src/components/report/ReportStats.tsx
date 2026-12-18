import Link from 'next/link';
import type { ReportStats as Stats } from '@/lib/ai/report-types';
import { ArrowRightIcon } from '@/components/ui/icons';

export default function ReportStats({ stats }: { stats: Stats }) {
  const items: { label: string; value: string | number }[] = [
    { label: 'Articles in', value: stats.articlesIn },
    { label: 'Junk filtered', value: stats.junkFiltered },
    { label: 'Scraped', value: stats.scraped },
    { label: 'Stories', value: stats.stories },
    { label: 'Model', value: stats.model },
  ];

  return (
    <footer className="mt-14 border-t border-border pt-6" aria-label="Report statistics">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:flex sm:flex-wrap" data-testid="report-stats">
          {items.map((item) => (
            <div key={item.label} className="min-w-0">
              <dt className="text-xs text-muted">{item.label}</dt>
              <dd className="mt-0.5 truncate text-sm font-medium text-fg tabular-nums">
                {typeof item.value === 'number' ? item.value.toLocaleString('en-US') : item.value}
              </dd>
            </div>
          ))}
        </dl>
        <Link
          href="/articles"
          className="inline-flex h-10 items-center gap-1.5 self-start rounded-lg text-sm font-medium text-accent hover:text-accent-hover sm:self-auto"
        >
          Browse this week&apos;s articles
          <ArrowRightIcon className="size-4" />
        </Link>
      </div>
      <p className="mt-6 text-xs text-muted">Articles and reports are deleted from this Mac after 24 hours.</p>
    </footer>
  );
}
