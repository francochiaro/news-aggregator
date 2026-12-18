import fs from 'fs';
import path from 'path';

export const EVALS_DIR = path.resolve(__dirname, '..');
export const OUT_DIR = path.join(EVALS_DIR, 'out');
export const DATASETS_DIR = path.join(EVALS_DIR, 'datasets');
const BASELINES_FILE = path.join(EVALS_DIR, 'baselines.json');

export type Label = 'baseline' | 'new';
export type GateStatus = 'PASS' | 'FAIL' | 'N/A';

export interface EvalResult {
  eval: string;
  label: Label;
  gate: GateStatus;
  gateDescription: string;
  /** Numbers-only summary, safe to commit to baselines.json. */
  headline: Record<string, number | string | null>;
  details: unknown;
  markdown: string;
}

export function timestamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export function writeReport(result: EvalResult): { json: string; md: string } {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const base = path.join(OUT_DIR, `${result.eval}-${timestamp()}`);
  const json = `${base}.json`;
  const md = `${base}.md`;
  const { markdown, ...rest } = result;
  fs.writeFileSync(json, JSON.stringify({ ...rest, generatedAt: new Date().toISOString() }, null, 2));
  fs.writeFileSync(md, `# ${result.eval} (${result.label})\n\nGate: **${result.gate}** (${result.gateDescription})\n\n${markdown}\n`);
  return { json, md };
}

type Baselines = Record<string, { recordedAt: string; headline: EvalResult['headline'] }>;

export function readBaselines(): Baselines {
  if (!fs.existsSync(BASELINES_FILE)) return {};
  return JSON.parse(fs.readFileSync(BASELINES_FILE, 'utf8')) as Baselines;
}

export function recordBaseline(result: EvalResult): void {
  const all = readBaselines();
  all[result.eval] = { recordedAt: new Date().toISOString().slice(0, 10), headline: result.headline };
  fs.writeFileSync(BASELINES_FILE, `${JSON.stringify(all, null, 2)}\n`);
}

export function mdTable(headers: string[], rows: (string | number | null)[][]): string {
  const cell = (v: string | number | null) => (v === null ? 'n/a' : String(v).replace(/\|/g, '\\|'));
  return [
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`),
  ].join('\n');
}

export function printTable(headers: string[], rows: (string | number | null)[][]): void {
  const cells = [headers, ...rows.map((r) => r.map((v) => (v === null ? 'n/a' : String(v))))];
  const widths = headers.map((_, i) => Math.max(...cells.map((r) => (r[i] ?? '').length)));
  const line = (r: string[]) => r.map((v, i) => v.padEnd(widths[i])).join('  ');
  console.log(line(cells[0]));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const r of cells.slice(1)) console.log(line(r));
}

export function readDataset<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATASETS_DIR, name), 'utf8')) as T;
}

// tsx only rewrites tsconfig path aliases in literal specifiers, so runtime-computed ones are mapped by hand.
export async function importOptional<T>(specifier: string): Promise<T | null> {
  const target = specifier.startsWith('@/') ? path.join(EVALS_DIR, '..', 'src', specifier.slice(2)) : specifier;
  try {
    return (await import(target)) as T;
  } catch (err) {
    const code = (err as { code?: string }).code;
    const message = err instanceof Error ? err.message : String(err);
    const missingItself = message.includes(specifier.replace(/^@\//, ''));
    if (missingItself && (code === 'ERR_MODULE_NOT_FOUND' || code === 'MODULE_NOT_FOUND' || /Cannot find module/.test(message))) {
      return null;
    }
    throw err;
  }
}
