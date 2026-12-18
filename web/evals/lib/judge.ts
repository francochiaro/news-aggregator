import { spawn } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { OUT_DIR } from './report';

export const JUDGE_MODEL = 'claude-haiku-4-5-20251001';
const MAX_CONCURRENT = 4;
const TIMEOUT_MS = 120_000;
const CACHE_DIR = path.join(OUT_DIR, 'judge-cache');

export interface JudgeRequest {
  system: string;
  schema: Record<string, unknown>;
  prompt: string;
  /** Distinguishes intentional repeat samples of the same prompt in the cache. */
  sample?: number;
}

interface CliEnvelope {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: unknown;
  total_cost_usd?: number;
}

export const judgeStats = { calls: 0, cacheHits: 0, failures: 0, costUsd: 0 };

let active = 0;
const waiters: (() => void)[] = [];

async function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return;
  }
  await new Promise<void>((resolve) => waiters.push(resolve));
  active++;
}

function release(): void {
  active--;
  waiters.shift()?.();
}

export function judgeArgs(system: string, schema: Record<string, unknown>): string[] {
  return [
    '-p',
    '--model', JUDGE_MODEL,
    '--output-format', 'json',
    '--no-session-persistence',
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--system-prompt', system,
    '--json-schema', JSON.stringify(schema),
  ];
}

function runCli(req: JudgeRequest): Promise<CliEnvelope> {
  return new Promise((resolve, reject) => {
    const proc = spawn('claude', judgeArgs(req.system, req.schema), {
      cwd: os.tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: process.env,
    });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`judge timed out after ${TIMEOUT_MS / 1000}s`));
    }, TIMEOUT_MS);
    proc.stdout.on('data', (d: Buffer) => (stdout += d.toString()));
    proc.stderr.on('data', (d: Buffer) => (stderr += d.toString()));
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`failed to spawn claude CLI: ${err.message}`));
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`claude CLI exited ${code}: ${stderr.slice(0, 500) || stdout.slice(0, 500)}`));
        return;
      }
      try {
        resolve(JSON.parse(stdout) as CliEnvelope);
      } catch {
        reject(new Error(`unparseable CLI output: ${stdout.slice(0, 300)}`));
      }
    });
    proc.stdin.write(req.prompt);
    proc.stdin.end();
  });
}

function extractStructured(env: CliEnvelope): unknown {
  if (env.is_error) throw new Error(`judge returned is_error (${env.subtype ?? 'unknown'}): ${String(env.result).slice(0, 300)}`);
  if (env.structured_output !== undefined && env.structured_output !== null) return env.structured_output;
  if (typeof env.result === 'string') return JSON.parse(env.result);
  throw new Error('judge envelope has no structured_output');
}

function cacheKey(req: JudgeRequest): string {
  return createHash('sha256')
    .update(JSON.stringify([JUDGE_MODEL, req.system, req.schema, req.prompt, req.sample ?? 0]))
    .digest('hex');
}

export async function judge<T>(req: JudgeRequest): Promise<T> {
  const file = path.join(CACHE_DIR, `${cacheKey(req)}.json`);
  if (fs.existsSync(file)) {
    judgeStats.cacheHits++;
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
  }
  await acquire();
  try {
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        judgeStats.calls++;
        const env = await runCli(req);
        judgeStats.costUsd += env.total_cost_usd ?? 0;
        const value = extractStructured(env) as T;
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(value));
        return value;
      } catch (err) {
        lastError = err;
      }
    }
    judgeStats.failures++;
    throw lastError;
  } finally {
    release();
  }
}
