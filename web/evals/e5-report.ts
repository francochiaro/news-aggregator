import { parseStructuredInsights } from '@/lib/ai/insights-types';
import { parseReportV2 } from '@/lib/ai/report-types';
import { AggregationRow, openDb } from './lib/db';
import { Repeat, Section, crossSectionRepeats } from './lib/entities';
import { judge } from './lib/judge';
import { mapPool, median } from './lib/pool';
import { EvalResult, Label, mdTable, printTable, readBaselines } from './lib/report';

const AXES = ['coherence', 'non_repetition', 'coverage', 'groundedness'] as const;
type Axis = (typeof AXES)[number];
type Rubric = Record<Axis, { score: number; justification: string }>;

const REPEAT_GATE = 1;
const AXIS_GATE = 4;
const SAMPLES = 3;
const MAX_SOURCES = 200;
// Same bounds the report writer gets for top-story excerpts (lib/ai/report.ts), so the judge sees the writer's evidence.
const EXCERPT_CHARS_PER_ARTICLE = 1800;
const EXCERPT_BUDGET = 32_000;

const JUDGE_SYSTEM = `You are an exacting editor grading a weekly news briefing generated from newsletter articles.
Score each axis from 1 (poor) to 5 (excellent) with a one-line justification:
- coherence: reads as one well-organised briefing; sections have clear, distinct jobs and flow logically.
- non_repetition: each fact, story, figure or product appears once; penalise the same item restated across sections.
- coverage: the week's biggest stories (judge from the SOURCE ARTICLES list) are present; penalise major omissions and filler.
- groundedness: every claim is supported by the SOURCE ARTICLES (titles, digests, key facts and excerpts); penalise invented facts, numbers or causal claims.
Be strict and consistent: a 5 means you would publish it unchanged. Respond via the structured output.`;

const axisSchema = {
  type: 'object',
  properties: {
    score: { type: 'integer', minimum: 1, maximum: 5 },
    justification: { type: 'string' },
  },
  required: ['score', 'justification'],
  additionalProperties: false,
};

const JUDGE_SCHEMA = {
  type: 'object',
  properties: Object.fromEntries(AXES.map((a) => [a, axisSchema])),
  required: [...AXES],
  additionalProperties: false,
};

export function normalizeSections(agg: AggregationRow): { format: 'v1' | 'v2' | 'prose'; sections: Section[] } {
  const v2 = parseReportV2(agg.insights);
  if (v2) {
    const sections: Section[] = [{ key: 'brief', text: v2.brief }];
    for (const s of v2.topStories) sections.push({ key: `story:${s.id}`, text: [s.headline, s.summary, s.whyItMatters].join('\n') });
    for (const area of ['market', 'tech', 'industry', 'policy'] as const) {
      sections.push({ key: `signals.${area}`, text: (v2.signals[area] ?? []).map((x) => x.text).join('\n') });
    }
    sections.push({ key: 'watchNext', text: v2.watchNext.map((w) => `${w.trend}: ${w.evidence}`).join('\n') });
    return { format: 'v2', sections };
  }
  const v1 = parseStructuredInsights(agg.insights);
  if (v1) {
    return {
      format: 'v1',
      sections: [
        { key: 'brief', text: agg.summary },
        {
          key: 'overview',
          text: [v1.executiveOverview.mainInsight, ...v1.executiveOverview.keyThemes.map((t) => t.name), ...v1.executiveOverview.emergingTrends].join('\n'),
        },
        { key: 'market', text: [v1.marketMoves.summary, ...v1.marketMoves.bullets].join('\n') },
        { key: 'tech', text: [v1.techShifts.summary, ...v1.techShifts.bullets].join('\n') },
        {
          key: 'industry',
          text: [v1.industryImpact.summary, ...v1.industryImpact.industries.flatMap((i) => [i.name, ...i.bullets])].join('\n'),
        },
        { key: 'policy', text: [v1.policySignals.summary, ...v1.policySignals.bullets].join('\n') },
      ],
    };
  }
  return { format: 'prose', sections: [{ key: 'brief', text: agg.summary }] };
}

