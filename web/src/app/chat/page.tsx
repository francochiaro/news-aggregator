'use client';

import { useState, useRef, useEffect } from 'react';
import MarkdownRenderer from '@/components/MarkdownRenderer';
import Button from '@/components/ui/Button';
import { SendIcon, SparkIcon } from '@/components/ui/icons';

interface Message {
  id: number;
  role: 'user' | 'assistant';
  content: string;
}

const SUGGESTIONS = [
  'What are the main topics covered this week?',
  'Summarize the AI-related news',
  'What companies were mentioned?',
];

function TypingIndicator() {
  return (
    <div className="flex justify-start" role="status" aria-label="Assistant is typing">
      <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3.5">
        {['[animation-delay:0ms]', '[animation-delay:150ms]', '[animation-delay:300ms]'].map((delay) => (
          <span key={delay} className={`size-1.5 rounded-full bg-muted motion-safe:animate-bounce ${delay}`} />
        ))}
      </div>
    </div>
  );
}

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (messages.length === 0 && !loading) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesEndRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'end' });
  }, [messages, loading]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!input.trim() || loading) return;

    const userMessage: Message = {
      id: Date.now(),
      role: 'user',
      content: input.trim(),
    };

    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setLoading(true);

    try {
      const conversationHistory = updatedMessages.map(({ role, content }) => ({
        role,
        content,
      }));

      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: conversationHistory }),
      });

      const data = await res.json();

      if (res.ok) {
        const assistantMessage: Message = {
          id: Date.now() + 1,
          role: 'assistant',
          content: data.response,
        };
        setMessages((prev) => [...prev, assistantMessage]);
        if (data.conversationTruncated) setTruncated(true);
      } else {
        const errorMessage: Message = {
          id: Date.now() + 1,
          role: 'assistant',
          content: `Error: ${data.error || 'Something went wrong'}`,
        };
        setMessages((prev) => [...prev, errorMessage]);
      }
    } catch {
      const errorMessage: Message = {
        id: Date.now() + 1,
        role: 'assistant',
        content: 'Failed to connect to the server. Please try again.',
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setLoading(false);
    }
  };

  const startNewConversation = () => {
    setMessages([]);
    setTruncated(false);
  };

  const applySuggestion = (suggestion: string) => {
    setInput(suggestion);
    inputRef.current?.focus();
  };

  return (
    <div className="mx-auto -mb-16 flex min-h-[calc(100dvh-5rem-1px)] max-w-3xl flex-col sm:min-h-[calc(100dvh-6rem-1px)]">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Chat</h1>
          <p className="mt-2 text-sm text-muted">Ask questions about your newsletter articles</p>
        </div>
        {messages.length > 0 && (
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted tabular-nums">
              {messages.length} message{messages.length !== 1 ? 's' : ''} in conversation
            </p>
            <Button size="sm" onClick={startNewConversation}>
              New conversation
            </Button>
          </div>
        )}
      </header>

      <div className="flex-1 py-8">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center py-6 text-center sm:py-12">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
              <SparkIcon className="size-5" />
            </span>
            <h2 className="mt-4 text-lg font-semibold text-fg">Ask me anything about your articles</h2>
            <p className="mt-1 text-sm text-muted">Responses are based only on your latest aggregation</p>

            <div className="mt-8 w-full max-w-md text-left">
              <p className="mb-3 text-xs font-semibold tracking-wide text-muted uppercase">Try asking</p>
              <ul className="space-y-2">
                {SUGGESTIONS.map((suggestion) => (
                  <li key={suggestion}>
                    <button
                      type="button"
                      onClick={() => applySuggestion(suggestion)}
                      data-testid="chat-suggestion"
                      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 text-left text-sm text-fg-2 transition-colors hover:border-border-strong hover:bg-subtle hover:text-fg"
                    >
                      {suggestion}
                      <SendIcon className="size-4 shrink-0 text-muted" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div role="log" aria-live="polite" aria-label="Conversation" className="space-y-4">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {message.role === 'assistant' ? (
                  <div className="max-w-[92%] rounded-2xl rounded-bl-md border border-border bg-surface px-4 py-3 text-[15px] leading-relaxed sm:max-w-[85%]">
                    <span className="sr-only">Assistant: </span>
                    <MarkdownRenderer content={message.content} />
                  </div>
                ) : (
                  <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent-solid px-4 py-3 text-[15px] leading-relaxed text-on-accent">
                    <span className="sr-only">You: </span>
                    <div className="whitespace-pre-wrap">{message.content}</div>
                  </div>
                )}
              </div>
            ))}
            {loading && <TypingIndicator />}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-canvas from-70% to-transparent px-4 pt-6 pb-4 sm:-mx-6 sm:px-6">
        {truncated && (
          <p className="mb-2 rounded-lg bg-warning-soft px-3 py-2 text-xs text-warning" role="status">
            Earlier messages were trimmed so the conversation fits the context window.
          </p>
        )}
        <form
          onSubmit={sendMessage}
          className="flex items-center gap-2 rounded-2xl border border-border-strong bg-surface p-1.5 shadow-sm focus-within:border-accent"
        >
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <input
            id="chat-input"
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask a question about your articles..."
            autoComplete="off"
            className="h-11 min-w-0 flex-1 bg-transparent px-3 text-[15px] text-fg placeholder:text-muted focus-visible:outline-none"
            disabled={loading}
          />
          <Button type="submit" variant="primary" disabled={loading || !input.trim()} className="rounded-xl" aria-label="Send">
            <span className="hidden sm:inline">Send</span>
            <SendIcon className="size-4" />
          </Button>
        </form>
        <p className="mt-2 text-center text-xs text-muted">Responses are based only on your newsletter articles</p>
      </div>
    </div>
  );
}
