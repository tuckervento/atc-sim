import { describe, expect, it } from 'vitest';
import type { Clip } from '../../voice/radio.ts';
import { voiceNamed } from '../../voice/voices.ts';
import { webAudioSink, type AudioBufferLike, type AudioContextLike, type BufferSourceLike, type PcmSource } from './radio-audio.ts';

// A real AudioContext fits the sink's interface (checked by the typecheck, never run).
export const fits: (ctx: AudioContext) => AudioContextLike = (ctx) => ctx;

class FakeNode implements BufferSourceLike {
  buffer: AudioBufferLike | null = null;
  onended: ((ev: Event) => unknown) | null = null;
  startAt: number | null = null;
  stopped = false;
  connect(): void {}
  start(when: number): void {
    this.startAt = when;
  }
  stop(): void {
    this.stopped = true;
  }
  /** The browser finishes playing this node. */
  finish(): void {
    this.onended?.(new Event('ended'));
  }
}

class FakeContext implements AudioContextLike {
  currentTime = 10;
  readonly destination = {} as AudioNode;
  readonly nodes: FakeNode[] = [];
  createBuffer(_channels: number, length: number, sampleRate: number): AudioBufferLike {
    return { duration: length / sampleRate, copyToChannel() {} };
  }
  createBufferSource(): FakeNode {
    const n = new FakeNode();
    this.nodes.push(n);
    return n;
  }
}

/** `samples` samples of PCM16LE silence. */
const pcm = (samples: number) => new Uint8Array(samples * 2);
const clip: Clip = { id: 1, line: { speaker: 'pilot', callsign: 'DAL4', text: 'Hold position, Delta four.' }, voice: voiceNamed('Gary') };

/** Each node started at the given context time, to 9 decimal places (the times are float sums). */
function expectStarts(nodes: FakeNode[], times: number[]): void {
  expect(nodes).toHaveLength(times.length);
  nodes.forEach((n, i) => expect(n.startAt).toBeCloseTo(times[i] as number, 9));
}

/** A source the test feeds by hand. */
function handSource() {
  const streams = new Map<number, { onPcm: (p: Uint8Array) => void; onEnd: (e: string | null) => void }>();
  const source: PcmSource = (c, onPcm, onEnd) => streams.set(c.id, { onPcm, onEnd });
  return { source, stream: (id: number) => streams.get(id) as { onPcm: (p: Uint8Array) => void; onEnd: (e: string | null) => void } };
}

describe('webAudioSink', () => {
  it('schedules chunks back to back, including ones that arrive after play, and ends once after the last finishes', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const sink = webAudioSink(ctx, source, () => {
      throw new Error('no error expected');
    });
    sink.load(clip);
    stream(1).onPcm(pcm(2400)); // 0.1 s, before play: buffered
    let ended = 0;
    sink.play(1, () => ended++);
    stream(1).onPcm(pcm(4800)); // 0.2 s, while playing
    expectStarts(ctx.nodes, [10.005, 10.105]);
    stream(1).onEnd(null);
    ctx.nodes[0]?.finish();
    expect(ended).toBe(0);
    ctx.nodes[1]?.finish();
    ctx.nodes[1]?.finish(); // a stray second event
    expect(ended).toBe(1);
  });

  it('stops every node at once with no ended, and plays the kept audio again from its start', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const sink = webAudioSink(ctx, source, () => {});
    sink.load(clip);
    stream(1).onPcm(pcm(2400));
    stream(1).onPcm(pcm(2400));
    stream(1).onEnd(null);
    let ended = 0;
    sink.play(1, () => ended++);
    sink.stop(1);
    expect(ctx.nodes.map((n) => n.stopped)).toEqual([true, true]);
    ctx.nodes[0]?.finish();
    expect(ended).toBe(0);
    ctx.currentTime = 50;
    sink.play(1, () => ended++);
    expectStarts(ctx.nodes.slice(2), [50.005, 50.105]);
    ctx.nodes[2]?.finish();
    ctx.nodes[3]?.finish();
    expect(ended).toBe(1);
  });

  it('reports a failed source and still ends the line, so the radio moves on', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const errors: string[] = [];
    const sink = webAudioSink(ctx, source, (c, e) => errors.push(`${c.id}: ${e}`));
    sink.load(clip);
    let ended = 0;
    sink.play(1, () => ended++);
    stream(1).onEnd('voice: HTTP 500');
    expect(errors).toEqual(['1: voice: HTTP 500']);
    expect(ended).toBe(1);
  });

  it('drops a released clip, and refuses one it never loaded', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const sink = webAudioSink(ctx, source, () => {});
    sink.load(clip);
    sink.release(1);
    stream(1).onPcm(pcm(2400)); // late audio for a released clip is ignored
    expect(ctx.nodes).toEqual([]);
    expect(() => sink.play(1, () => {})).toThrow('no clip 1');
  });

  it("reports each play's first sample on the page's clock, through getOutputTimestamp, once per play", () => {
    const ctx = new FakeContext();
    const output = { contextTime: 10, performanceTime: 5000 };
    Object.assign(ctx, { getOutputTimestamp: () => output });
    const { source, stream } = handSource();
    const firsts: string[] = [];
    const sink = webAudioSink(ctx, source, () => {}, { onFirstSample: (c, ms) => firsts.push(`${c.id} ${ms.toFixed(3)}`) });
    sink.load(clip);
    sink.play(1, () => {});
    expect(firsts).toEqual([]);
    stream(1).onPcm(pcm(240));
    stream(1).onPcm(pcm(240));
    // Context time 10.005 (the lead) is 5 ms after the stamp's 10 s, at page time 5000.
    expect(firsts).toEqual(['1 5005.000']);
    sink.stop(1);
    sink.play(1, () => {});
    expect(firsts).toEqual(['1 5005.000', '1 5005.000']);
  });
});

