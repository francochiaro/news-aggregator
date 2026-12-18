'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ArticleFilters, { type Scope } from '@/components/articles/ArticleFilters';
import ArticleRow from '@/components/articles/ArticleRow';
import type { ListArticle, NewsletterFacet } from '@/components/articles/types';
import type { AggregationSummary } from '@/components/report/types';
import Alert from '@/components/ui/Alert';
import Button from '@/components/ui/Button';
import Skeleton from '@/components/ui/Skeleton';
import Spinner from '@/components/ui/Spinner';
import { formatDayHeading, formatRange } from '@/lib/format';

const PAGE_SIZE = 50;
const SEARCH_DEBOUNCE_MS = 300;

interface Filters {
  scope: Scope;
  reportId: number | null;
  query: string;
  newsletter: string | null;
}

function buildUrl(filters: Filters, offset: number, withFacets: boolean): string {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(offset), lean: '1' });
  if (filters.scope === 'report' && filters.reportId !== null) params.set('aggregationId', String(filters.reportId));
  if (filters.query) params.set('q', filters.query);
  if (filters.newsletter) params.set('newsletter', filters.newsletter);
  if (withFacets) params.set('facets', '1');
  return `/api/articles?${params.toString()}`;
}

function groupByDay(articles: ListArticle[]): { date: string; items: ListArticle[] }[] {
  const groups: { date: string; items: ListArticle[] }[] = [];
  for (const article of articles) {
    const last = groups[groups.length - 1];
    if (last && last.date === article.newsletter_date) last.items.push(article);
    else groups.push({ date: article.newsletter_date, items: [article] });
  }
  return groups;
}

function ArticleListSkeleton() {
  return (
    <div aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: 6 }).map((_, i) => (
        <div key={i} className="space-y-2 py-4">
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-5/6" />
          <Skeleton className="h-3 w-32" />
        </div>
      ))}
    </div>
  );
}