interface SourceRow {
  id: number;
  title: string;
  summary: string;
  ai_summary: string | null;
  ai_meta: string | null;
  content: string | null;
  scrape_status: string | null;
}

function keyFacts(aiMeta: string | null): string[] {
  try {
    const facts = aiMeta ? JSON.parse(aiMeta)?.keyFacts : null;
    return Array.isArray(facts) ? facts.filter((f: unknown) => typeof f === 'string') : [];
  } catch {
    return [];
  }
}

function sourceEvidence(sources: SourceRow[], excerptIds: Set<number>): string {
  let budget = EXCERPT_BUDGET;
  return sources
    .map((s) => {
      const lines = [`- [${s.id}] ${s.title} — ${(s.ai_summary || s.summary || '').replace(/\s+/g, ' ')}`];
      const facts = keyFacts(s.ai_meta);
      if (facts.length) lines.push(`  facts: ${facts.join(' | ')}`);
      const usable = s.content && (s.scrape_status === 'ok' || s.scrape_status === 'inline');
      if (usable && excerptIds.has(s.id) && budget > 0) {
        const excerpt = s.content!.slice(0, Math.min(EXCERPT_CHARS_PER_ARTICLE, budget)).replace(/\s+/g, ' ');
        budget -= excerpt.length;
        lines.push(`  excerpt: """${excerpt}"""`);
      }
      return lines.join('\n');
    })
    .join('\n');
}

function loadSources(agg: AggregationRow, db: Awaited<ReturnType<typeof openDb>>): SourceRow[] {
  const linked = db
    .prepare(
      `SELECT a.id, a.title, a.summary, a.ai_summary, a.ai_meta, a.content, a.scrape_status FROM aggregation_articles aa
       JOIN articles a ON a.id = aa.article_id
       WHERE aa.aggregation_id = ? AND COALESCE(a.is_junk, 0) = 0
       ORDER BY a.id`,
    )
    .all(agg.id) as SourceRow[];
  if (linked.length > 0) return linked;
  return db
    .prepare(
      `SELECT id, title, summary, ai_summary, ai_meta, content, scrape_status FROM articles
       WHERE newsletter_date BETWEEN ? AND ? AND COALESCE(is_junk, 0) = 0 ORDER BY id`,
    )
    .all(agg.start_date, agg.end_date) as SourceRow[];
}

