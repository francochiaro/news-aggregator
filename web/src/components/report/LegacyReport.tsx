import InsightCard from '@/components/InsightCard';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import { parseStructuredInsights } from '@/lib/ai/insights-types';
import { toReadableParagraphs } from '@/lib/format';
import type { AggregationRecord } from './types';

function SubHeading({ children }: { children: React.ReactNode }) {
  return <h4 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">{children}</h4>;
}

function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5 text-sm leading-relaxed text-fg-2">
          <span aria-hidden="true" className="mt-2 size-1 shrink-0 rounded-full bg-accent" />
          <span className="min-w-0">{item}</span>
        </li>
      ))}
    </ul>
  );
}

export default function LegacyReport({ aggregation }: { aggregation: AggregationRecord }) {
  const structured = parseStructuredInsights(aggregation.insights);
  const isLegacyMarkdown = Boolean(aggregation.insights) && !structured;
  const summary = toReadableParagraphs(aggregation.summary).join('\n\n');

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-8" data-testid="legacy-report">
      <section aria-labelledby="weekly-summary-title" className="min-w-0">
        <div className="rounded-xl border border-border bg-surface p-5 sm:p-6">
          <h2 id="weekly-summary-title" className="text-lg font-semibold tracking-tight text-fg">
            Weekly summary
          </h2>
          <div className="mt-4 max-w-[68ch] text-[15px]">
            <MarkdownRenderer content={summary} />
          </div>
        </div>
      </section>

      <section aria-labelledby="key-insights-title" className="min-w-0">
        <h2 id="key-insights-title" className="mb-4 text-lg font-semibold tracking-tight text-fg">
          Key insights
        </h2>

        {structured ? (
          <div className="space-y-3">
            <InsightCard
              title="Executive Overview"
              summary={structured.executiveOverview.mainInsight}
              defaultExpanded={true}
            >
              <div className="space-y-5">
                <div>
                  <SubHeading>Main insight</SubHeading>
                  <p className="text-sm leading-relaxed text-fg-2">{structured.executiveOverview.mainInsight}</p>
                </div>

                {structured.executiveOverview.keyThemes.length > 0 && (
                  <div>
                    <SubHeading>Key themes</SubHeading>
                    <ul className="divide-y divide-border">
                      {structured.executiveOverview.keyThemes.map((theme, i) => (
                        <li key={i} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span className="min-w-0 text-fg-2">{theme.name}</span>
                          <span className="shrink-0 rounded-full bg-subtle px-2 py-0.5 text-xs text-muted tabular-nums">
                            {theme.articleCount} articles
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {structured.executiveOverview.emergingTrends.length > 0 && (
                  <div>
                    <SubHeading>Emerging trends</SubHeading>
                    <BulletList items={structured.executiveOverview.emergingTrends} />
                  </div>
                )}
              </div>
            </InsightCard>

            {structured.marketMoves.bullets.length > 0 && (
              <InsightCard title="Market & Competitive Moves" summary={structured.marketMoves.summary}>
                <BulletList items={structured.marketMoves.bullets} />
              </InsightCard>
            )}

            {structured.techShifts.bullets.length > 0 && (
              <InsightCard title="Technology & Architecture Shifts" summary={structured.techShifts.summary}>
                <BulletList items={structured.techShifts.bullets} />
              </InsightCard>
            )}

            {structured.industryImpact.industries.length > 0 && (
              <InsightCard title="Industry Impact & Use Cases" summary={structured.industryImpact.summary}>
                <div className="space-y-5">
                  {structured.industryImpact.industries.map((industry, i) => (
                    <div key={i}>
                      <SubHeading>{industry.name}</SubHeading>
                      <BulletList items={industry.bullets} />
                    </div>
                  ))}
                </div>
              </InsightCard>
            )}

            {structured.policySignals.bullets.length > 0 && (
              <InsightCard title="Economic & Policy Signals" summary={structured.policySignals.summary}>
                <BulletList items={structured.policySignals.bullets} />
              </InsightCard>
            )}
          </div>
        ) : isLegacyMarkdown ? (
          <InsightCard
            title="Key Insights"
            summary="View the key insights from this week's articles"
            defaultExpanded={true}
          >
            <MarkdownRenderer content={aggregation.insights!} className="text-sm" />
          </InsightCard>
        ) : (
          <p className="text-sm text-muted">No insights available for this aggregation.</p>
        )}
      </section>
    </div>
  );
}
