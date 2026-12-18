# Claude Code Context

## Project Overview
Newsletter Aggregator - A local-first web app that fetches newsletters from Gmail (TL;DR, Not Boring, 6pages, The Batch), extracts individual articles using a modular parser registry, and provides AI-powered summaries and chat.

## Tech Stack
- **Framework**: Next.js 16 (App Router)
- **Styling**: Tailwind CSS
- **Database**: SQLite (better-sqlite3) - stored in `web/data/`
- **AI**: Claude Code CLI (`claude -p`), model `claude-sonnet-5` by default (`CLAUDE_MODEL` overrides)
- **Scraping**: `@mozilla/readability` on `linkedom`
- **Auth**: Google OAuth 2.0 for Gmail access

## Key Files

### Frontend (React/Next.js)
- `web/src/app/page.tsx` - Home/Summary page
- `web/src/app/articles/page.tsx` - Articles list
- `web/src/app/chat/page.tsx` - Chat interface
- `web/src/app/settings/page.tsx` - Settings/Gmail connection
- `web/src/components/` - Reusable components (Navigation, DateRangePicker, InsightCard); `report/` (v2 report reader + legacy v1 view), `articles/`, `ui/` primitives. Design tokens live in `web/src/app/globals.css` (`@theme`, light + dark)

### Backend (API Routes)
- `web/src/app/api/aggregation/` - Aggregation endpoints (weekly, custom, latest)
- `web/src/app/api/chat/route.ts` - Chat Q&A endpoint
- `web/src/app/api/auth/` - Google OAuth flow
- `web/src/app/api/feedback/route.ts` - Article feedback

### Core Services
- `web/src/lib/gmail/parser.ts` - Email ingestion orchestrator with observability logging
- `web/src/lib/gmail/service.ts` - Gmail API integration (multi-sender support)
- `web/src/lib/gmail/auth.ts` - OAuth with AES-256 encrypted token storage
- `web/src/lib/ai/client.ts` - Isolated Claude CLI wrapper: `callClaudeJson` (`--json-schema`, reads `structured_output`), `createChatCompletion`; no tools/MCP/settings, cwd = OS temp dir, 240s timeout, 1 retry, concurrency 10 (`AI_MAX_CONCURRENT`), effort `low` (`AI_EFFORT`)
- `web/src/lib/ai/digest.ts` - Per-article digests (batches of 3) from scraped text, cached in `ai_summary` / `ai_meta` / `ai_model`
- `web/src/lib/ai/report.ts` - v2 report: plan call (cluster, rank, assign each article once) -> write call -> deterministic repetition check (`repetition.ts`) -> at most one revise call
- `web/src/lib/ai/report-types.ts` - `ReportV2` contract stored in `aggregations.insights` (`insights-types.ts` is the legacy v1 shape, still rendered)
- `web/src/lib/ai/dedup.ts` - Dedupe by decoded canonical URL + normalized title
- `web/src/lib/ai/summarize.ts`, `themes.ts`, `insights.ts` - Legacy v1 generators, no longer used by the pipeline
- `web/src/lib/scraper/index.ts` - Scraper (`scrapeArticle`, `scrapeArticlesForWindow`): html only, charset aware, quality gates -> `scrape_status` ok/failed/skipped + `scrape_error`
- `web/src/lib/scraper/extract.ts` - Pure `extractMainContent(html, url)` (Readability + paragraph-preserving text)
- `web/src/lib/aggregation/pipeline.ts` - Main aggregation pipeline (stages below)
- `web/src/lib/db/schema.ts` - SQLite schema and migrations
- `web/src/lib/db/backfill.ts` - Fills `newsletter` and recomputes `is_junk` once per junk-rules version
- `web/src/lib/db/retention.ts` - `purgeExpired`: 24h retention for articles and reports
- `web/src/lib/db/operations.ts` - Database CRUD operations

### Parser Registry (Newsletter-specific parsers)
- `web/src/lib/parsers/index.ts` - Parser registry with sender routing
- `web/src/lib/parsers/types.ts` - NewsletterParser interface, ArticleCandidate type
- `web/src/lib/parsers/registry.ts` - ParserRegistry class (email/domain matching)
- `web/src/lib/parsers/canonicalize.ts` - URL normalization, tracking param removal, `decodeTrackingUrl` (TL;DR `/CL0/`, Substack `/redirect/2/`, `?url=`) and `needsNetworkResolution` for opaque trackers
- `web/src/lib/parsers/junk.ts` - `isJunkCandidate`: footer, referral, sponsor and Substack chrome links, applied by every parser
- `web/src/lib/parsers/tldr.ts` - TL;DR parser (tracking.tldrnewsletter.com URLs)
- `web/src/lib/parsers/notboring.ts` - Not Boring/Substack parser
- `web/src/lib/parsers/sixpages.ts` - 6pages parser with section headers
- `web/src/lib/parsers/thebatch.ts` - The Batch parser (inline content, no URLs)

