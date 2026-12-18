import { spawn } from 'child_process';
import os from 'os';

export const MODEL = process.env.CLAUDE_MODEL ?? 'claude-sonnet-5';

const MAX_CONCURRENT = Math.max(1, Number(process.env.AI_MAX_CONCURRENT ?? 10));
const CALL_TIMEOUT_MS = 240_000;
const MAX_ATTEMPTS = 2;
const MAX_SYSTEM_PROMPT_ARG_CHARS = 100_000;

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export const AI_EFFORT = (process.env.AI_EFFORT ?? 'low') as Effort;

export interface ClaudeCallOptions {
  label?: string;
  effort?: Effort;
}

interface CliEnvelope {
  type?: string;
  subtype?: string;
  is_error?: boolean;
  result?: string;
  structured_output?: unknown;
  total_cost_usd?: number;
}

export interface AiCallStats {
  calls: number;
  failures: number;
  retries: number;
  totalMs: number;
  costUsd: number;
}

const stats: AiCallStats = { calls: 0, failures: 0, retries: 0, totalMs: 0, costUsd: 0 };

export function getAiCallStats(): AiCallStats {
  return { ...stats };
}

let activeRequests = 0;
const waitQueue: (() => void)[] = [];

async function acquireSemaphore(): Promise<void> {
  if (activeRequests < MAX_CONCURRENT) {
    activeRequests++;
    return;
  }
  return new Promise<void>((resolve) => {
    waitQueue.push(() => {
      activeRequests++;
      resolve();
    });
  });
}

function releaseSemaphore(): void {
  activeRequests--;
  const next = waitQueue.shift();
  if (next) next();
}

function childEnv(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.CLAUDECODE;
  return env;
}

/**
 * One isolated `claude -p` run: no tools, no MCP servers, no settings/CLAUDE.md, no session
 * persistence, cwd in the OS temp dir so project files are never in scope.
 */