export default function ArticlesPage() {
  const [report, setReport] = useState<AggregationSummary | null>(null);
  const [reportsLoaded, setReportsLoaded] = useState(false);
  const [scope, setScope] = useState<Scope>('report');
  const [queryInput, setQueryInput] = useState('');
  const [query, setQuery] = useState('');
  const [newsletter, setNewsletter] = useState<string | null>(null);

  const [articles, setArticles] = useState<ListArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [newsletters, setNewsletters] = useState<NewsletterFacet[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadingMore, setLoadingMore] = useState(false);
  const [pendingFeedback, setPendingFeedback] = useState<Set<number>>(() => new Set());
  const requestRef = useRef(0);

  const effectiveScope: Scope = report ? scope : 'all';
  const filters = useMemo<Filters>(
    () => ({ scope: effectiveScope, reportId: report?.id ?? null, query, newsletter }),
    [effectiveScope, report, query, newsletter],
  );

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/aggregations');
        const data = res.ok ? await res.json() : { aggregations: [] };
        setReport(data.aggregations?.[0] ?? null);
      } catch (err) {
        console.error(err);
      } finally {
        setReportsLoaded(true);
      }
    })();
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setQuery(queryInput.trim()), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [queryInput]);

  const loadFirstPage = useCallback(async (current: Filters) => {
    const requestId = ++requestRef.current;
    setStatus('loading');
    try {
      const res = await fetch(buildUrl(current, 0, true));
      const data = await res.json();
      if (requestId !== requestRef.current) return;
      if (!res.ok) throw new Error(data.error || 'Failed to load articles');
      setArticles(data.articles ?? []);
      setTotal(data.total ?? 0);
      setNewsletters(data.newsletters ?? []);
      setStatus('ready');
    } catch (err) {
      if (requestId !== requestRef.current) return;
      console.error(err);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    if (!reportsLoaded) return;
    void loadFirstPage(filters);
  }, [reportsLoaded, filters, loadFirstPage]);

  const loadMore = async () => {
    const requestId = requestRef.current;
    setLoadingMore(true);
    try {
      const res = await fetch(buildUrl(filters, articles.length, false));
      const data = await res.json();
      if (requestId !== requestRef.current) return;
      if (!res.ok) throw new Error(data.error || 'Failed to load articles');
      const seen = new Set(articles.map((a) => a.id));
      setArticles((prev) => [...prev, ...(data.articles as ListArticle[]).filter((a) => !seen.has(a.id))]);
      setTotal(data.total ?? total);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleFeedback = async (articleId: number, isRelevant: boolean) => {
    const previous = articles.find((a) => a.id === articleId)?.feedback ?? null;
    const setFeedback = (feedback: ListArticle['feedback']) =>
      setArticles((prev) => prev.map((a) => (a.id === articleId ? { ...a, feedback } : a)));

    setPendingFeedback((prev) => new Set(prev).add(articleId));
    setFeedback({ isRelevant });
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ articleId, isRelevant }),
      });
      if (!res.ok) throw new Error(`Feedback request failed with ${res.status}`);
    } catch (err) {
      setFeedback(previous);
      console.error('Failed to save feedback:', err);
    } finally {
      setPendingFeedback((prev) => {
        const next = new Set(prev);
        next.delete(articleId);
        return next;
      });
    }
  };

  const clearFilters = () => {
    setQueryInput('');
    setQuery('');
    setNewsletter(null);
  };

  const groups = useMemo(() => groupByDay(articles), [articles]);
  const remaining = Math.max(total - articles.length, 0);
  const scopeLabel =
    effectiveScope === 'report' && report ? `From the ${formatRange(report.start_date, report.end_date)} report` : 'Everything from the last 24 hours';

  return (
    <div className="mx-auto max-w-3xl">
      <header className="mb-6">
        <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Articles</h1>
        <p className="mt-2 text-sm text-muted tabular-nums" aria-live="polite">
          {scopeLabel}
          {status === 'ready' && (
            <>
              <span aria-hidden="true"> · </span>
              {total.toLocaleString('en-US')} {total === 1 ? 'article' : 'articles'}
            </>
          )}
        </p>
      </header>

      <ArticleFilters
        scope={effectiveScope}
        onScopeChange={setScope}
        reportAvailable={report !== null}
        query={queryInput}
        onQueryChange={setQueryInput}
        newsletters={newsletters}
        newsletter={newsletter}
        onNewsletterChange={setNewsletter}
      />

      <div className="mt-6" aria-busy={status === 'loading'}>
        {status === 'error' ? (
          <Alert
            tone="error"
            action={
              <Button size="sm" onClick={() => void loadFirstPage(filters)}>
                Retry
              </Button>
            }
          >
            Failed to load articles
          </Alert>
        ) : status === 'loading' ? (
          <>
            <span className="sr-only" role="status">
              Loading articles
            </span>
            <ArticleListSkeleton />
          </>
        ) : articles.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
            {query || newsletter ? (
              <>
                <h2 className="text-lg font-semibold text-fg">No matching articles</h2>
                <p className="mx-auto mt-1.5 max-w-sm text-sm text-fg-2">Try a different search or newsletter.</p>
                <Button className="mt-5" onClick={clearFilters}>
                  Clear filters
                </Button>
              </>
            ) : (
              <>
                <h2 className="text-lg font-semibold text-fg">No articles yet</h2>
                <p className="mx-auto mt-1.5 max-w-sm text-sm text-fg-2">
                  Generate an aggregation to fetch articles from your newsletters.
                </p>
              </>
            )}
          </div>
        ) : (
          <>
            <div data-testid="article-list">
              {groups.map((group) => (
                <section key={group.date} aria-labelledby={`day-${group.date}`}>
                  <h2
                    id={`day-${group.date}`}
                    className="sticky top-14 z-10 -mx-4 border-b border-border bg-canvas/90 px-4 py-2.5 text-xs font-semibold tracking-wide text-muted uppercase backdrop-blur-md sm:mx-0 sm:px-0"
                  >
                    {formatDayHeading(group.date)}
                  </h2>
                  <ul className="divide-y divide-border">
                    {group.items.map((article) => (
                      <li key={article.id}>
                        <ArticleRow
                          article={article}
                          pending={pendingFeedback.has(article.id)}
                          onFeedback={handleFeedback}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>

            <div className="mt-6 flex flex-col items-center gap-3 border-t border-border pt-6">
              <p className="text-sm text-muted tabular-nums" role="status" data-testid="article-count">
                Showing {articles.length.toLocaleString('en-US')} of {total.toLocaleString('en-US')}
              </p>
              {remaining > 0 && (
                <Button onClick={loadMore} disabled={loadingMore}>
                  {loadingMore && <Spinner className="size-3.5" />}
                  {loadingMore ? 'Loading...' : `Load ${Math.min(PAGE_SIZE, remaining)} more`}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
