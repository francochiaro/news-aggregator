import type { ReportArea } from '@/lib/ai/report-types';

export interface AggregationRecord {
  id: number;
  start_date: string;
  end_date: string;
  summary: string;
  insights: string | null;
  created_at: string;
}

export interface AggregationSummary {
  id: number;
  start_date: string;
  end_date: string;
  created_at: string;
  version: 0 | 1 | 2;
}

export interface ReportArticle {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  newsletter_date: string;
  newsletter?: string | null;
  reading_time?: string | null;
}

export const AREA_LABELS: Record<ReportArea, string> = {
  market: 'Market',
  tech: 'Tech',
  industry: 'Industry',
  policy: 'Policy',
};

export const AREA_DOT: Record<ReportArea, string> = {
  market: 'bg-area-market',
  tech: 'bg-area-tech',
  industry: 'bg-area-industry',
  policy: 'bg-area-policy',
};
