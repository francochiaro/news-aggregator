import type { TopStory } from '@/lib/ai/report-types';
import AreaTag from './AreaTag';
import SourceChip from './SourceChip';

interface TopStoryCardProps {
  story: TopStory;
  rank: number;
}

export default function TopStoryCard({ story, rank }: TopStoryCardProps) {
  const headingId = `story-${story.id}-title`;

  return (
    <article
      aria-labelledby={headingId}
      data-testid="top-story"
      className="grid gap-x-6 gap-y-3 py-8 sm:grid-cols-[3rem_minmax(0,1fr)]"
    >
      <div className="flex items-center gap-3 sm:block">
        <span className="text-2xl leading-none font-semibold text-muted/70 tabular-nums sm:text-3xl" aria-hidden="true">
          {String(rank).padStart(2, '0')}
        </span>
        <span className="sm:hidden">
          <AreaTag area={story.area} />
        </span>
      </div>

      <div className="min-w-0">
        <div className="mb-2 hidden sm:block">
          <AreaTag area={story.area} />
        </div>
        <h3 id={headingId} className="text-lg leading-snug font-semibold tracking-tight text-balance text-fg sm:text-xl">
          <span className="sr-only">{rank}. </span>
          {story.headline}
        </h3>
        <p className="mt-2 max-w-[68ch] text-[15px] leading-relaxed text-pretty text-fg-2">{story.summary}</p>

        {story.whyItMatters && (
          <div className="mt-4 max-w-[68ch] rounded-lg border-l-2 border-accent bg-accent-soft/60 py-2.5 pr-4 pl-4">
            <p className="text-xs font-semibold tracking-wide text-accent uppercase">Why it matters</p>
            <p className="mt-1 text-sm leading-relaxed text-fg">{story.whyItMatters}</p>
          </div>
        )}

        {story.sources.length > 0 && (
          <div className="mt-4">
            <h4 className="sr-only">Sources</h4>
            <ul className="flex flex-wrap gap-2">
              {story.sources.map((source) => (
                <li key={`${source.articleId}-${source.url}`} className="max-w-full">
                  <SourceChip source={source} />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
