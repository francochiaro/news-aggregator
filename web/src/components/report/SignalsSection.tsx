'use client';

import { useId, useState } from 'react';
import { REPORT_AREAS, type ReportArea, type Signal } from '@/lib/ai/report-types';
import { formatReadingTime } from '@/lib/format';
import { ArrowUpRightIcon, ChevronDownIcon } from '@/components/ui/icons';
import { AREA_DOT, AREA_LABELS, type ReportArticle } from './types';

interface SignalsSectionProps {
  signals: Partial<Record<ReportArea, Signal[]>>;
  articlesById: Map<number, ReportArticle>;
}

export default function SignalsSection({ signals, articlesById }: SignalsSectionProps) {
  const areas = REPORT_AREAS.filter((area) => (signals[area]?.length ?? 0) > 0);

  if (areas.length === 0) {
    return <p className="text-sm text-muted">No signals in this report.</p>;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {areas.map((area) => (
        <section
          key={area}
          aria-labelledby={`signals-${area}`}
          data-testid="signal-area"
          className="rounded-xl border border-border bg-surface p-4 sm:p-5"
        >
          <h3 id={`signals-${area}`} className="flex items-center gap-2 text-sm font-semibold text-fg">
            <span aria-hidden="true" className={`size-2 rounded-full ${AREA_DOT[area]}`} />
            {AREA_LABELS[area]}
            <span className="font-normal text-muted tabular-nums">{signals[area]!.length}</span>
          </h3>
          <ul className="mt-3 divide-y divide-border">
            {signals[area]!.map((signal, index) => (
              <SignalItem key={index} signal={signal} articlesById={articlesById} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function SignalItem({ signal, articlesById }: { signal: Signal; articlesById: Map<number, ReportArticle> }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sources = signal.articleIds
    .map((id) => articlesById.get(id))
    .filter((article): article is ReportArticle => Boolean(article));
  const count = signal.articleIds.length;
  const label = `${count} source${count === 1 ? '' : 's'}`;

  return (
    <li className="py-3 first:pt-0 last:pb-0">
      <p className="text-sm leading-relaxed text-fg-2">{signal.text}</p>
      {count > 0 &&
        (sources.length > 0 ? (
          <>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => setOpen((v) => !v)}
              className="-ml-2 mt-1 inline-flex h-10 items-center sm:h-8 gap-1 rounded-md px-2 text-xs font-medium text-muted tabular-nums transition-colors hover:bg-subtle hover:text-fg"
            >
              {label}
              <ChevronDownIcon className={`size-3.5 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {open && (
              <ul id={panelId} className="mt-1 space-y-1">
                {sources.map((article) => {
                  const minutes = formatReadingTime(article.reading_time);
                  return (
                    <li key={article.id}>
                      <a
                        href={article.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group flex items-start gap-2 rounded-md py-1 text-[13px] leading-snug text-fg-2 hover:text-accent"
                      >
                        <ArrowUpRightIcon className="mt-0.5 size-3.5 shrink-0 text-muted group-hover:text-accent" />
                        <span className="min-w-0">
                          {article.title}
                          {(article.newsletter || minutes) && (
                            <span className="ml-1.5 text-muted tabular-nums">
                              {[article.newsletter, minutes].filter(Boolean).join(' · ')}
                            </span>
                          )}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <p className="mt-1 text-xs text-muted tabular-nums">{label}</p>
        ))}
    </li>
  );
}
