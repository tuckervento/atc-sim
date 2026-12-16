import { describe, expect, it } from 'vitest';
import { pauseCap } from './pause-cap.ts';

const RATE = 24_000;
const n = (ms: number) => (ms * RATE) / 1000;
/** `ms` of a 440 Hz tone at `db` dBFS peak (about -9 dBFS by default). */
const tone = (ms: number, db = -6) => Array.from({ length: n(ms) }, (_, i) => 10 ** (db / 20) * Math.sin((2 * Math.PI * 440 * i) / RATE));
const quiet = (ms: number, level = 0) => new Array<number>(n(ms)).fill(level);
const f32 = (xs: number[]) => Float32Array.from(xs);
/** Feeds the chunks through one cap, joined. */
const run = (capMs: number, chunks: number[][]) => {
  const cap = pauseCap(capMs, RATE);
  return chunks.flatMap((c) => [...cap(f32(c))]);
};

describe('pauseCap: silences inside a line shortened to the cap, as the audio streams', () => {
  it('cuts a 600 ms pause to 150 ms, leaving the sound either side as it was', () => {
    const a = tone(300);
    const b = tone(300);
    const out = run(150, [[...a, ...quiet(600), ...b]]);
    expect(out).toHaveLength(n(300 + 150 + 300));
    expect(out.slice(0, n(300))).toEqual([...f32(a)]);
    expect(out.slice(n(450))).toEqual([...f32(b)]);
  });

  it('counts a pause split across chunks as one', () => {
    const out = run(150, [[...tone(300), ...quiet(250)], [...quiet(350), ...tone(300)]]);
    expect(out).toHaveLength(n(300 + 150 + 300));
  });

  it("leaves a pause no longer than the cap alone, and the lead-in's past the cap is cut too", () => {
    expect(run(150, [[...tone(200), ...quiet(150), ...tone(200)]])).toHaveLength(n(550));
    expect(run(150, [[...quiet(400), ...tone(200)]])).toHaveLength(n(350));
  });

  it('quiet is under -45 dBFS: -50 dBFS hiss is a pause, a -40 dBFS sound is not', () => {
    expect(run(150, [[...tone(200), ...quiet(600, 10 ** (-50 / 20)), ...tone(200)]])).toHaveLength(n(550));
    expect(run(150, [[...tone(200), ...tone(600, -37), ...tone(200)]])).toHaveLength(n(1000));
  });

  it('refuses a cap of no time', () => {
    expect(() => pauseCap(0, RATE)).toThrow('cap');
  });
});
