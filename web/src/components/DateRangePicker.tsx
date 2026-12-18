'use client';

import { useState } from 'react';
import Button from '@/components/ui/Button';

interface DateRangePickerProps {
  onGenerate: (startDate: string, endDate: string) => void;
  onCancel: () => void;
  disabled?: boolean;
}

const inputClasses =
  'h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-sm text-fg tabular-nums transition-colors ' +
  'hover:border-muted focus-visible:border-accent focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent/30 ' +
  'disabled:opacity-50 sm:h-10 sm:w-44';

function isoDateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
}

export default function DateRangePicker({ onGenerate, onCancel, disabled }: DateRangePickerProps) {
  const [today] = useState(() => isoDateDaysAgo(0));
  const [startDate, setStartDate] = useState(() => isoDateDaysAgo(7));
  const [endDate, setEndDate] = useState(() => isoDateDaysAgo(0));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerate(startDate, endDate);
  };

  return (
    <section aria-labelledby="custom-range-title" className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <h2 id="custom-range-title" className="text-[15px] font-semibold text-fg">
        Custom date range
      </h2>
      <p className="mt-1 text-sm text-muted">Generate a report for any window of newsletter dates.</p>

      <form onSubmit={handleSubmit} className="mt-4 flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
        <div className="grid grid-cols-2 gap-3 sm:flex sm:gap-4">
          <div>
            <label htmlFor="startDate" className="mb-1.5 block text-sm font-medium text-fg-2">
              Start date
            </label>
            <input
              type="date"
              id="startDate"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              max={endDate}
              className={inputClasses}
              disabled={disabled}
            />
          </div>
          <div>
            <label htmlFor="endDate" className="mb-1.5 block text-sm font-medium text-fg-2">
              End date
            </label>
            <input
              type="date"
              id="endDate"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              min={startDate}
              max={today}
              className={inputClasses}
              disabled={disabled}
            />
          </div>
        </div>

        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={disabled}>
            Generate
          </Button>
          <Button variant="ghost" onClick={onCancel} disabled={disabled}>
            Cancel
          </Button>
        </div>
      </form>
    </section>
  );
}
