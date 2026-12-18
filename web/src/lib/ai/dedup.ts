import { Article } from '../db';
import { canonicalizeUrl, decodeTrackingUrl, needsNetworkResolution } from '../parsers/canonicalize';

export interface DedupResult {
  uniqueArticles: Article[];
  duplicateGroups: Article[][];
  totalArticles: number;
  removedCount: number;
}

/**
 * Quick de-duplication using exact URL matching (no API calls)
 */
export function quickDeduplicateByUrl(articles: Article[]): Article[] {
  const seen = new Set<string>();
  const unique: Article[] = [];

  for (const article of articles) {
    // Normalize URL for comparison
    const normalizedUrl = article.source_url
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '')
      .replace(/\?.*$/, '');

    if (!seen.has(normalizedUrl)) {
      seen.add(normalizedUrl);
      unique.push(article);
    }
  }

  return unique;
}

export interface ArticleDedupResult {
  kept: Article[];
  duplicatesOf: Map<number, Article[]>;
  removed: number;
}

export function normalizedTitle(title: string): string {
  return title
    .toLowerCase()
    .replace(/\(\s*\d+\s*(minute|min)\s*read\s*\)/g, '')
    .replace(/\((website|github repo|hugging face repo|[a-z ]*thread)\)/g, '')
    .replace(/&#?\w+;/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

function contentRank(article: Article): number {
  if (article.scrape_status === 'ok') return 3;
  if (article.scrape_status === 'inline') return 2;
  return article.ai_summary ? 1 : 0;
}

/**
 * Collapse articles that point at the same destination (decoded canonical URL) or carry the same
 * normalized title. The copy with the best content is kept; the others are listed per kept id.
 */
export function dedupeArticles(articles: Article[]): ArticleDedupResult {
  const ordered = [...articles].sort((a, b) => contentRank(b) - contentRank(a) || a.id - b.id);
  const ownerByKey = new Map<string, Article>();
  const kept: Article[] = [];
  const duplicatesOf = new Map<number, Article[]>();

  for (const article of ordered) {
    const keys: string[] = [];
    const destination = article.final_url || (article.source_url ? decodeTrackingUrl(article.source_url) : '');
    if (destination && !needsNetworkResolution(destination)) keys.push(`url:${canonicalizeUrl(destination)}`);
    const title = normalizedTitle(article.title);
    if (title.length >= 12) keys.push(`title:${title}`);

    const owner = keys.map(key => ownerByKey.get(key)).find(Boolean);
    if (owner) {
      duplicatesOf.set(owner.id, [...(duplicatesOf.get(owner.id) ?? []), article]);
      for (const key of keys) if (!ownerByKey.has(key)) ownerByKey.set(key, owner);
      continue;
    }
    for (const key of keys) ownerByKey.set(key, article);
    kept.push(article);
  }

  kept.sort((a, b) => b.newsletter_date.localeCompare(a.newsletter_date) || a.id - b.id);
  return { kept, duplicatesOf, removed: articles.length - kept.length };
}