### Tests
- `web/src/__tests__/parsers.test.ts` - Parser unit tests
- `web/src/__tests__/e2e-ingestion.test.ts` - E2E mixed inbox tests
- `web/src/__tests__/url-decoding.test.ts` - Tracking URL decoding and junk filter
- `web/src/__tests__/scraper-extract.test.ts` - Extraction and scrape quality gates
- `web/src/__tests__/retention.test.ts` - 24h purge on an in-memory DB
- `web/src/__tests__/fixtures/` - Synthetic sample HTML for each newsletter type (never real URLs or recipient ids)

## Aggregation Pipeline
`runAggregationPipeline(start, end)` (`POST /api/aggregation/custom`, `/weekly`):
1. Retention purge (`purgeExpired`)
2. Gmail fetch. If auth fails (missing/expired token), it continues with articles already stored for the window and reports `stats.gmail = 'skipped:<reason>'`; routes return 401 only when the window is also empty
3. Ingest (parsers drop junk, store `newsletter`, The Batch inline content with `scrape_status='inline'`)
4. Junk/newsletter flags backfill (no-op unless rules changed)
5. Scrape every non-junk article in the window without a terminal `scrape_status` (concurrency 12, one request per host at a time)
6. Dedupe (decoded canonical URL + normalized title)
7. Digest articles lacking `ai_summary`
8. Report: plan -> write -> repetition check -> optional revise
9. `insertAggregation(summary = report.brief, insights = JSON.stringify(ReportV2))`

Route responses keep `{success, aggregation, stats:{emailsFetched, articlesProcessed, articlesAfterDedup, themesDetected}}`; stats also include `gmail`, `junkFiltered`, `scraped`, `digested`, `aiCalls`, `repetitionIssues`, `timingsMs`.

## Architecture Decisions
- **Local-first**: All data stored locally (SQLite + encrypted tokens). No cloud backend.
- **Modular Parser Registry**: Each newsletter has its own parser module. Adding a new newsletter requires one registry entry and one parser implementation.
- **Two extraction methods**: `email_links` (URL-based, requires scraping) and `email_inline` (content embedded in email, e.g., The Batch)
- **URL Canonicalization**: Tracking params (utm_*, mc_*, etc.) are stripped before deduplication
- **Anti-hallucination**: Chat prompts strictly instruct the model to only use provided article content; report prompts only allow facts from digests/excerpts and sources are built server-side from article ids
- **24h retention**: articles and aggregations are deleted 24h after ingestion/creation (`created_at`, UTC), on DB init, at the start of every pipeline run and hourly. A v2 report embeds its sources, so it renders without its articles

## Code Style
- TypeScript strict mode
- Functional components with hooks
- Tailwind for styling (no CSS modules)
- API routes return JSON with error handling

## Running the App
```bash
cd web
npm run dev
```
Open http://localhost:3000

## Database Reset
To clear all data and start fresh:
```bash
rm -rf web/data
```
The database lives at `web/data/newsletter.db` unless `DATABASE_PATH` is set. Point `DATABASE_PATH` at a copy for experiments, evals and e2e runs, and set `RETENTION_HOURS=0` there so the copy is not purged.

## Environment Variables
Required in `web/.env.local`:
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/callback`

AI features use Claude Code CLI (`claude` command) — no API key needed, requires active Anthropic subscription.

Optional:
- `DATABASE_PATH` - SQLite file to use instead of `web/data/newsletter.db`
- `CLAUDE_MODEL` - model for all AI calls (default `claude-sonnet-5`)
- `RETENTION_HOURS` - hours to keep articles and reports (default 24; `0` disables purging)
- `AI_MAX_CONCURRENT` - parallel `claude -p` sessions (default 10)
- `AI_EFFORT` - effort level for every AI call (default `low`)

## Running Tests
```bash
cd web
npm test
npm run test:e2e   # Playwright on system Chrome; needs E2E_DATABASE_PATH pointing at a DB copy
```

## Known Quirks
- Gmail OAuth tokens stored encrypted in `web/data/gmail-token.enc` (auth, not content: retention never deletes it)
- Database auto-creates on first run with migrations for schema changes
- Scraping runs one request per host at a time with a 750ms per-host gap; failures (401/403 paywalls, WAF blocks, too-short pages) are stored as `scrape_status='failed'` with `scrape_error`, and the digest falls back to the newsletter blurb (`basedOn: 'blurb'`)
- TL;DR links are `tracking.tldrnewsletter.com/CL0/<target with %2F slashes>/<per-recipient suffix>`; `links.tldrnewsletter.com`, Substack `/redirect/<uuid>` and 6pages `url*.6pages.com` links are opaque and are resolved by following redirects at scrape time
- The Batch articles have `url: null` and use `extraction_method: 'email_inline'`

## Supported Newsletters
| Newsletter | Sender | Parser |
|------------|--------|--------|
| TL;DR | dan@tldrnewsletter.com | tldr.ts |
| Not Boring | notboring@substack.com | notboring.ts |
| 6pages | hello@6pages.com | sixpages.ts |
| The Batch | thebatch@deeplearning.ai | thebatch.ts |

## PRD
See `prd.json` for all user stories and their completion status.
See `multi_newsletter_prd.json` for the multi-newsletter ingestion stories (US-021 to US-029).
