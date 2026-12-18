import { ThumbDownIcon, ThumbUpIcon } from '@/components/ui/icons';

interface FeedbackButtonsProps {
  articleTitle: string;
  value: boolean | null;
  pending: boolean;
  onFeedback: (isRelevant: boolean) => void;
}

const base =
  'inline-flex size-10 items-center justify-center rounded-lg transition-colors disabled:cursor-wait sm:size-9';

export default function FeedbackButtons({ articleTitle, value, pending, onFeedback }: FeedbackButtonsProps) {
  return (
    <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label={`Feedback for ${articleTitle}`}>
      <button
        type="button"
        onClick={() => onFeedback(true)}
        disabled={pending}
        aria-pressed={value === true}
        aria-label="Mark as relevant"
        title="Mark as relevant"
        data-testid="feedback-up"
        className={`${base} ${
          value === true ? 'bg-success-soft text-success' : 'text-muted hover:bg-success-soft hover:text-success'
        }`}
      >
        <ThumbUpIcon className="size-4" />
      </button>
      <button
        type="button"
        onClick={() => onFeedback(false)}
        disabled={pending}
        aria-pressed={value === false}
        aria-label="Mark as not relevant"
        title="Mark as not relevant"
        data-testid="feedback-down"
        className={`${base} ${
          value === false ? 'bg-danger-soft text-danger' : 'text-muted hover:bg-danger-soft hover:text-danger'
        }`}
      >
        <ThumbDownIcon className="size-4" />
      </button>
    </div>
  );
}
