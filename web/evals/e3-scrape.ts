import { getArticles } from './lib/db';
import { domainOf, fetchPage, FetchedPage } from './lib/fetch';
import { judge } from './lib/judge';
import { extractArticleContent } from './lib/legacy-extractor';
import { mapPool, median, pct, ratio } from './lib/pool';
import { EvalResult, Label, importOptional, mdTable, printTable, readDataset } from './lib/report';

interface ExtractModule {
  extractMainContent?: (html: string, url: string) => { text: string; title?: string } | null;
}

type Verdict = 'yes' | 'partial' | 'no';

interface ExtractorRun {
  length: number;
  boilerplate: string[];
  verdict: Verdict | null;
  reason: string;
  error?: string;
}

interface PageResult {
  articleId: number;
  domain: string;
  reachable: boolean;
  fetchError?: string;
  extractors: Record<string, ExtractorRun>;
}

const BODY_GATE = 0.75;
const JUDGE_CHARS = 3000;

const BOILERPLATE: [string, RegExp][] = [
  ['text-settings', /Text settings|Story text Size/i],
  ['key-points', /Key Points In this article/i],
  ['subscribe', /\bsubscribe\b|sign up for (?:our|the) newsletter/i],
  ['cookie', /cookie (?:policy|settings|preferences)|accept (?:all )?cookies|use(?:s)? cookies/i],
  ['sign-in', /\bsign in\b|\blog in\b|create (?:a free |an )?account/i],
  ['paywall', /subscribers only|to continue reading|already a subscriber/i],
  ['skip-nav', /skip to (?:main )?content|\badvertisement\b/i],
  ['share', /share (?:this|on) (?:article|story|facebook|twitter|linkedin)|copy link/i],
  ['related', /related (?:articles|stories|content)|most popular|recommended for you/i],
];

const JUDGE_SYSTEM = `You grade web-page text extraction. You receive an article's headline (from a newsletter), the full length of the text an extractor pulled from the linked page, and an excerpt of that text.
The excerpt is cut by the grader at ${JUDGE_CHARS} characters, so it ending mid-sentence is expected and must not be penalised.
Answer "yes" if the text is predominantly the main body of that article (minor leftover navigation, bylines or share buttons are fine).
Answer "partial" if it holds only a fragment of the body (e.g. a teaser, key points or a single paragraph when the full extraction is short) or the body is buried in substantial unrelated boilerplate (newsletter promos, menus, related-story lists).
Answer "no" if it is not the article body: navigation, cookie/consent text, login or paywall walls, error pages, a product landing page, or unrelated content.
Respond via the structured output.`;

const JUDGE_SCHEMA = {
  type: 'object',
  properties: {
    verdict: { type: 'string', enum: ['yes', 'partial', 'no'] },
    reason: { type: 'string', description: 'One short sentence.' },
  },
  required: ['verdict', 'reason'],
  additionalProperties: false,
};

function boilerplateHits(text: string): string[] {
  return BOILERPLATE.filter(([, re]) => re.test(text)).map(([name]) => name);
}

async function runExtractor(text: string | null, headline: string, domain: string, error?: string): Promise<ExtractorRun> {
  const body = (text ?? '').trim();
  if (!body) return { length: 0, boilerplate: [], verdict: 'no', reason: error ?? 'empty extraction', error };
  const verdict = await judge<{ verdict: Verdict; reason: string }>({
    system: JUDGE_SYSTEM,
    schema: JUDGE_SCHEMA,
    prompt: `Headline: ${headline}\nSite: ${domain}\nFull extracted length: ${body.length} chars\n\nExcerpt (first ${Math.min(JUDGE_CHARS, body.length)} chars):\n"""\n${body.slice(0, JUDGE_CHARS)}\n"""`,
  }).catch((err: unknown) => ({ verdict: null, reason: `judge failed: ${err instanceof Error ? err.message : String(err)}` }));
  return { length: body.length, boilerplate: boilerplateHits(body), verdict: verdict.verdict, reason: verdict.reason };
}

