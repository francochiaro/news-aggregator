import type { ReportSource } from '@/lib/ai/report-types';
import { formatReadingTime } from '@/lib/format';
import { ArrowUpRightIcon } from '@/components/ui/icons';

export default function SourceChip({ source }: { source: ReportSource }) {
  const readingTime = formatReadingTime(source.readingTime);
  const meta = [source.newsletter, readingTime].filter(Boolean).join(' · ');

  return (
    <a
      href={source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={source.title}
      aria-label={`${source.title}${meta ? ` (${meta}${readingTime ? ' read' : ''})` : ''}, opens in a new tab`}
      className="group inline-flex min-h-10 max-w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 py-1.5 text-left text-[13px] leading-snug transition-colors hover:border-border-strong hover:bg-subtle sm:min-h-9"
    >
      <span className="min-w-0 truncate font-medium text-fg group-hover:text-accent">{source.title}</span>
      {meta && <span className="shrink-0 text-muted tabular-nums">{meta}</span>}
      <ArrowUpRightIcon className="size-3.5 shrink-0 text-muted group-hover:text-accent" />
    </a>
  );
}
