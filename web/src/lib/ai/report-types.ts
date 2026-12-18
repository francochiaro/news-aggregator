// Report v2: story-led digest. Safe to import from client components.

export type ReportArea = 'market' | 'tech' | 'industry' | 'policy';

export const REPORT_AREAS: ReportArea[] = ['market', 'tech', 'industry', 'policy'];

export interface ReportSource {
  articleId: number;
  title: string;
  url: string;
  newsletter: string;
  readingTime?: number;
}

export interface TopStory {
  id: string;
  headline: string;
  summary: string;
  whyItMatters: string;
  area: ReportArea;
  sources: ReportSource[];
}

export interface Signal {
  text: string;
  articleIds: number[];
}

export interface WatchItem {
  trend: string;
  evidence: string;
}

export interface ReportStats {
  articlesIn: number;
  junkFiltered: number;
  scraped: number;
  stories: number;
  model: string;
}

export interface ReportV2 {
  version: 2;
  brief: string;
  topStories: TopStory[];
  signals: Record<ReportArea, Signal[]>;
  watchNext: WatchItem[];
  stats: ReportStats;
}

export function parseReportV2(insights: string | null): ReportV2 | null {
  if (!insights) return null;
  try {
    const parsed = JSON.parse(insights);
    if (parsed && typeof parsed === 'object' && parsed.version === 2 && Array.isArray(parsed.topStories)) {
      return parsed as ReportV2;
    }
    return null;
  } catch {
    return null;
  }
}
