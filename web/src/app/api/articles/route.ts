import { NextRequest, NextResponse } from 'next/server';
import {
  Article,
  countArticles,
  getAllArticles,
  getArticlesForAggregation,
  getFeedbackByArticleId,
  getNewsletterCounts,
  queryArticles,
  type ArticleQuery,
} from '@/lib/db';

const QUERY_PARAMS = ['limit', 'offset', 'q', 'newsletter', 'includeJunk', 'lean', 'facets'];
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function isTruthy(value: string | null): boolean {
  return value === '1' || value === 'true';
}

function parseQuery(searchParams: URLSearchParams): ArticleQuery {
  const aggregationId = searchParams.get('aggregationId');
  const q = searchParams.get('q')?.trim();
  const newsletter = searchParams.get('newsletter')?.trim();
  const query: ArticleQuery = {
    aggregationId: aggregationId ? parseInt(aggregationId) : undefined,
    q: q || undefined,
    newsletter: newsletter || undefined,
    includeJunk: isTruthy(searchParams.get('includeJunk')),
    lean: isTruthy(searchParams.get('lean')),
  };

  if (searchParams.has('limit')) {
    const limit = parseInt(searchParams.get('limit') ?? '');
    const offset = parseInt(searchParams.get('offset') ?? '');
    query.limit = Number.isFinite(limit) ? Math.min(Math.max(limit, 1), MAX_LIMIT) : DEFAULT_LIMIT;
    query.offset = Number.isFinite(offset) ? Math.max(offset, 0) : 0;
  }
  return query;
}

function withFeedback(articles: Article[]) {
  const feedback = getFeedbackByArticleId();
  return articles.map(article => ({
    ...article,
    feedback: feedback.get(article.id) ?? null,
  }));
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;

    if (!QUERY_PARAMS.some(param => searchParams.has(param))) {
      const aggregationId = searchParams.get('aggregationId');
      const articles = aggregationId
        ? getArticlesForAggregation(parseInt(aggregationId))
        : getAllArticles();
      return NextResponse.json({ articles: withFeedback(articles) });
    }

    const query = parseQuery(searchParams);
    if (query.aggregationId !== undefined && !Number.isInteger(query.aggregationId)) {
      return NextResponse.json({ error: 'aggregationId must be an integer' }, { status: 400 });
    }

    const body: {
      articles: ReturnType<typeof withFeedback>;
      total?: number;
      newsletters?: { name: string; count: number }[];
    } = { articles: withFeedback(queryArticles(query)) };

    if (query.limit !== undefined) {
      body.total = countArticles(query);
    }
    if (isTruthy(searchParams.get('facets'))) {
      body.newsletters = getNewsletterCounts(query);
    }

    return NextResponse.json(body);
  } catch (error) {
    console.error('Error fetching articles:', error);
    return NextResponse.json(
      { error: 'Failed to fetch articles' },
      { status: 500 }
    );
  }
}
