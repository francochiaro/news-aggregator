'use client';

import { useId, useState } from 'react';
import { ChevronDownIcon } from '@/components/ui/icons';

interface InsightCardProps {
  title: string;
  summary: string;
  children: React.ReactNode;
  defaultExpanded?: boolean;
}

export default function InsightCard({ title, summary, children, defaultExpanded = false }: InsightCardProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const id = useId();
  const buttonId = `${id}-trigger`;
  const panelId = `${id}-panel`;

  return (
    <div className="rounded-xl border border-border bg-surface" data-testid="insight-card">
      <h3>
        <button
          id={buttonId}
          type="button"
          aria-expanded={isExpanded}
          aria-controls={panelId}
          onClick={() => setIsExpanded((open) => !open)}
          className="flex w-full items-start justify-between gap-3 rounded-xl p-4 text-left transition-colors hover:bg-subtle/60 sm:px-5"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[15px] font-semibold text-fg">{title}</span>
            {!isExpanded && summary && (
              <span className="mt-1 line-clamp-2 block text-sm leading-relaxed text-fg-2">{summary}</span>
            )}
          </span>
          <ChevronDownIcon
            className={`mt-0.5 size-4 shrink-0 text-muted transition-transform duration-200 ${isExpanded ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>

      <div
        id={panelId}
        role="region"
        aria-labelledby={buttonId}
        inert={!isExpanded}
        className={`grid transition-[grid-template-rows,visibility] duration-200 ease-out ${
          isExpanded ? 'visible grid-rows-[1fr]' : 'invisible grid-rows-[0fr]'
        }`}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-border px-4 pt-3 pb-4 sm:px-5">{children}</div>
        </div>
      </div>
    </div>
  );
}
