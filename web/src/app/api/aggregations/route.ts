import { NextResponse } from 'next/server';
import { getAllAggregations } from '@/lib/db';
import { parseReportV2 } from '@/lib/ai/report-types';
import { parseStructuredInsights } from '@/lib/ai/insights-types';

export const dynamic = 'force-dynamic';

function reportVersion(insights: string | null): 0 | 1 | 2 {
  if (parseReportV2(insights)) return 2;
  if (parseStructuredInsights(insights)) return 1;
  return 0;
}

export async function GET() {
  try {
    const aggregations = getAllAggregations().map(({ id, start_date, end_date, created_at, insights }) => ({
      id,
      start_date,
      end_date,
      created_at,
      version: reportVersion(insights),
    }));
    return NextResponse.json({ aggregations });
  } catch (error) {
    console.error('Error listing aggregations:', error);
    return NextResponse.json({ error: 'Failed to list aggregations' }, { status: 500 });
  }
}
