import { NextResponse } from 'next/server';
import { runWeeklyAggregation, weeklyWindow, AggregationUnavailableError } from '@/lib/aggregation';
import { isAuthenticated } from '@/lib/gmail/auth';
import { countArticlesInWindow } from '@/lib/db';

export async function POST() {
  try {
    const authenticated = isAuthenticated();
    const { start, end } = weeklyWindow();
    if (!authenticated && countArticlesInWindow(start.toISOString().split('T')[0], end.toISOString().split('T')[0]) === 0) {
      return NextResponse.json(
        { error: 'Not authenticated. Please connect your Gmail account first.' },
        { status: 401 }
      );
    }

    const result = await runWeeklyAggregation(undefined, authenticated ? {} : { skipGmail: 'not_authenticated' });

    return NextResponse.json({
      success: true,
      aggregation: result.aggregation,
      stats: result.stats,
    });
  } catch (error) {
    if (error instanceof AggregationUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error('Error running weekly aggregation:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to run aggregation' },
      { status: 500 }
    );
  }
}
