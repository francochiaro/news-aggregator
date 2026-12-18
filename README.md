# Newsletter Aggregator

A local-first web app that turns your newsletters into one weekly briefing. It reads the emails from Gmail, scrapes the articles they link to, summarizes each article from its real content and writes a single report with Claude (via the Claude Code CLI). Uses SQLite for local storage and keeps nothing for longer than 24 hours.

## Features

- **Gmail Integration**: Connects to your Gmail to fetch newsletters automatically
- **Multi-Newsletter Support**: Parses emails from TL;DR, Not Boring, 6pages, and The Batch
- **Smart Parsing**: Extracts individual articles with titles, reading times, and descriptions using a modular parser registry; footer, referral and sponsor links are filtered out
- **Web Scraping**: Decodes newsletter tracking links and extracts the article text with Readability; paywalled or blocked pages fall back to the newsletter blurb
- **Per-article digests**: A short factual summary, key facts, entities, area and importance for every article, written from the scraped text
- **Weekly report**: One cohesive briefing (brief, ranked top stories with sources, one-line signals per area, what to watch next) where each fact appears once
- **Deduplication**: The same story linked by several newsletters is merged by decoded URL and title
- **Chat Interface**: Ask questions about your articles with anti-hallucination safeguards
- **Feedback System**: Mark articles as relevant/irrelevant to improve future aggregations

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              BROWSER (localhost:3000)                        │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   ┌──────────────┐    ┌──────────────┐    ┌──────────────┐    ┌──────────┐ │
│   │   Summary    │    │   Articles   │    │     Chat     │    │ Settings │ │
│   │    Page      │    │    Page      │    │    Page      │    │   Page   │ │
│   └──────┬───────┘    └──────┬───────┘    └──────┬───────┘    └────┬─────┘ │
│          │                   │                   │                  │       │
└──────────┼───────────────────┼───────────────────┼──────────────────┼───────┘
           │                   │                   │                  │
           ▼                   ▼                   ▼                  ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           NEXT.JS API ROUTES                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐ │
│   │  /api/aggregation│  │   /api/chat     │  │      /api/auth              │ │
│   │  - /weekly       │  │                 │  │      - /login               │ │
│   │  - /custom       │  │   Q&A with      │  │      - /callback            │ │
│   │  - /latest       │  │   articles      │  │      - /status              │ │
│   └────────┬─────────┘  └────────┬────────┘  └─────────────┬───────────────┘ │
│            │                     │                         │                 │
└────────────┼─────────────────────┼─────────────────────────┼─────────────────┘
             │                     │                         │
             ▼                     ▼                         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                            CORE SERVICES                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌────────────────────────────────────────────────────────────────────────┐ │
│  │                      AGGREGATION PIPELINE                              │ │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐ │ │
│  │  │  Fetch   │→ │  Parse   │→ │  Scrape  │→ │  Dedup   │→ │ Digest & │ │ │
│  │  │  Emails  │  │ Articles │  │ Content  │  │ Articles │  │  Report  │ │ │
│  │  └──────────┘  └──────────┘  └──────────┘  └──────────┘  └──────────┘ │ │
│  └────────────────────────────────────────────────────────────────────────┘ │
│                                                                              │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐  │
│  │   Gmail Service │  │   Web Scraper   │  │        AI Services          │  │
│  │                 │  │                 │  │  - Article digests          │  │
│  │  - OAuth 2.0    │  │  - URL resolver │  │  - Report plan + write      │  │
│  │  - Fetch emails │  │  - Content      │  │  - Repetition check         │  │
│  │  - Multi-parser │  │    extraction   │  │  - Chat Q&A                 │  │
│  └────────┬────────┘  └────────┬────────┘  └─────────────┬───────────────┘  │
│           │                    │                         │                   │
└───────────┼────────────────────┼─────────────────────────┼───────────────────┘
            │                    │                         │
            ▼                    ▼                         ▼
┌─────────────────────┐  ┌─────────────────┐  ┌─────────────────────────────┐
│                     │  │                 │  │                             │
│    Gmail API        │  │  Article URLs   │  │   Claude Code CLI           │
│    (Google)         │  │  (Web)          │  │   (claude -p, isolated)     │
│                     │  │                 │  │  - claude-sonnet-5          │
└─────────────────────┘  └─────────────────┘  │  - structured JSON output   │
                                              │                             │
                                              └─────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│                           LOCAL STORAGE                                      │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│   ┌───────────────────────────────────┐    ┌─────────────────────────────┐  │
