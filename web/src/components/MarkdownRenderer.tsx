'use client';

import ReactMarkdown from 'react-markdown';
import type { Components } from 'react-markdown';

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

const components: Components = {
  h1: ({ children }) => <h1 className="mt-6 mb-3 text-2xl font-semibold tracking-tight text-fg first:mt-0">{children}</h1>,
  h2: ({ children }) => <h2 className="mt-6 mb-3 text-xl font-semibold tracking-tight text-fg first:mt-0">{children}</h2>,
  h3: ({ children }) => <h3 className="mt-5 mb-2 text-lg font-semibold text-fg first:mt-0">{children}</h3>,
  h4: ({ children }) => <h4 className="mt-4 mb-2 text-base font-semibold text-fg first:mt-0">{children}</h4>,
  h5: ({ children }) => <h5 className="mt-3 mb-1 text-sm font-semibold text-fg first:mt-0">{children}</h5>,
  h6: ({ children }) => <h6 className="mt-3 mb-1 text-xs font-semibold text-fg first:mt-0">{children}</h6>,
  p: ({ children }) => <p className="mb-4 leading-relaxed text-pretty text-fg-2 last:mb-0">{children}</p>,
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="font-medium text-accent underline decoration-accent/40 underline-offset-2 transition-colors hover:text-accent-hover hover:decoration-accent"
    >
      {children}
    </a>
  ),
  strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => <ul className="mb-4 ml-5 list-disc space-y-2 text-fg-2 marker:text-muted last:mb-0">{children}</ul>,
  ol: ({ children }) => <ol className="mb-4 ml-5 list-decimal space-y-2 text-fg-2 marker:text-muted last:mb-0">{children}</ol>,
  li: ({ children }) => <li className="pl-1 leading-relaxed">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="mb-4 border-l-2 border-accent pl-4 text-muted italic last:mb-0">{children}</blockquote>
  ),
  code: ({ className, children }) => {
    if (!className) {
      return <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[0.875em] text-fg">{children}</code>;
    }
    return <code className="block font-mono text-sm">{children}</code>;
  },
  pre: ({ children }) => (
    <pre className="mb-4 overflow-x-auto rounded-lg bg-code-bg p-4 text-sm text-code-fg last:mb-0">{children}</pre>
  ),
  hr: () => <hr className="my-6 h-px border-0 bg-border" />,
};

export default function MarkdownRenderer({ content, className = '' }: MarkdownRendererProps) {
  return (
    <div className={`markdown-content min-w-0 break-words ${className}`}>
      <ReactMarkdown components={components}>{content}</ReactMarkdown>
    </div>
  );
}
