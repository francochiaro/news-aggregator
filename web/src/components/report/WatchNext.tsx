import type { WatchItem } from '@/lib/ai/report-types';

export default function WatchNext({ items }: { items: WatchItem[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-muted">Nothing flagged to watch.</p>;
  }

  return (
    <ol className="grid gap-4 md:grid-cols-3">
      {items.map((item, index) => (
        <li key={index} data-testid="watch-item" className="flex flex-col rounded-xl border border-border bg-surface p-4 sm:p-5">
          <span className="text-xs font-semibold text-muted tabular-nums">{String(index + 1).padStart(2, '0')}</span>
          <p className="mt-2 text-[15px] leading-snug font-semibold text-balance text-fg">{item.trend}</p>
          <p className="mt-2 text-sm leading-relaxed text-fg-2">{item.evidence}</p>
        </li>
      ))}
    </ol>
  );
}
