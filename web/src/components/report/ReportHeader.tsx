'use client';

import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { CalendarIcon, ChevronDownIcon } from '@/components/ui/icons';
import { formatDay, formatRange } from '@/lib/format';
import type { AggregationRecord, AggregationSummary } from './types';

interface ReportHeaderProps {
  aggregation: AggregationRecord | null;
  reports: AggregationSummary[];
  selectedId: number | null;
  onSelectReport: (id: number) => void;
  generating: boolean;
  datePickerOpen: boolean;
  onToggleDatePicker: () => void;
  onGenerateWeekly: () => void;
  articleCount: number;
}

const VERSION_LABEL: Record<AggregationSummary['version'], string> = { 2: '', 1: ' · classic', 0: ' · classic' };

export default function ReportHeader({
  aggregation,
  reports,
  selectedId,
  onSelectReport,
  generating,
  datePickerOpen,
  onToggleDatePicker,
  onGenerateWeekly,
  articleCount,
}: ReportHeaderProps) {
  const currentId = selectedId ?? aggregation?.id ?? null;

  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <p className="text-xs font-semibold tracking-[0.08em] text-accent uppercase">Weekly report</p>
        <h1 className="mt-1.5 text-3xl font-semibold tracking-tight text-balance text-fg tabular-nums sm:text-4xl">
          {aggregation ? formatRange(aggregation.start_date, aggregation.end_date) : 'Your newsletter digest'}
        </h1>
        {aggregation && (
          <p className="mt-2 text-sm text-muted tabular-nums">
            Generated {formatDay(aggregation.created_at, { weekday: 'short', month: 'short', day: 'numeric' })}
            <span aria-hidden="true"> · </span>
            {articleCount.toLocaleString('en-US')} articles
          </p>
        )}
      </div>

      {aggregation && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          {reports.length > 1 && currentId !== null && (
            <div className="relative">
              <label htmlFor="report-switcher" className="sr-only">
                Choose a report
              </label>
              <select
                id="report-switcher"
                value={currentId}
                onChange={(e) => onSelectReport(Number(e.target.value))}
                className="h-11 w-full appearance-none rounded-lg border border-border-strong bg-surface pr-9 pl-3 text-sm font-medium text-fg tabular-nums transition-colors hover:bg-subtle sm:h-10 sm:w-60"
              >
                {reports.map((report) => (
                  <option key={report.id} value={report.id}>
                    {formatRange(report.start_date, report.end_date)}
                    {VERSION_LABEL[report.version]}
                  </option>
                ))}
              </select>
              <ChevronDownIcon className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button
              variant="secondary"
              onClick={onToggleDatePicker}
              aria-expanded={datePickerOpen}
              aria-controls="custom-range-panel"
            >
              <CalendarIcon className="size-4 text-muted" />
              Custom Range
            </Button>
            <Button variant="primary" onClick={onGenerateWeekly} disabled={generating}>
              {generating && <Spinner className="size-3.5 border-on-accent/40 border-t-on-accent" />}
              {generating ? 'Generating...' : 'Generate Weekly'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
