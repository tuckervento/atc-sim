import { describe, expect, it } from 'vitest';
import { playTrace, silences, type Arrival } from './pacing.ts';

const RATE = 24_000;
/** A chunk of `ms` of audio arriving at `atMs`. */
const chunk = (atMs: number, ms: number): Arrival => ({ atMs, samples: (ms * RATE) / 1000 });

describe('playTrace: the sink\'s scheduling (radio-audio.ts) on a recorded arrival trace', () => {
  it('with no prebuffer, chunks in time play back to back from the first one\'s arrival: no gaps', () => {
    const p = playTrace([chunk(150, 100), chunk(200, 100), chunk(300, 100)], 150, { rate: RATE, leadMs: 5, prebufferMs: 0 });
    expect(p).toEqual({ firstAudioMs: 150, gaps: 0, gapMs: 0, starts: [150, 250, 350] });
  });

  it('with no prebuffer, a chunk that comes after the audio before it ran out leaves a gap of the difference', () => {
    // 150–250 plays; the next comes at 400: 150 ms of silence; then 400–500, and one at 520: 20 ms.
    const p = playTrace([chunk(150, 100), chunk(400, 100), chunk(520, 100)], 520, { rate: RATE, leadMs: 5, prebufferMs: 0 });
    expect(p.firstAudioMs).toBe(150);
    expect(p.gaps).toBe(2);
    expect(p.gapMs).toBeCloseTo(170, 9);
    expect(p.starts).toEqual([150, 400, 520]);
  });

  it('with a prebuffer, waits for that much audio, then plays the same trace with no gaps, later', () => {
    // 200 ms buffered at 400: plays 405–605, the third (at 520) is queued in time.
    const p = playTrace([chunk(150, 100), chunk(400, 100), chunk(520, 100)], 520, { rate: RATE, leadMs: 5, prebufferMs: 200 });
    expect(p).toEqual({ firstAudioMs: 405, gaps: 0, gapMs: 0, starts: [405, 505, 605] });
  });

  it('a stream that ends with less than the prebuffer plays at its end', () => {
    const p = playTrace([chunk(150, 100), chunk(180, 50)], 260, { rate: RATE, leadMs: 5, prebufferMs: 500 });
    expect(p).toEqual({ firstAudioMs: 265, gaps: 0, gapMs: 0, starts: [265, 365] });
  });

  it('refuses a trace with no audio, or out of order', () => {
    expect(() => playTrace([], 100, { rate: RATE, leadMs: 5, prebufferMs: 0 })).toThrow('no audio');
    expect(() => playTrace([chunk(200, 100), chunk(150, 100)], 300, { rate: RATE, leadMs: 5, prebufferMs: 0 })).toThrow('out of order');
  });
});

/** `ms` of a 440 Hz tone at about -6 dBFS, or of silence. */
const tone = (ms: number) => Array.from({ length: (ms * RATE) / 1000 }, (_, i) => Math.round(16_000 * Math.sin((2 * Math.PI * 440 * i) / RATE)));
const quiet = (ms: number) => new Array<number>((ms * RATE) / 1000).fill(0);

describe('silences: pauses inside the audio itself', () => {
  it('finds a silence of 250 ms or more between sounds, not the lead-in or the tail, nor a short one', () => {
    const pcm = Int16Array.from([...quiet(300), ...tone(500), ...quiet(100), ...tone(300), ...quiet(400), ...tone(200), ...quiet(500)]);
    expect(silences(pcm, RATE, { minMs: 250 })).toEqual([{ startMs: 1200, endMs: 1600 }]);
  });
});
