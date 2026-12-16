import { describe, expect, it } from 'vitest';
import { SpendCapError } from './budget.ts';
import type { JsonSchema } from '../voice/protocol.ts';
import { interpretCeilingUsd, novaUsd, openaiUsd, SpendMeter, voiceUsd } from './spend.ts';

describe('prices', () => {
  it("match Phase 0's", () => {
    // Nova-3 $0.0077/min plus $0.0013/min for keyterms, on audio sent.
    expect(novaUsd(60_000)).toBeCloseTo(0.009, 10);
    // gpt-6-luna per 1M tokens: input 0.10, cache read 0.01, cache write 0.125, output 0.50.
    expect(openaiUsd({ uncached: 1_000_000, cacheRead: 0, cacheWrite: 0, output: 0 })).toBeCloseTo(0.1, 10);
    expect(openaiUsd({ uncached: 1611, cacheRead: 3449, cacheWrite: 0, output: 59 })).toBeCloseTo((1611 * 0.1 + 3449 * 0.01 + 59 * 0.5) / 1e6, 12);
    // Cartesia $65 per 1M characters; ElevenLabs $0.04 per 1K.
    expect(voiceUsd('cartesia', 1_000_000)).toBeCloseTo(65, 8);
    expect(voiceUsd('elevenlabs', 1000)).toBeCloseTo(0.04, 10);
  });
});

describe('interpretCeilingUsd', () => {
  it('is never below the cost, even with every byte a token, all of it written to the cache, and a full answer', () => {
    const worst = (bytes: number) => openaiUsd({ uncached: 0, cacheRead: 0, cacheWrite: bytes, output: 1024 });
    const ask = (prompt: string, context = '', transcript = '', schema: JsonSchema | null = null) => interpretCeilingUsd({ prompt, context, transcript, schema });
    expect(ask('x'.repeat(10_000), 'y'.repeat(2000), 'z'.repeat(50))).toBeGreaterThan(worst(12_050));
    // Four bytes to a character here, so counting characters would fall short.
    expect(ask('', '🛫'.repeat(5000))).toBeGreaterThan(worst(20_000));
    const schema = { type: 'object', description: 's'.repeat(3000) };
    expect(ask('', '', '', schema)).toBeGreaterThan(worst(3000));
    // And near enough that a usual request holds a fraction of a cent.
    expect(ask('x'.repeat(10_000), 'y'.repeat(2000), 'z'.repeat(50))).toBeLessThan(0.0025);
  });
});

describe('SpendMeter', () => {
  it('adds up what was spent, and refuses the request that would pass the cap', () => {
    const meter = new SpendMeter(0.01);
    meter.settle(meter.reserve(0.004, 'speak'), 0.004);
    meter.settle(meter.reserve(0.006, 'speak'), 0.005);
    expect(meter.spent).toBeCloseTo(0.009, 10);
    const refused = () => meter.reserve(0.002, 'interpret');
    expect(refused).toThrow(SpendCapError);
    expect(refused).toThrow('spend cap: $0.0090 spent + up to $0.0020 for this interpret would pass --max-spend $0.01');
  });

  it('refuses a cap or an amount that is not a positive number', () => {
    expect(() => new SpendMeter(0)).toThrow('--max-spend must be a positive number of dollars, got 0');
    expect(() => new SpendMeter(Number.NaN)).toThrow('--max-spend must be');
    const meter = new SpendMeter(1);
    expect(() => meter.add(-0.1)).toThrow('spend: bad amount -0.1');
    expect(() => meter.add(Number.NaN)).toThrow('spend: bad amount NaN');
  });

  it('counts reservations in flight against the cap, and settles each once', () => {
    const meter = new SpendMeter(0.01);
    const r = meter.reserve(0.006, 'speak');
    expect(() => meter.reserve(0.006, 'interpret')).toThrow('spend cap: $0.0000 spent + $0.0060 in flight + up to $0.0060 for this interpret would pass --max-spend $0.01');
    meter.settle(r, 0.001);
    expect(meter.spent).toBe(0.001);
    expect(() => meter.settle(r, 0.001)).toThrow('spend: this reservation is already settled');
    expect(() => meter.reserve(0.006, 'interpret')).not.toThrow();
  });
});
