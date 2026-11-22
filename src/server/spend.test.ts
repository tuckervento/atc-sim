import { describe, expect, it } from 'vitest';
import { novaUsd, openaiUsd, SpendMeter, voiceUsd } from './spend.ts';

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

describe('SpendMeter', () => {
  it('adds up what was spent, and refuses the request that would pass the cap', () => {
    const meter = new SpendMeter(0.01);
    meter.check(0.004, 'speak');
    meter.add(0.004);
    meter.check(0.006, 'speak');
    meter.add(0.005);
    expect(meter.spent).toBeCloseTo(0.009, 10);
    expect(() => meter.check(0.002, 'interpret')).toThrow('spend cap: $0.0090 spent + up to $0.0020 for this interpret would pass --max-spend $0.01');
  });

  it('refuses a cap or an amount that is not a positive number', () => {
    expect(() => new SpendMeter(0)).toThrow('--max-spend must be a positive number of dollars, got 0');
    expect(() => new SpendMeter(Number.NaN)).toThrow('--max-spend must be');
    const meter = new SpendMeter(1);
    expect(() => meter.add(-0.1)).toThrow('spend: bad amount -0.1');
    expect(() => meter.add(Number.NaN)).toThrow('spend: bad amount NaN');
  });
});