export async function runE5(label: Label, opts: { aggregationId?: number } = {}): Promise<EvalResult> {
  const db = await openDb();
  const agg = (
    opts.aggregationId
      ? db.prepare('SELECT * FROM aggregations WHERE id = ?').get(opts.aggregationId)
      : db.prepare('SELECT * FROM aggregations ORDER BY id DESC LIMIT 1').get()
  ) as AggregationRow | undefined;
  if (!agg) throw new Error(`aggregation ${opts.aggregationId ?? '(latest)'} not found`);

  const { format, sections } = normalizeSections(agg);
  const repeats: Repeat[] = crossSectionRepeats(sections);
  const sources = loadSources(agg, db);
  const shown = sources.slice(0, MAX_SOURCES);

  const reportText = sections.map((s) => `## ${s.key}\n${s.text}`).join('\n\n');
  const v2 = parseReportV2(agg.insights);
  const excerptIds = new Set(v2 ? v2.topStories.flatMap((story) => story.sources.slice(0, 2).map((src) => src.articleId)) : []);
  const sourceText = sourceEvidence(shown, excerptIds);
  const prompt = `REPORT (aggregation ${agg.id}, window ${agg.start_date}..${agg.end_date}, format ${format}):\n\n${reportText}\n\nSOURCE ARTICLES (${shown.length} of ${sources.length}, title — digest or newsletter blurb, key facts, and for top-story sources the scraped excerpt the writer saw):\n${sourceText}`;

  const samples = await mapPool(Array.from({ length: SAMPLES }, (_, i) => i), SAMPLES, (i) =>
    judge<Rubric>({ system: JUDGE_SYSTEM, schema: JUDGE_SCHEMA, prompt, sample: i }).catch(() => null),
  );
  const ok = samples.filter((s): s is Rubric => s !== null);
  const scores = Object.fromEntries(AXES.map((a) => [a, median(ok.map((s) => s[a].score))])) as Record<Axis, number | null>;
  const justifications = Object.fromEntries(AXES.map((a) => [a, ok.map((s) => s[a].justification)])) as Record<Axis, string[]>;
  const valid = AXES.map((a) => scores[a]).filter((x): x is number => x !== null);
  const meanScore = valid.length === AXES.length ? valid.reduce((n, x) => n + x, 0) / valid.length : null;

  console.log(`\nE5 report cohesion — aggregation ${agg.id} (${format}, ${agg.start_date}..${agg.end_date}, ${sections.length} sections, ${sources.length} source articles, ${ok.length}/${SAMPLES} judge samples)`);
  const headers = ['metric', 'value'];
  const tableRows: (string | number | null)[][] = [
    ['crossSectionRepeats', repeats.length],
    ...AXES.map((a) => [a, scores[a]]),
    ['rubric mean', meanScore === null ? null : meanScore.toFixed(2)],
  ];
  printTable(headers, tableRows);
  const worst = repeats.slice(0, 10);
  if (worst.length) console.log('worst repeats:', worst.map((r) => `${r.entity} [${r.sections.join(', ')}]`).join('; '));

  const baseline = readBaselines().e5?.headline;
  let gate: EvalResult['gate'] = 'N/A';
  let gateDescription = `crossSectionRepeats <= ${REPEAT_GATE}, every rubric axis >= ${AXIS_GATE}, and better than baseline`;
  if (label === 'new') {
    const meetsAbsolute = repeats.length <= REPEAT_GATE && AXES.every((a) => (scores[a] ?? 0) >= AXIS_GATE);
    const baselineMean = typeof baseline?.rubricMean === 'number' ? baseline.rubricMean : null;
    const beatsBaseline =
      baselineMean !== null &&
      meanScore !== null &&
      meanScore > baselineMean &&
      AXES.every((a) => (scores[a] ?? 0) >= Number(baseline?.[a] ?? 0));
    gate = meetsAbsolute && beatsBaseline ? 'PASS' : 'FAIL';
    if (baselineMean === null) gateDescription += ' (no baseline recorded)';
    else gateDescription += ` (baseline mean ${baselineMean.toFixed(2)}, repeats ${baseline?.crossSectionRepeats})`;
  } else {
    gateDescription += ' (baseline run: recorded, not gated)';
  }
  console.log(`E5 gate: ${gate} (${gateDescription})`);

  const markdown = [
    mdTable(headers, tableRows),
    `\n### Judge justifications (${ok.length} samples)\n`,
    ...AXES.map((a) => `- **${a}** (median ${scores[a] ?? 'n/a'}): ${justifications[a].join(' / ')}`),
    `\n### Cross-section repeats (${repeats.length})\n`,
    repeats.length ? mdTable(['entity', 'sections'], repeats.map((r) => [r.entity, r.sections.join(', ')])) : 'None.',
  ].join('\n');

  return {
    eval: 'e5',
    label,
    gate,
    gateDescription,
    headline: {
      aggregationId: agg.id,
      format,
      sections: sections.length,
      crossSectionRepeats: repeats.length,
      ...scores,
      rubricMean: meanScore,
      judgeSamples: ok.length,
    },
    details: { aggregationId: agg.id, sections: sections.map((s) => s.key), repeats, samples: ok, sourcesShown: shown.length, sourcesTotal: sources.length },
    markdown,
  };
}