function runCli(system: string, user: string, extraArgs: string[], label: string): Promise<CliEnvelope> {
  const args = [
    '-p',
    '--output-format', 'json',
    '--no-session-persistence',
    '--model', MODEL,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    ...extraArgs,
  ];

  let stdin = user;
  if (system && system.length <= MAX_SYSTEM_PROMPT_ARG_CHARS) {
    args.push('--system-prompt', system);
  } else if (system) {
    args.push('--system-prompt', 'Follow the instructions in the <instructions> block of the user message.');
    stdin = `<instructions>\n${system}\n</instructions>\n\n${user}`;
  }

  return new Promise<CliEnvelope>((resolve, reject) => {
    const proc = spawn('claude', args, {
      cwd: os.tmpdir(),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: childEnv(),
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;

    const timer = setTimeout(() => {
      timedOut = true;
      proc.kill('SIGKILL');
    }, CALL_TIMEOUT_MS);

    proc.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });
    proc.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to spawn Claude CLI: ${err.message}. Is 'claude' installed and in PATH?`));
    });

    proc.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        reject(new Error(`[${label}] Claude CLI timed out after ${CALL_TIMEOUT_MS / 1000}s`));
        return;
      }

      let envelope: CliEnvelope;
      try {
        envelope = JSON.parse(stdout) as CliEnvelope;
      } catch {
        reject(new Error(`[${label}] Claude CLI exited with code ${code}, unparseable output: ${(stderr || stdout).slice(0, 500)}`));
        return;
      }

      if (typeof envelope.total_cost_usd === 'number') stats.costUsd += envelope.total_cost_usd;
      if (code !== 0 || envelope.is_error || (envelope.subtype && envelope.subtype !== 'success')) {
        const detail = envelope.result || stderr || `subtype=${envelope.subtype}`;
        reject(new Error(`[${label}] Claude CLI error (code ${code}, ${envelope.subtype ?? 'unknown'}): ${String(detail).slice(0, 500)}`));
        return;
      }
      resolve(envelope);
    });

    proc.stdin.write(stdin);
    proc.stdin.end();
  });
}

async function withRetry<T>(label: string, attempt: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let i = 1; i <= MAX_ATTEMPTS; i++) {
    await acquireSemaphore();
    const started = Date.now();
    try {
      stats.calls++;
      const value = await attempt();
      const duration = Date.now() - started;
      stats.totalMs += duration;
      console.log(`[AI] ${label} model=${MODEL} ${duration}ms ok${i > 1 ? ` (attempt ${i})` : ''}`);
      return value;
    } catch (error) {
      const duration = Date.now() - started;
      stats.totalMs += duration;
      stats.failures++;
      lastError = error;
      console.warn(`[AI] ${label} model=${MODEL} ${duration}ms failed (attempt ${i}/${MAX_ATTEMPTS}): ${error instanceof Error ? error.message : error}`);
      if (i < MAX_ATTEMPTS) stats.retries++;
    } finally {
      releaseSemaphore();
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/**
 * Structured call: the CLI validates the reply against `schema` (--json-schema) and returns it in
 * `structured_output`. `validate` can reject semantically wrong output, which counts as a failed
 * attempt and triggers the single retry.
 */
export async function callClaudeJson<T>(
  system: string,
  user: string,
  schema: object,
  options: ClaudeCallOptions & { validate?: (value: T) => string | null } = {}
): Promise<T> {
  const label = options.label ?? 'json';
  const extraArgs = ['--json-schema', JSON.stringify(schema)];
  if (options.effort) extraArgs.push('--effort', options.effort);

  return withRetry(label, async () => {
    const envelope = await runCli(system, user, extraArgs, label);
    let value: unknown = envelope.structured_output;
    if (value === undefined && typeof envelope.result === 'string') {
      try {
        value = JSON.parse(envelope.result);
      } catch {
        throw new Error(`[${label}] no structured output in reply`);
      }
    }
    if (value === undefined || value === null) {
      throw new Error(`[${label}] empty structured output`);
    }
    const problem = options.validate?.(value as T) ?? null;
    if (problem) {
      throw new Error(`[${label}] invalid output: ${problem}`);
    }
    return value as T;
  });
}

/**
 * Plain-text call with a separate system prompt.
 */
export async function callClaudeText(system: string, user: string, options: ClaudeCallOptions = {}): Promise<string> {
  const label = options.label ?? 'text';
  const extraArgs = options.effort ? ['--effort', options.effort] : [];
  return withRetry(label, async () => {
    const envelope = await runCli(system, user, extraArgs, label);
    return (envelope.result ?? '').trim();
  });
}

/**
 * Estimate token count for a string (rough approximation)
 * ~4 characters per token for English text
 */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Split text into chunks that fit within token limit
 */
export function chunkText(text: string, maxTokens: number): string[] {
  const maxChars = maxTokens * 4;
  const chunks: string[] = [];

  const paragraphs = text.split(/\n\n+/);
  let currentChunk = '';

  for (const para of paragraphs) {
    if (currentChunk.length + para.length < maxChars) {
      currentChunk += (currentChunk ? '\n\n' : '') + para;
    } else {
      if (currentChunk) {
        chunks.push(currentChunk);
      }
      if (para.length >= maxChars) {
        const sentences = para.split(/(?<=[.!?])\s+/);
        currentChunk = '';
        for (const sentence of sentences) {
          if (currentChunk.length + sentence.length < maxChars) {
            currentChunk += (currentChunk ? ' ' : '') + sentence;
          } else {
            if (currentChunk) {
              chunks.push(currentChunk);
            }
            currentChunk = sentence;
          }
        }
      } else {
        currentChunk = para;
      }
    }
  }

  if (currentChunk) {
    chunks.push(currentChunk);
  }

  return chunks;
}

/**
 * Chat completion over the CLI. The system message becomes the CLI system prompt; the rest of
 * the conversation is sent as a transcript. maxTokens/temperature are accepted for API
 * compatibility but the CLI does not expose them.
 */
export async function createChatCompletion(
  messages: { role: string; content: string }[],
  options: {
    maxTokens?: number;
    temperature?: number;
  } = {}
): Promise<string> {
  void options;
  const system = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const turns = messages.filter(m => m.role !== 'system');

  const transcript = turns.length === 1 && turns[0].role === 'user'
    ? turns[0].content
    : turns
        .map(m => (m.role === 'assistant' ? `Assistant: ${m.content}` : `Human: ${m.content}`))
        .join('\n\n') + '\n\nRespond to the last Human message as the Assistant. Reply with the answer only.';

  return callClaudeText(system, transcript, { label: 'chat' });
}
