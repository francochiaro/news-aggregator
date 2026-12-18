'use client';

import { useState, useEffect } from 'react';
import Button, { buttonClasses } from '@/components/ui/Button';
import Skeleton from '@/components/ui/Skeleton';

interface AuthStatus {
  authenticated: boolean;
  expiresAt: string | null;
  email?: string;
}

function Card({ titleId, title, children }: { titleId: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={titleId} className="rounded-xl border border-border bg-surface p-5 sm:p-6">
      <h2 id={titleId} className="text-base font-semibold tracking-tight text-fg">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function InlineCode({ children }: { children: React.ReactNode }) {
  return <code className="rounded bg-subtle px-1.5 py-0.5 font-mono text-[0.8125rem] break-all text-fg">{children}</code>;
}

function SetupStep({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-canvas p-4">
      <h3 className="text-sm font-semibold text-fg">{title}</h3>
      <div className="mt-2 text-sm leading-relaxed text-fg-2">{children}</div>
    </div>
  );
}

function GoogleIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="currentColor"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="currentColor"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="currentColor"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export default function SettingsPage() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/auth/status');
        const data = await res.json();
        setAuthStatus(data);
      } catch (error) {
        console.error('Failed to check auth status:', error);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleLogout = async () => {
    try {
      setLoggingOut(true);
      await fetch('/api/auth/logout', { method: 'POST' });
      setAuthStatus({ authenticated: false, expiresAt: null });
    } catch (error) {
      console.error('Failed to logout:', error);
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <header className="mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Settings</h1>
        <p className="mt-2 text-sm text-muted">Manage your connections and preferences</p>
      </header>

      <div className="space-y-5">
        <Card titleId="gmail-title" title="Gmail connection">
          <div aria-live="polite" data-testid="gmail-status">
            {loading ? (
              <div className="space-y-3">
                <span className="sr-only">Checking connection status...</span>
                <Skeleton className="h-14 w-full rounded-lg" />
                <Skeleton className="h-10 w-36 rounded-lg" />
              </div>
            ) : authStatus?.authenticated ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-lg bg-success-soft px-4 py-3">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-success" />
                  <div>
                    <p className="text-sm font-medium text-success">Connected to Gmail</p>
                    {authStatus.expiresAt && (
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        Token valid until {new Date(authStatus.expiresAt).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>

                <Button variant="danger" onClick={handleLogout} disabled={loggingOut}>
                  {loggingOut ? 'Disconnecting...' : 'Disconnect Gmail'}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-start gap-3 rounded-lg bg-warning-soft px-4 py-3">
                  <span aria-hidden="true" className="mt-1.5 size-2 shrink-0 rounded-full bg-warning" />
                  <div>
                    <p className="text-sm font-medium text-warning">Not connected</p>
                    <p className="mt-0.5 text-xs text-fg-2">Connect your Gmail to fetch TL;DR newsletters</p>
                  </div>
                </div>

                <a href="/api/auth/login" className={buttonClasses('primary')}>
                  <GoogleIcon />
                  Connect Gmail
                </a>
              </div>
            )}
          </div>
        </Card>

        <Card titleId="setup-title" title="Setup required">
          <p className="text-sm text-fg-2">Before using the app, you need to configure the following:</p>
          <div className="mt-4 space-y-3">
            <SetupStep title="1. Environment Variables">
              <p>
                Create a <InlineCode>.env.local</InlineCode> file in the web directory with:
              </p>
              <pre className="mt-3 overflow-x-auto rounded-lg bg-code-bg p-3 font-mono text-xs leading-relaxed text-code-fg">
                {`# No AI API key needed - uses Claude Code CLI
GOOGLE_CLIENT_ID=your_client_id
GOOGLE_CLIENT_SECRET=your_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/callback`}
              </pre>
            </SetupStep>

            <SetupStep title="2. Google Cloud Console">
              <ol className="list-inside list-decimal space-y-1 marker:text-muted">
                <li>Go to Google Cloud Console</li>
                <li>Create a new project or select existing</li>
                <li>Enable the Gmail API</li>
                <li>Create OAuth 2.0 credentials (Web application)</li>
                <li>
                  Add <InlineCode>http://localhost:3000</InlineCode> to authorized origins
                </li>
                <li>
                  Add <InlineCode>http://localhost:3000/api/auth/callback</InlineCode> to redirect URIs
                </li>
              </ol>
            </SetupStep>

            <SetupStep title="3. Claude Code CLI">
              <p>
                This app uses the <InlineCode>claude</InlineCode> CLI for AI features. Make sure you have Claude Code
                installed and an active Anthropic subscription. No API key needed.
              </p>
            </SetupStep>
          </div>
        </Card>

        <Card titleId="about-title" title="About">
          <p className="text-sm leading-relaxed text-fg-2">
            Newsletter Aggregator helps you stay on top of your TL;DR newsletters by automatically fetching,
            summarizing, and organizing articles with AI-powered insights.
          </p>
          <p className="mt-3 text-sm leading-relaxed text-fg-2" data-testid="retention-note">
            Articles and reports are deleted from this Mac after 24 hours.
          </p>
          <p className="mt-4 text-xs text-muted">Version 1.0 - Local-first MVP</p>
        </Card>
      </div>
    </div>
  );
}
