import { formatDay, formatReadingTime, stripMarkdown } from '@/lib/format';
import { ArrowUpRightIcon } from '@/components/ui/icons';
import FeedbackButtons from './FeedbackButtons';
import type { ListArticle } from './types';

interface ArticleRowProps {
  article: ListArticle;
  pending: boolean;
  onFeedback: (articleId: number, isRelevant: boolean) => void;
}

export default function ArticleRow({ article, pending, onFeedback }: ArticleRowProps) {
  const summary = stripMarkdown(article.ai_summary || article.summary || '');
  const readingTime = formatReadingTime(article.reading_time);
  const meta = [article.newsletter, readingTime, formatDay(article.newsletter_date, { month: 'short', day: 'numeric' })].filter(
    Boolean,
  );

  return (
    <article className="py-4" data-testid="article-row">
      <h3 className="text-[15px] leading-snug font-medium text-fg">
        <a
          href={article.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="group inline rounded-sm decoration-accent/40 underline-offset-[3px] hover:text-accent hover:underline"
        >
          {article.title}
          <ArrowUpRightIcon className="ml-1 inline-block size-3.5 align-[-1px] text-muted group-hover:text-accent" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </h3>
      {summary && <p className="mt-1.5 line-clamp-3 max-w-[72ch] text-sm leading-relaxed text-fg-2">{summary}</p>}
      <div className="mt-2 flex items-center justify-between gap-3">
        <p className="min-w-0 truncate text-xs text-muted tabular-nums">
          {meta.map((item, i) => (
            <span key={i}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              {item}
            </span>
          ))}
        </p>
        <FeedbackButtons
          articleTitle={article.title}
          value={article.feedback ? article.feedback.isRelevant : null}
          pending={pending}
          onFeedback={(isRelevant) => onFeedback(article.id, isRelevant)}
        />
      </div>
    </article>
  );
}
