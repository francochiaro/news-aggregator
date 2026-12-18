import { SearchIcon } from '@/components/ui/icons';
import type { NewsletterFacet } from './types';

export type Scope = 'report' | 'all';

interface ArticleFiltersProps {
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  reportAvailable: boolean;
  query: string;
  onQueryChange: (value: string) => void;
  newsletters: NewsletterFacet[];
  newsletter: string | null;
  onNewsletterChange: (value: string | null) => void;
}

function chipClasses(active: boolean): string {
  return `inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm whitespace-nowrap transition-colors sm:h-9 ${
    active ? 'border-transparent bg-fg font-medium text-canvas' : 'border-border bg-surface text-fg-2 hover:border-border-strong hover:text-fg'
  }`;
}

export default function ArticleFilters({
  scope,
  onScopeChange,
  reportAvailable,
  query,
  onQueryChange,
  newsletters,
  newsletter,
  onNewsletterChange,
}: ArticleFiltersProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        {reportAvailable && (
          <div role="group" aria-label="Article scope" className="inline-flex shrink-0 rounded-lg border border-border bg-subtle p-0.5">
            {(['report', 'all'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={scope === value}
                onClick={() => onScopeChange(value)}
                className={`h-10 flex-1 rounded-md px-3.5 text-sm transition-colors sm:h-9 sm:flex-none ${
                  scope === value ? 'bg-surface font-medium text-fg shadow-sm' : 'text-muted hover:text-fg'
                }`}
              >
                {value === 'report' ? 'Current report' : 'Last 24 hours'}
              </button>
            ))}
          </div>
        )}

        <div className="relative min-w-0 flex-1">
          <label htmlFor="article-search" className="sr-only">
            Search articles
          </label>
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <input
            id="article-search"
            type="search"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Search titles and summaries"
            autoComplete="off"
            spellCheck={false}
            className="h-11 w-full rounded-lg border border-border-strong bg-surface pr-3 pl-9 text-sm text-fg placeholder:text-muted hover:border-muted focus-visible:border-accent sm:h-10"
          />
        </div>
      </div>

      {newsletters.length > 0 && (
        <div role="group" aria-label="Filter by newsletter" className="flex flex-wrap gap-2">
          <button type="button" aria-pressed={newsletter === null} onClick={() => onNewsletterChange(null)} className={chipClasses(newsletter === null)}>
            All newsletters
          </button>
          {newsletters.map((facet) => (
            <button
              key={facet.name}
              type="button"
              aria-pressed={newsletter === facet.name}
              onClick={() => onNewsletterChange(newsletter === facet.name ? null : facet.name)}
              className={chipClasses(newsletter === facet.name)}
            >
              {facet.name}
              <span className={`text-xs tabular-nums ${newsletter === facet.name ? 'text-canvas/70' : 'text-muted'}`}>
                {facet.count.toLocaleString('en-US')}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