export async function runE3(label: Label, opts: { refetch?: boolean } = {}): Promise<EvalResult> {
  const sample = readDataset<{ articleIds: number[] }>('scrape-sample.json').articleIds;
  const rows = await getArticles(sample);
  const mod = label === 'baseline' ? null : await importOptional<ExtractModule>('@/lib/scraper/extract');
  const extractNew = mod?.extractMainContent;
  const extractorNames = ['legacy', ...(typeof extractNew === 'function' ? ['new'] : [])];

  const pages: FetchedPage[] = await mapPool(sample, 6, (id) => {
    const row = rows.get(id);
    return row
      ? fetchPage(id, row.source_url, opts.refetch)
      : Promise.resolve({ ok: false, status: null, finalUrl: '', html: '', error: 'article missing from DB', fromCache: false });
  });

  const results: PageResult[] = await mapPool(sample, 4, async (id, i) => {
    const page = pages[i];
    const headline = rows.get(id)?.title ?? '';
    const domain = domainOf(page.finalUrl);
    const extractors: Record<string, ExtractorRun> = {};
    if (!page.ok) {
      for (const name of extractorNames) extractors[name] = { length: 0, boilerplate: [], verdict: null, reason: 'unreachable' };
      return { articleId: id, domain, reachable: false, fetchError: page.error, extractors };
    }
    extractors.legacy = await runExtractor(extractArticleContent(page.html).content, headline, domain);
    if (typeof extractNew === 'function') {
      let text: string | null = null;
      let error: string | undefined;
      try {
        text = extractNew(page.html, page.finalUrl)?.text ?? null;
      } catch (err) {
        error = `extractMainContent threw: ${err instanceof Error ? err.message : String(err)}`;
      }
      extractors.new = await runExtractor(text, headline, domain, error);
    }
    return { articleId: id, domain, reachable: true, extractors };
  });

  const reachable = results.filter((r) => r.reachable);
  const summaryRows = extractorNames.map((name) => {
    const runs = reachable.map((r) => r.extractors[name]);
    const yes = runs.filter((r) => r.verdict === 'yes').length;
    const partial = runs.filter((r) => r.verdict === 'partial').length;
    const no = runs.filter((r) => r.verdict === 'no').length;
    const judgeFailed = runs.filter((r) => r.verdict === null).length;
    return {
      name,
      yes,
      partial,
      no,
      judgeFailed,
      yesRate: ratio(yes, runs.length),
      medianLength: median(runs.map((r) => r.length)),
      withBoilerplate: runs.filter((r) => r.boilerplate.length > 0).length,
      boilerplateHits: runs.reduce((n, r) => n + r.boilerplate.length, 0),
    };
  });

  const headers = ['extractor', 'reachable', 'yes', 'partial', 'no', 'body=yes', 'median len', 'pages w/ boilerplate', 'boilerplate hits'];
  const tableRows = summaryRows.map((s) => [
    s.name,
    `${reachable.length}/${sample.length}`,
    s.yes,
    s.partial,
    s.no,
    pct(s.yes, reachable.length),
    s.medianLength === null ? null : Math.round(s.medianLength),
    s.withBoilerplate,
    s.boilerplateHits,
  ]);
  console.log(`\nE3 scrape quality — ${sample.length} sampled pages, ${reachable.length} reachable`);
  printTable(headers, tableRows);
  if (label !== 'baseline' && typeof extractNew !== 'function') {
    console.log('extractMainContent: extractor not implemented (@/lib/scraper/extract not found)');
  }

  const newSummary = summaryRows.find((s) => s.name === 'new');
  const gate = newSummary ? ((newSummary.yesRate ?? 0) >= BODY_GATE ? 'PASS' : 'FAIL') : label === 'baseline' ? 'N/A' : 'FAIL';
  const gateDescription = `new extractor body=yes on >= ${BODY_GATE * 100}% of reachable pages${newSummary ? '' : label === 'baseline' ? ' (baseline run: legacy only)' : '; extractor not implemented'}`;
  console.log(`E3 gate: ${gate} (${gateDescription})`);

  const pageHeaders = ['articleId', 'domain', 'fetch', ...extractorNames.flatMap((n) => [`${n} len`, `${n} boilerplate`, `${n} verdict`])];
  const pageRows = results.map((r) => [
    r.articleId,
    r.domain,
    r.reachable ? 'ok' : r.fetchError ?? 'failed',
    ...extractorNames.flatMap((n) => [r.extractors[n].length, r.extractors[n].boilerplate.join(',') || '-', r.extractors[n].verdict ?? '-']),
  ]);
  const legacy = summaryRows[0];

  return {
    eval: 'e3',
    label,
    gate,
    gateDescription,
    headline: {
      sampled: sample.length,
      reachable: reachable.length,
      legacyBodyYesRate: legacy.yesRate,
      legacyYes: legacy.yes,
      legacyPartial: legacy.partial,
      legacyNo: legacy.no,
      legacyMedianLength: legacy.medianLength,
      legacyPagesWithBoilerplate: legacy.withBoilerplate,
      newBodyYesRate: newSummary?.yesRate ?? null,
      newPagesWithBoilerplate: newSummary?.withBoilerplate ?? null,
    },
    details: { summary: summaryRows, pages: results },
    markdown: `${mdTable(headers, tableRows)}\n\n### Per page\n\n${mdTable(pageHeaders, pageRows)}`,
  };
}
