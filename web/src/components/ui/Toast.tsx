'use client';

import { useEffect } from 'react';
import { AlertIcon, CheckIcon, CloseIcon } from './icons';

export interface ToastMessage {
  tone: 'success' | 'error';
  title: string;
  description?: string;
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
  autoHideMs?: number;
}

export default function Toast({ toast, onDismiss, autoHideMs = 6000 }: ToastProps) {
  useEffect(() => {
    if (!toast || toast.tone === 'error') return;
    const timer = window.setTimeout(onDismiss, autoHideMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss, autoHideMs]);

  return (
    <div
      aria-live={toast?.tone === 'error' ? 'assertive' : 'polite'}
      className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex justify-center sm:inset-x-auto sm:right-6 sm:bottom-6"
    >
      {toast && (
        <div
          role={toast.tone === 'error' ? 'alert' : 'status'}
          data-testid="toast"
          className="pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-border bg-surface p-4 shadow-lg shadow-black/5"
        >
          <span className={toast.tone === 'error' ? 'mt-0.5 text-danger' : 'mt-0.5 text-success'}>
            {toast.tone === 'error' ? <AlertIcon /> : <CheckIcon />}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-fg">{toast.title}</p>
            {toast.description && <p className="mt-0.5 text-sm break-words text-muted">{toast.description}</p>}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="-m-2 inline-flex size-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-subtle hover:text-fg"
          >
            <CloseIcon />
          </button>
        </div>
      )}
    </div>
  );
}
