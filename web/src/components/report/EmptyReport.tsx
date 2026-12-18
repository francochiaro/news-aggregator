import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import { BrandMark, CalendarIcon } from '@/components/ui/icons';

interface EmptyReportProps {
  generating: boolean;
  datePickerOpen: boolean;
  onGenerateWeekly: () => void;
  onToggleDatePicker: () => void;
}

export default function EmptyReport({ generating, datePickerOpen, onGenerateWeekly, onToggleDatePicker }: EmptyReportProps) {
  return (
    <section
      aria-labelledby="empty-report-title"
      data-testid="empty-report"
      className="relative overflow-hidden rounded-2xl border border-border bg-surface px-6 py-14 text-center sm:px-10 sm:py-20"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-accent-soft to-transparent opacity-70"
      />
      <div className="relative mx-auto max-w-md">
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-accent-solid text-on-accent shadow-sm">
          <BrandMark className="size-6" />
        </span>
        <h2 id="empty-report-title" className="mt-6 text-2xl font-semibold tracking-tight text-balance text-fg">
          No report in the last 24 hours
        </h2>
        <p className="mt-3 leading-relaxed text-pretty text-fg-2">
          Pull this week&apos;s newsletters from Gmail and get a short, ranked briefing: the top stories, the signals behind
          them and what to watch next.
        </p>
        <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
          <Button variant="primary" onClick={onGenerateWeekly} disabled={generating}>
            {generating && <Spinner className="size-3.5 border-on-accent/40 border-t-on-accent" />}
            {generating ? 'Generating...' : 'Generate Weekly'}
          </Button>
          <Button onClick={onToggleDatePicker} aria-expanded={datePickerOpen} aria-controls="custom-range-panel">
            <CalendarIcon className="size-4 text-muted" />
            Custom Range
          </Button>
        </div>
        <p className="mt-8 text-xs text-muted">
          Generating reads your inbox and takes a few minutes. Articles and reports are deleted from this Mac after 24
          hours.
        </p>
      </div>
    </section>
  );
}
