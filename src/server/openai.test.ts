import { describe, expect, it } from 'vitest';
import { openaiInterpreter } from './openai.ts';
import { openaiUsd } from './spend.ts';

const KEY = 'sk-test-0123456789abcdefWXYZ';

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/** A fetch that records the request and answers with `reply`. */
function fakeFetch(reply: () => Response): { fetch: typeof fetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), headers: init?.headers as Record<string, string>, body: JSON.parse(String(init?.body)) as Record<string, unknown> });
    return reply();
  }) as typeof fetch;
  return { fetch: f, sent };
}

function completed(text: string, usage = { input_tokens: 5060, output_tokens: 59, input_tokens_details: { cached_tokens: 3449, cache_write_tokens: 0 } }): Response {
  const body = { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }], usage };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'openai-processing-ms': '1223' } });
}

const request = { prompt: 'STATIC PROMPT', context: 'Flights on frequency:\n- DAL4', transcript: 'Delta four, hold position', schema: { type: 'object', properties: {} } };

describe('openaiInterpreter', () => {
  it("sends Phase 0's request: the prompt behind an explicit cache breakpoint, then context and transcript, strict JSON", async () => {
    const { fetch, sent } = fakeFetch(() => completed('{}'));
    await openaiInterpreter({ key: KEY, fetch }).interpret(request);
    expect(sent).toHaveLength(1);
    const [req] = sent;
    expect(req?.url).toBe('https://api.openai.com/v1/responses');
    expect(req?.headers.Authorization).toBe(`Bearer ${KEY}`);
    expect(req?.headers['User-Agent']).toBe('atc-sim/0.1');
    // Field for field, in the order spikes/voice-loop/live/interp.ts body() sends them.
    expect(req?.body).toEqual({
      model: 'gpt-6-luna',
      reasoning: { effort: 'none' },
      store: false,
      max_output_tokens: 1024,
      input: [
        { role: 'developer', content: [{ type: 'input_text', text: 'STATIC PROMPT', prompt_cache_breakpoint: { mode: 'explicit' } }] },
        { role: 'user', content: [{ type: 'input_text', text: 'Flights on frequency:\n- DAL4\n\nTranscript: "Delta four, hold position"' }] },
      ],
      text: { format: { type: 'json_schema', name: 'transmission', schema: request.schema, strict: true } },
      prompt_cache_options: { mode: 'explicit' },
    });
    expect(Object.keys(req?.body ?? {})).toEqual(['model', 'reasoning', 'store', 'max_output_tokens', 'input', 'text', 'prompt_cache_options']);
  });

  it('asks for free text when there is no schema', async () => {
    const { fetch, sent } = fakeFetch(() => completed('ok'));
    await openaiInterpreter({ key: KEY, fetch }).interpret({ ...request, schema: null });
    expect(sent[0]?.body.text).toBeUndefined();
  });

  it("returns the answer's text, the provider's own time, and the cost from usage", async () => {
    const { fetch } = fakeFetch(() => completed('{"callsign":"DAL4"}'));
    const result = await openaiInterpreter({ key: KEY, fetch }).interpret(request);
    expect(result.text).toBe('{"callsign":"DAL4"}');
    expect(result.serverMs).toBe(1223);
    expect(result.newConnection).toBe(false);
    expect(result.usd).toBeCloseTo(openaiUsd({ uncached: 5060 - 3449, cacheRead: 3449, cacheWrite: 0, output: 59 }), 12);
    expect(result.ms).toBeGreaterThanOrEqual(0);
  });

  it('throws, with no key in the message, for an HTTP error, an unfinished answer, or a body that is not JSON', async () => {
    const http = fakeFetch(() => new Response(JSON.stringify({ error: { message: 'Incorrect API key provided: sk-tes***WXYZ.' } }), { status: 401 }));
    const error = await openaiInterpreter({ key: KEY, fetch: http.fetch }).interpret(request).catch((e: Error) => e.message);
    expect(error).toBe('interpreter: HTTP 401: Incorrect API key provided: [redacted]');

    const incomplete = fakeFetch(() => new Response(JSON.stringify({ status: 'incomplete', output: [] }), { status: 200 }));
    await expect(openaiInterpreter({ key: KEY, fetch: incomplete.fetch }).interpret(request)).rejects.toThrow('interpreter: response status incomplete, not completed');

    const garbled = fakeFetch(() => new Response('<html>bad gateway</html>', { status: 502 }));
    await expect(openaiInterpreter({ key: KEY, fetch: garbled.fetch }).interpret(request)).rejects.toThrow("interpreter: HTTP 502, body isn't JSON: <html>bad gateway</html>");

    const empty = fakeFetch(() => completed(''));
    await expect(openaiInterpreter({ key: KEY, fetch: empty.fetch }).interpret(request)).rejects.toThrow('interpreter: a completed response with no output text');
  });
});
