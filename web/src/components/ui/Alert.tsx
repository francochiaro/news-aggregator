import type { ReactNode } from 'react';

type Tone = 'error' | 'info' | 'success' | 'warning';

const tones: Record<Tone, string> = {
  error: 'border-danger/25 bg-danger-soft text-danger',
  info: 'border-accent/20 bg-accent-soft text-fg-2',
  success: 'border-success/25 bg-success-soft text-success',
  warning: 'border-warning/25 bg-warning-soft text-warning',
};

interface AlertProps {
  tone: Tone;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export default function Alert({ tone, children, action, className = '' }: AlertProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${tones[tone]} ${className}`}
    >
      <div className="flex min-w-0 items-start gap-3">{children}</div>
      {action}
    </div>
  );
}
