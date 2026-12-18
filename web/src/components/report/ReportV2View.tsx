'use client';

import { useMemo } from 'react';
import type { ReportV2 } from '@/lib/ai/report-types';
import { useScrollSpy } from '@/hooks/useScrollSpy';
import TopStoryCard from './TopStoryCard';
import SignalsSection from './SignalsSection';
import WatchNext from './WatchNext';
import ReportStats from './ReportStats';
import { SectionRail, SectionTabs, type RailSection } from './SectionRail';
import type { ReportArticle } from './types';

interface ReportV2ViewProps {
  report: ReportV2;
  articles: ReportArticle[];
}

function SectionHeading({ id, title, meta }: { id: string; title: string; meta?: string }) {
  return (
    <div className="mb-5 flex items-baseline justify-between gap-3">
      <h2 id={id} className="text-xs font-semibold tracking-[0.08em] text-muted uppercase">
        {title}
      </h2>
      {meta && <span className="text-xs text-muted tabular-nums">{meta}</span>}
    </div>
  );
}

export default function ReportV2View({ report, articles }: ReportV2ViewProps) {
  const articlesById = useMemo(() => new Map(articles.map((a) => [a.id, a])), [articles]);
  const signals = report.signals ?? {};
  const signalCount = Object.values(signals).reduce((sum, list) => sum + (list?.length ?? 0), 0);
  const watchNext = report.watchNext ?? [];

  const sections: RailSection[] = [
    { id: 'brief', label: 'Brief' },
    { id: 'top-stories', label: 'Top stories', count: report.topStories.length },
    { id: 'signals', label: 'Signals', count: signalCount },
    { id: 'watch-next', label: 'Watch next', count: watchNext.length },
  ];
  const [active, setActive] = useScrollSpy(
    sections.map((s) => s.id),
    'report-end',
  );

  return (
    <div data-testid="report-v2">
      <SectionTabs sections={sections} active={active} onSelect={setActive} />

      <div className="mt-6 grid gap-10 lg:mt-0 lg:grid-cols-[10.5rem_minmax(0,1fr)] lg:gap-12">
        <aside className="hidden lg:block">
          <SectionRail sections={sections} active={active} onSelect={setActive} />
        </aside>

        <div className="min-w-0 space-y-16">
          <section id="brief" aria-labelledby="brief-title">
            <SectionHeading id="brief-title" title="The week in brief" />
            <p className="max-w-[68ch] text-lg leading-[1.7] text-pretty text-fg sm:text-xl sm:leading-[1.65]">
              {report.brief}
            </p>
          </section>

          <section id="top-stories" aria-labelledby="top-stories-title">
            <SectionHeading id="top-stories-title" title="Top stories" meta={`${report.topStories.length} stories`} />
            {report.topStories.length > 0 ? (
              <ol className="list-none">
                {report.topStories.map((story, index) => (
                  <li key={story.id ?? index} className="border-t border-border first:border-t-0 [&:first-child>article]:pt-0">
                    <TopStoryCard story={story} rank={index + 1} />
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted">No top stories in this report.</p>
            )}
          </section>

          <section id="signals" aria-labelledby="signals-title">
            <SectionHeading id="signals-title" title="Signals by area" meta={`${signalCount} signals`} />
            <SignalsSection signals={signals} articlesById={articlesById} />
          </section>

          <section id="watch-next" aria-labelledby="watch-next-title">
            <SectionHeading id="watch-next-title" title="Watch next" />
            <WatchNext items={watchNext} />
          </section>

          <div>
            {report.stats && <ReportStats stats={report.stats} />}
            <div id="report-end" aria-hidden="true" className="h-px" />
          </div>
        </div>
      </div>
    </div>
  );
}
