'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import DateRangePicker from '@/components/DateRangePicker';
import ReportHeader from '@/components/report/ReportHeader';
import ReportV2View from '@/components/report/ReportV2View';
import LegacyReport from '@/components/report/LegacyReport';
import { ReportBodySkeleton, ReportHeaderSkeleton } from '@/components/report/ReportSkeleton';
import EmptyReport from '@/components/report/EmptyReport';
import type { AggregationRecord, AggregationSummary, ReportArticle } from '@/components/report/types';
import Alert from '@/components/ui/Alert';
import Button from '@/components/ui/Button';
import Spinner from '@/components/ui/Spinner';
import Toast, { type ToastMessage } from '@/components/ui/Toast';
import { ArrowRightIcon } from '@/components/ui/icons';
import { parseReportV2 } from '@/lib/ai/report-types';

function updateSearchParams(update: (params: URLSearchParams) => void) {
  const params = new URLSearchParams(window.location.search);
  update(params);
  const query = params.toString();
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
}

function readAuthToast(params: URLSearchParams): ToastMessage | null {
  const auth = params.get('auth');
  if (auth === 'success') return { tone: 'success', title: 'Gmail connected', description: 'You can now generate reports from your inbox.' };
  if (auth === 'error') {
    return { tone: 'error', title: 'Could not connect Gmail', description: params.get('message') ?? 'Authentication failed.' };
  }
  return null;
}

export default function SummaryPage() {
  const [aggregation, setAggregation] = useState<AggregationRecord | null>(null);
  const [articles, setArticles] = useState<ReportArticle[]>([]);
  const [reports, setReports] = useState<AggregationSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const requestRef = useRef(0);

  const loadReport = useCallback(async (id: number | null): Promise<void> => {
    const requestId = ++requestRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(id === null ? '/api/aggregation/latest' : `/api/aggregation/latest?id=${id}`);
      const data = await res.json();
      if (requestId !== requestRef.current) return;

      if (res.status === 404 && id !== null) {
        updateSearchParams((p) => p.delete('report'));
        setSelectedId(null);
        await loadReport(null);
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to load aggregation');

      setAggregation(data.aggregation ?? null);
      setArticles(data.articles ?? []);
    } catch (err) {
      if (requestId !== requestRef.current) return;
      setLoadError('Failed to load aggregation');
      console.error(err);
    } finally {
      if (requestId === requestRef.current) {
        setLoading(false);
        setHasLoaded(true);
      }
    }
  }, []);

  const loadReports = useCallback(async () => {
    try {
      const res = await fetch('/api/aggregations');
      if (!res.ok) return;
      const data = await res.json();
      setReports(data.aggregations ?? []);
    } catch (err) {
      console.error(err);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const authToast = readAuthToast(params);
    const requested = Number(params.get('report'));
    const initialId = Number.isInteger(requested) && requested > 0 ? requested : null;

    if (params.has('auth') || params.has('message')) {
      updateSearchParams((p) => {
        p.delete('auth');
        p.delete('message');
      });
    }

    void (async () => {
      if (authToast) setToast(authToast);
      if (initialId !== null) setSelectedId(initialId);
      await Promise.all([loadReport(initialId), loadReports()]);
    })();
  }, [loadReport, loadReports]);

  const refreshAfterGeneration = async () => {
    setSelectedId(null);
    updateSearchParams((p) => p.delete('report'));
    await Promise.all([loadReport(null), loadReports()]);
  };

  const runWeeklyAggregation = async () => {
    try {
      setGenerating(true);
      setError(null);

      const res = await fetch('/api/aggregation/weekly', { method: 'POST' });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate aggregation');
      }

      setAggregation(data.aggregation);
      await refreshAfterGeneration();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate aggregation');
    } finally {
      setGenerating(false);
    }
  };

  const runCustomAggregation = async (startDate: string, endDate: string) => {
    try {
      setGenerating(true);
      setError(null);
      setShowDatePicker(false);

      const res = await fetch('/api/aggregation/custom', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ startDate, endDate }),
      });
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to generate aggregation');
      }

      setAggregation(data.aggregation);
      await refreshAfterGeneration();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate aggregation');
    } finally {
      setGenerating(false);
    }
  };

  const selectReport = (id: number) => {
    setSelectedId(id);
    updateSearchParams((p) => p.set('report', String(id)));
    void loadReport(id);
  };

  const dismissToast = useCallback(() => setToast(null), []);

  const reportV2 = aggregation ? parseReportV2(aggregation.insights) : null;

  return (
    <div>
      {hasLoaded ? (
        <ReportHeader
          aggregation={aggregation}
          reports={reports}
          selectedId={selectedId}
          onSelectReport={selectReport}
          generating={generating}
          datePickerOpen={showDatePicker}
          onToggleDatePicker={() => setShowDatePicker(!showDatePicker)}
          onGenerateWeekly={runWeeklyAggregation}
          articleCount={articles.length}
        />
      ) : (
        <ReportHeaderSkeleton />
      )}

      {(showDatePicker || error || generating) && (
        <div className="mt-6 space-y-3">
          {showDatePicker && (
            <div id="custom-range-panel">
              <DateRangePicker
                onGenerate={runCustomAggregation}
                onCancel={() => setShowDatePicker(false)}
                disabled={generating}
              />
            </div>
          )}

          {error && <Alert tone="error">{error}</Alert>}

          {generating && (
            <Alert tone="info">
              <Spinner className="mt-0.5 size-4" />
              <span>Generating aggregation... This may take a minute.</span>
            </Alert>
          )}
        </div>
      )}

      <div className="mt-8 sm:mt-10" aria-busy={loading}>
        {loadError ? (
          <Alert
            tone="error"
            action={
              <Button size="sm" variant="secondary" onClick={() => void loadReport(selectedId)}>
                Retry
              </Button>
            }
          >
            {loadError}
          </Alert>
        ) : loading ? (
          <>
            <span className="sr-only" role="status">
              Loading report
            </span>
            <ReportBodySkeleton />
          </>
        ) : !aggregation ? (
          <EmptyReport
            generating={generating}
            datePickerOpen={showDatePicker}
            onGenerateWeekly={runWeeklyAggregation}
            onToggleDatePicker={() => setShowDatePicker(!showDatePicker)}
          />
        ) : reportV2 ? (
          <ReportV2View report={reportV2} articles={articles} />
        ) : (
          <>
            <LegacyReport aggregation={aggregation} />
            <footer className="mt-10 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted tabular-nums">{articles.length} articles in this digest</p>
              <Link
                href="/articles"
                className="inline-flex h-10 items-center gap-1.5 self-start text-sm font-medium text-accent hover:text-accent-hover sm:self-auto"
              >
                View all articles
                <ArrowRightIcon className="size-4" />
              </Link>
            </footer>
          </>
        )}
      </div>

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}
