import { NextRequest, NextResponse } from 'next/server';
import { getLatestAggregation, getAggregationById, getArticlesForAggregation } from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const idParam = request.nextUrl.searchParams.get('id');
    const requestedId = idParam === null ? null : Number(idParam);

    if (requestedId !== null && (!Number.isInteger(requestedId) || requestedId <= 0)) {
      return NextResponse.json({ error: 'id must be a positive integer' }, { status: 400 });
    }

    const aggregation = requestedId === null ? getLatestAggregation() : getAggregationById(requestedId);

    if (!aggregation) {
      return NextResponse.json(
        {
          aggregation: null,
          articles: [],
          message:
            requestedId === null
              ? 'No aggregations found. Run your first aggregation to get started.'
              : 'Aggregation not found.',
        },
        { status: requestedId === null ? 200 : 404 }
      );
    }

    const articles = getArticlesForAggregation(aggregation.id);

    return NextResponse.json({
      aggregation,
      articles,
    });
  } catch (error) {
    console.error('Error fetching latest aggregation:', error);
    return NextResponse.json(
      { error: 'Failed to fetch aggregation' },
      { status: 500 }
    );
  }
}
