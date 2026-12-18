export interface ListArticle {
  id: number;
  title: string;
  summary: string;
  source_url: string;
  newsletter_date: string;
  newsletter?: string | null;
  reading_time?: string | null;
  ai_summary?: string | null;
  feedback: { isRelevant: boolean } | null;
}

export interface NewsletterFacet {
  name: string;
  count: number;
}
