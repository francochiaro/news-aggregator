import { runE1 } from './e1-junk';
import { runE3 } from './e3-scrape';
import { runE4 } from './e4-summary';
import { runE5 } from './e5-report';
import { judgeStats } from './lib/judge';
import { EvalResult, Label, recordBaseline, writeReport } from './lib/report';

const EVALS = ['e1', 'e3', 'e4', 'e5'] as const;
type EvalName = (typeof EVALS)[number];

process.env.RETENTION_HOURS = '0';

const USAGE = `usage: DATABASE_PATH=<copy.db> tsx evals/run.ts <e1|e3|e4|e5|all> [--label baseline|new] [--agg <aggregationId>] [--refetch]
  DATABASE_PATH     required; a copy of the newsletter DB (web/data/ is refused). RETENTION_HOURS is forced to 0 so the
                    app's retention purge never deletes the historical rows evals depend on.
  --label baseline  record headline numbers into evals/baselines.json (E3 runs the legacy extractor only)
  --label new       default; gates the new pipeline (exit code 1 if any gate fails)
  --agg <id>        E5 aggregation to evaluate (default: latest)
  --refetch         E3: ignore the HTML cache and fetch pages again`;

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  let label: Label = 'new';
  let aggregationId: number | undefined;
  let refetch = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--label') {
      const v = argv[++i];
      if (v !== 'baseline' && v !== 'new') throw new Error(`invalid --label ${v}`);
      label = v;
    } else if (a === '--agg') {
      aggregationId = Number(argv[++i]);
      if (!Number.isInteger(aggregationId)) throw new Error('--agg expects an integer id');
    } else if (a === '--refetch') {
      refetch = true;
    } else if (a === '--help' || a === '-h') {
      console.log(USAGE);
      process.exit(0);
    } else {
      positional.push(a);
    }
  }
  const target = positional[0] ?? 'all';
  if (target !== 'all' && !EVALS.includes(target as EvalName)) throw new Error(`unknown eval "${target}"\n${USAGE}`);
  const evals: EvalName[] = target === 'all' ? [...EVALS] : [target as EvalName];
  return { evals, label, aggregationId, refetch };
}

async function main() {
  const { evals, label, aggregationId, refetch } = parseArgs(process.argv.slice(2));
  const results: EvalResult[] = [];
  for (const name of evals) {
    const result =
      name === 'e1'
        ? await runE1(label)
        : name === 'e3'
          ? await runE3(label, { refetch })
          : name === 'e4'
            ? await runE4(label)
            : await runE5(label, { aggregationId });
    const paths = writeReport(result);
    if (label === 'baseline' && !(name === 'e4' && result.gate === 'N/A')) recordBaseline(result);
    console.log(`report: ${paths.md}`);
    results.push(result);
  }

  console.log(`\nSummary (${label})`);
  for (const r of results) console.log(`  ${r.eval}: ${r.gate}  — ${r.gateDescription}`);
  console.log(`judge: ${judgeStats.calls} CLI calls, ${judgeStats.cacheHits} cache hits, ${judgeStats.failures} failures, ~$${judgeStats.costUsd.toFixed(3)} list-price equivalent`);
  if (label === 'new' && results.some((r) => r.gate === 'FAIL')) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
