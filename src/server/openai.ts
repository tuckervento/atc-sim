// The interpreter's language model: gpt-6-luna on OpenAI's Responses API (Phase 0's pick, Q
// 2026-11-14: prompt context, strict JSON, explicit cache breakpoint, no reasoning). The request
// is the one spikes/voice-loop/live/interp.ts body() sends, field for field: Phase 0's accuracy
// and latency were measured with it. This file only carries text; the prompt, the schema and
// reading the answer belong to the interpreter (2.3).

import { describeError, redact, USER_AGENT } from './env.ts';
import { connectionCount } from './net.ts';
import type { InterpretRequest, InterpretResult, Interpreter } from './services.ts';
import { openaiUsd } from './spend.ts';
import { onHost } from './warm.ts';

export const MODEL = 'gpt-6-luna';
export const HOST = 'api.openai.com';
const URL = `https://${HOST}/v1/responses`;
const TIMEOUT_MS = 15_000;
const MAX_OUTPUT_TOKENS = 1024;

export interface OpenAiOptions {
  key: string;
  /** Injected in tests; Node's fetch otherwise. */
  fetch?: typeof fetch;
}

/** The request body, in the spike's field order. */
function body(request: InterpretRequest): Record<string, unknown> {
  const out: Record<string, unknown> = {
    model: MODEL,
    reasoning: { effort: 'none' },
    store: false,
    max_output_tokens: MAX_OUTPUT_TOKENS,
    input: [
      { role: 'developer', content: [{ type: 'input_text', text: request.prompt, prompt_cache_breakpoint: { mode: 'explicit' } }] },
      { role: 'user', content: [{ type: 'input_text', text: `${request.context}\n\nTranscript: "${request.transcript}"` }] },
    ],
  };
  if (request.schema !== null) out.text = { format: { type: 'json_schema', name: 'transmission', schema: request.schema, strict: true } };
  out.prompt_cache_options = { mode: 'explicit' };
  return out;
}

interface ResponsesBody {
  status?: unknown;
  error?: { message?: string };
  output?: Array<{ type: string; content?: Array<{ type: string; text?: string }> }>;
  usage?: { input_tokens?: number; output_tokens?: number; input_tokens_details?: { cached_tokens?: number; cache_write_tokens?: number } };
}

export function openaiInterpreter(options: OpenAiOptions): Interpreter {
  const doFetch = options.fetch ?? fetch;
  const keys = [options.key];
  const fail = (message: string): never => {
    throw new Error(`interpreter: ${redact(message, keys)}`);
  };
  return {
    async interpret(request: InterpretRequest): Promise<InterpretResult> {
      const before = connectionCount(HOST);
      const t0 = performance.now();
      let status: number;
      let text: string;
      let serverHeader: string | null;
      try {
        ({ status, text, serverHeader } = await onHost(HOST, async () => {
          const r = await doFetch(URL, {
            method: 'POST',
            headers: { Authorization: `Bearer ${options.key}`, 'Content-Type': 'application/json', 'User-Agent': USER_AGENT },
            body: JSON.stringify(body(request)),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
          return { status: r.status, text: await r.text(), serverHeader: r.headers.get('openai-processing-ms') };
        }));
      } catch (err) {
        return fail(describeError(err, keys));
      }
      const ms = performance.now() - t0;
      let json: ResponsesBody;
      try {
        json = JSON.parse(text) as ResponsesBody;
      } catch {
        return fail(`HTTP ${status}, body isn't JSON: ${text}`);
      }
      if (status < 200 || status >= 300) return fail(`HTTP ${status}: ${json.error?.message ?? text}`);
      if (json.status !== 'completed') return fail(`response status ${String(json.status)}, not completed`);
      const parts: string[] = [];
      for (const item of json.output ?? []) {
        if (item.type !== 'message') continue;
        for (const c of item.content ?? []) if (c.type === 'output_text' && typeof c.text === 'string') parts.push(c.text);
      }
      const answer = parts.join('');
      if (answer === '') return fail('a completed response with no output text');
      const u = json.usage ?? {};
      const cached = u.input_tokens_details?.cached_tokens ?? 0;
      const written = u.input_tokens_details?.cache_write_tokens ?? 0;
      const usd = openaiUsd({ uncached: (u.input_tokens ?? 0) - cached - written, cacheRead: cached, cacheWrite: written, output: u.output_tokens ?? 0 });
      const serverMs = serverHeader !== null && Number.isFinite(Number(serverHeader)) ? Number(serverHeader) : null;
      return { text: answer, ms, serverMs, newConnection: connectionCount(HOST) > before, usd };
    },
  };
}
