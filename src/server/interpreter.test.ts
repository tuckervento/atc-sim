// The interpreter end to end on recorded responses (Phase 2 PLAN, 2.3): the static prompt, the
// live context and the schema go out through the OpenAI implementation, and the recorded answer
// comes back through readAnswer. No network: fetch is injected.
//
// The answers are gpt-6-luna's own, from Phase 0's live replay
// (spikes/voice-loop/results/live/replay-full-1.jsonl: `stt.transcript` and `interp.rawText` for
// lines 01, 09 and 31), copied here so the test doesn't read the spike.

import { describe, expect, it } from 'vitest';
import kjfkBase from '../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../airport/load.ts';
import { parseTerse } from '../sim/terse.ts';
import { readAnswer } from '../voice/answer.ts';
import { staticPrompt } from '../voice/prompt.ts';
import { TRANSMISSION_SCHEMA } from '../voice/schema.ts';
import { openaiInterpreter } from './openai.ts';

const RECORDED: Array<{ line: string; transcript: string; rawText: string; expected: string }> = [
  {
    line: '01',
    transcript: 'delta four runway three one left taxi via alpha right on kilo echo hold short of bravo',
    rawText: '{"type":"transmission","callsign":"DAL4","instructions":[{"type":"taxi","to":{"kind":"runway","name":"31L"},"via":[{"taxiway":"A","turn":null},{"taxiway":"KE","turn":"right"}],"holdShort":[{"kind":"taxiway","name":"B"}]}]}',
    expected: 'DAL4 taxi 31L via A R:KE hs B',
  },
  {
    line: '09',
    transcript: 'JetBlue 387. All right, Kilo Foxtrot, right on Alpha into the ramp, and, uh, monitor ramp when you get there.',
    rawText: '{"type":"transmission","callsign":"JBU387","instructions":[{"type":"taxi","to":{"kind":"ramp","name":null},"via":[{"taxiway":"KF","turn":null},{"taxiway":"A","turn":"right"}],"holdShort":[]},{"type":"handoff","mode":"monitor","facility":"ramp","frequency":null}]}',
    expected: 'JBU387 taxi ramp via KF R:A, monitor ramp',
  },
  {
    line: '31',
    transcript: 'aircraft calling kennedy ground say again your comm sign',
    rawText: '{"type":"transmission","callsign":null,"instructions":[{"type":"say-again"}]}',
    expected: '? say-again',
  },
];

/** A Responses API reply carrying `text`, shaped as OpenAI sends it. */
function recorded(text: string): Response {
  const body = {
    status: 'completed',
    output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 5048, output_tokens: 81, input_tokens_details: { cached_tokens: 3449, cache_write_tokens: 0 } },
  };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'openai-processing-ms': '1158' } });
}

describe('the interpreter on recorded gpt-6-luna answers', () => {
  const prompt = staticPrompt(loadAirport(kjfkBase, kjfkOverrides));
  const context = 'Runway configuration: Land 31L and 31R, depart 31L and 31R.\n\nFlights on frequency:\n- DAL4\n- JBU387';

  it.each(RECORDED)('line $line gives its expected command, and sends the static prompt and the schema', async ({ transcript, rawText, expected }) => {
    const sent: Array<Record<string, unknown>> = [];
    const fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return recorded(rawText);
    }) as typeof globalThis.fetch;
    const result = await openaiInterpreter({ key: 'sk-test-0123456789abcdefWXYZ', fetch }).interpret({ prompt, context, transcript, schema: TRANSMISSION_SCHEMA });
    const read = readAnswer(result.text, new Set(['DAL4', 'JBU387']));
    const want = parseTerse(expected);
    if (!want.ok) throw new Error(`fixture '${expected}' doesn't parse`);
    expect(read).toEqual({ ok: true, command: want.command, terse: expected });
    const [body] = sent;
    const input = body?.input as Array<{ content: Array<{ text: string }> }>;
    expect(input[0]?.content[0]?.text).toBe(prompt);
    expect(input[1]?.content[0]?.text).toBe(`${context}\n\nTranscript: "${transcript}"`);
    expect((body?.text as { format: { schema: unknown } }).format.schema).toEqual(TRANSMISSION_SCHEMA);
  });
});