│   │         SQLite Database           │    │    Encrypted Token Store    │  │
│   │                                   │    │                             │  │
│   │  - articles                       │    │    OAuth tokens encrypted   │  │
│   │  - topics                         │    │    with AES-256             │  │
│   │  - aggregations                   │    │                             │  │
│   │  - user_feedback                  │    └─────────────────────────────┘  │
│   │  - topic_preferences              │                                     │
│   │                                   │                                     │
│   └───────────────────────────────────┘                                     │
│                                                                              │
└─────────────────────────────────────────────────────────────────────────────┘
```

## Tech Stack

- **Frontend**: Next.js 16, React, Tailwind CSS
- **Backend**: Next.js API Routes
- **Database**: SQLite (better-sqlite3)
- **AI**: Claude Code CLI (`claude -p`), `claude-sonnet-5` by default
- **Scraping**: `@mozilla/readability` + `linkedom`
- **Auth**: Google OAuth 2.0 for Gmail access

## Setup

### Prerequisites

- Node.js 18+
- [Claude Code](https://claude.com/claude-code) installed and logged in (`claude` on your PATH); no API key needed
- Google Cloud project with Gmail API enabled

### 1. Clone and Install

```bash
git clone https://github.com/francochiaro/news-aggregator.git
cd news-aggregator/web
npm install
```

### 2. Configure Environment Variables

Create a `.env.local` file in the `web` directory:

```
GOOGLE_CLIENT_ID=your_google_client_id
GOOGLE_CLIENT_SECRET=your_google_client_secret
GOOGLE_REDIRECT_URI=http://localhost:3000/api/auth/callback
```

Optional:

| Variable | Default | Purpose |
|----------|---------|---------|
| `CLAUDE_MODEL` | `claude-sonnet-5` | Model for digests, the report and chat |
| `DATABASE_PATH` | `web/data/newsletter.db` | SQLite file to use (point it at a copy for experiments) |
| `RETENTION_HOURS` | `24` | How long articles and reports are kept; `0` disables purging |
| `AI_MAX_CONCURRENT` | `10` | Parallel Claude CLI sessions |
| `AI_EFFORT` | `low` | Effort level for every AI call |

### 3. Google Cloud Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing
3. Enable the **Gmail API**
4. Go to **APIs & Services > Credentials**
5. Create **OAuth 2.0 Client ID** (Web application)
6. Add `http://localhost:3000` to **Authorized JavaScript origins**
7. Add `http://localhost:3000/api/auth/callback` to **Authorized redirect URIs**
8. Go to **OAuth consent screen** and add your email as a test user

### 4. Run the App

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

1. **Connect Gmail**: Go to Settings and connect your Gmail account
2. **Generate Aggregation**: Click "Generate Weekly Aggregation" on the home page
3. **View Articles**: Browse individual articles on the Articles page
4. **Chat**: Ask questions about your articles on the Chat page
5. **Give Feedback**: Use thumbs up/down on articles to improve recommendations

If the Gmail token is missing or expired, a report is still built from the articles already stored for that window; the response's `stats.gmail` says `skipped:<reason>`. With nothing stored, the request returns 401.

## The Weekly Report

Each aggregation stores a version 2 report (`web/src/lib/ai/report-types.ts`) as JSON:

- **brief**: 3-4 sentences on the week's through-line
- **topStories**: 8-12 ranked stories, each with a headline, summary, why it matters, one area (market, tech, industry, policy) and its source articles across newsletters
- **signals**: one-line items per area for news that did not make the top stories
- **watchNext**: 2-3 trends to follow, with the evidence behind them
- **stats**: articles in, junk filtered, articles scraped, stories, model

It is written in two calls: a plan that clusters same-story articles, ranks them and assigns every article to at most one item, and a writer that turns the plan into text. A deterministic check flags any figure, multi-word name or versioned product that appears in more than one item and triggers a single revision. Older reports (v1) still render.

## Data Retention

Articles and reports are deleted 24 hours after they were ingested or created, when the app opens the database, at the start of every aggregation and hourly. The Gmail token is kept. A report embeds its sources, so it keeps rendering until it expires itself.

## Project Structure

```
web/
├── src/
│   ├── app/                    # Next.js pages and API routes
│   │   ├── api/
│   │   │   ├── aggregation/    # Aggregation endpoints
│   │   │   ├── auth/           # Google OAuth endpoints
│   │   │   ├── chat/           # Chat Q&A endpoint
│   │   │   └── feedback/       # Article feedback endpoint
│   │   ├── articles/           # Articles list page
│   │   ├── chat/               # Chat interface page
│   │   └── settings/           # Settings page
│   ├── components/             # React components
│   ├── lib/
│   │   ├── ai/                 # Claude integration
│   │   │   ├── client.ts       # Isolated Claude CLI client (JSON schema output, retries)
│   │   │   ├── digest.ts       # Per-article digests from scraped content
│   │   │   ├── report.ts       # Plan + write the v2 report
│   │   │   ├── repetition.ts   # Cross-item repetition check
│   │   │   ├── report-types.ts # ReportV2 contract
│   │   │   └── dedup.ts        # URL + title deduplication
│   │   ├── aggregation/        # Aggregation pipeline
│   │   ├── db/                 # SQLite database, junk backfill, 24h retention
│   │   ├── gmail/              # Gmail API integration
│   │   │   ├── auth.ts         # OAuth with encrypted tokens
│   │   │   ├── parser.ts       # Email ingestion orchestrator
│   │   │   └── service.ts      # Email fetching (multi-sender)
│   │   ├── parsers/            # Newsletter-specific parsers
│   │   │   ├── index.ts        # Parser registry
│   │   │   ├── types.ts        # Parser interfaces
│   │   │   ├── canonicalize.ts # URL normalization, tracking-link decoding
│   │   │   ├── junk.ts         # Footer/sponsor/referral link filter
│   │   │   ├── tldr.ts         # TL;DR parser
│   │   │   ├── notboring.ts    # Not Boring (Substack) parser
│   │   │   ├── sixpages.ts     # 6pages parser
│   │   │   └── thebatch.ts     # The Batch parser (inline)
│   │   └── scraper/            # Scraper + Readability extraction
│   └── __tests__/              # Test suite
│       ├── parsers.test.ts     # Parser unit tests
│       ├── e2e-ingestion.test.ts # E2E tests
│       └── fixtures/           # Sample newsletter HTML
└── data/                       # SQLite database files (gitignored)
```

## Supported Newsletters

| Newsletter | Sender | Extraction Method |
|------------|--------|-------------------|
| TL;DR | dan@tldrnewsletter.com | URL-based (tracking links) |
| Not Boring | notboring@substack.com | URL-based (external links) |
| 6pages | hello@6pages.com | URL-based (article links) |
| The Batch | thebatch@deeplearning.ai | Inline content (no external scraping) |

## Running Tests

```bash
cd web
npm test
```

## License

MIT
