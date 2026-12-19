import { afterEach, describe, expect, it, vi } from 'vitest';
import { LINE_GAP_MS, Radio, type Clip } from '../../voice/radio.ts';
import { voiceNamed } from '../../voice/voices.ts';
import { AUDIO_TIMEOUT_MS, KEPT_LINES, webAudioSink, type AudioBufferLike, type AudioContextLike, type BufferSourceLike, type PcmSource } from './radio-audio.ts';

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
  /** Every clip asked of the source, in order. */
  const requested: number[] = [];
  const source: PcmSource = (c, onPcm, onEnd) => {
    requested.push(c.id);
    streams.set(c.id, { onPcm, onEnd });
  };
  return { source, requested, stream: (id: number) => streams.get(id) as { onPcm: (p: Uint8Array) => void; onEnd: (e: string | null) => void } };
}

/** Loads `c`, streams it to its end, plays it through and releases it, as the radio does a line that aired. */
function hear(sink: ReturnType<typeof webAudioSink>, ctx: FakeContext, stream: ReturnType<typeof handSource>['stream'], c: Clip): void {
  sink.load(c);
  stream(c.id).onPcm(pcm(2400));
  stream(c.id).onEnd(null);
  let ended = 0;
  sink.play(c.id, () => ended++);
  for (const n of ctx.nodes) n.finish();
  expect(ended).toBe(1);
  sink.release(c.id);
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

  it('counts the gaps in a play (3D.2): a chunk that came after the audio before it ran out, and the silence it left', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const sink = webAudioSink(ctx, source, () => {});
    sink.load(clip);
    sink.play(1, () => {});
    stream(1).onPcm(pcm(2400)); // 0.1 s from 10.005: runs out at 10.105
    ctx.currentTime = 10.1;
    stream(1).onPcm(pcm(2400)); // in time: queued at 10.105, runs out at 10.205
    expect(sink.gaps(1)).toEqual({ count: 0, ms: 0 });
    ctx.currentTime = 10.455;
    stream(1).onPcm(pcm(2400)); // 250 ms late
    ctx.currentTime = 10.6;
    stream(1).onPcm(pcm(2400)); // 45 ms late
    expectStarts(ctx.nodes, [10.005, 10.105, 10.455, 10.6]);
    expect(sink.gaps(1).count).toBe(2);
    expect(sink.gaps(1).ms).toBeCloseTo(295, 6);
    // Cut by pause: still there to read; played again from kept chunks, it starts from no gaps.
    sink.stop(1);
    expect(sink.gaps(1).count).toBe(2);
    sink.play(1, () => {});
    expect(sink.gaps(1)).toEqual({ count: 0, ms: 0 });
    expect(() => sink.gaps(9)).toThrow('no clip 9');
  });

  it('with a pause cap (3D.2), cuts each clip\'s pauses as its chunks come, and schedules no empty chunk', () => {
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const sink = webAudioSink(ctx, source, () => {}, { pauseCapMs: 100 });
    sink.load(clip);
    const loud = new Uint8Array(4800); // 0.1 s at about -6 dBFS
    for (let i = 0; i < 2400; i++) new DataView(loud.buffer).setInt16(i * 2, i % 2 === 0 ? 16_000 : -16_000, true);
    stream(1).onPcm(loud);
    stream(1).onPcm(pcm(2400)); // 0.1 s of silence: within the cap
    stream(1).onPcm(pcm(4800)); // 0.2 s more: all past the cap, so nothing
    stream(1).onPcm(loud);
    stream(1).onEnd(null);
    sink.play(1, () => {});
    expectStarts(ctx.nodes, [10.005, 10.105, 10.205]);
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

  describe('lines already heard (2.12)', () => {
    it('the same text in another voice fetches', () => {
      const ctx = new FakeContext();
      const { source, requested, stream } = handSource();
      const sink = webAudioSink(ctx, source, () => {});
      hear(sink, ctx, stream, clip);
      sink.load({ ...clip, id: 2, voice: voiceNamed('Rob') });
      expect(requested).toEqual([1, 2]);
      expect(sink.replayed(2)).toBe(false);
    });

    it("a line that failed, or was released before it played through, isn't reused", () => {
      const ctx = new FakeContext();
      const { source, requested, stream } = handSource();
      const sink = webAudioSink(ctx, source, () => {});
      // Failed after some audio: it still ends, and is released.
      sink.load(clip);
      stream(1).onPcm(pcm(2400));
      stream(1).onEnd('voice: socket closed');
      sink.play(1, () => {});
      for (const n of ctx.nodes) n.finish();
      sink.release(1);
      sink.load({ ...clip, id: 2 });
      expect(requested).toEqual([1, 2]);
      // Released mid-stream.
      stream(2).onPcm(pcm(2400));
      sink.release(2);
      sink.load({ ...clip, id: 3 });
      expect(requested).toEqual([1, 2, 3]);
      // Streamed to its end, but released before it played.
      stream(3).onPcm(pcm(2400));
      stream(3).onEnd(null);
      sink.release(3);
      sink.load({ ...clip, id: 4 });
      expect(requested).toEqual([1, 2, 3, 4]);
      expect(sink.replayed(4)).toBe(false);
    });

    it(`keeps one line per speaker, for the ${KEPT_LINES} speakers heard most recently`, () => {
      const ctx = new FakeContext();
      const { source, requested, stream } = handSource();
      const sink = webAudioSink(ctx, source, () => {});
      const said = (id: number, callsign: string, text: string): Clip => ({ id, line: { speaker: 'pilot', callsign, text }, voice: voiceNamed('Gary') });
      // A newer line from the same speaker takes the older one's place.
      hear(sink, ctx, stream, said(1, 'DAL4', 'One.'));
      hear(sink, ctx, stream, said(2, 'DAL4', 'Two.'));
      sink.load(said(3, 'DAL4', 'One.'));
      expect(sink.replayed(3)).toBe(false);
      sink.release(3);
      // DAL4's "Two." and KEPT_LINES more speakers: DAL4's is the one dropped.
      for (let k = 0; k < KEPT_LINES; k++) hear(sink, ctx, stream, said(10 + k, `N${k}`, `Line ${k}.`));
      const before = requested.length;
      sink.load(said(100, 'DAL4', 'Two.'));
      sink.load(said(101, 'N0', 'Line 0.'));
      expect(requested.slice(before)).toEqual([100]);
      expect([sink.replayed(100), sink.replayed(101)]).toEqual([false, true]);
    });

    it('a replayed clip reports its first sample, and pause and resume behave as for a fetched clip', () => {
      const ctx = new FakeContext();
      Object.assign(ctx, { getOutputTimestamp: () => ({ contextTime: ctx.currentTime, performanceTime: ctx.currentTime * 1000 }) });
      const { source, requested, stream } = handSource();
      const firsts: string[] = [];
      const sink = webAudioSink(ctx, source, () => {}, { onFirstSample: (c, ms) => firsts.push(`${c.id} ${ms.toFixed(3)}`) });
      sink.load(clip);
      stream(1).onPcm(pcm(2400));
      stream(1).onPcm(pcm(2400));
      stream(1).onEnd(null);
      sink.play(1, () => {});
      for (const n of ctx.nodes) n.finish();
      sink.release(1);
      const fetched = ctx.nodes.length;

      const again: Clip = { ...clip, id: 2 };
      sink.load(again);
      expect(requested).toEqual([1]);
      expect(sink.replayed(2)).toBe(true);
      ctx.currentTime = 20;
      let ended = 0;
      sink.play(2, () => ended++);
      expect(firsts).toEqual(['1 10005.000', '2 20005.000']);
      expectStarts(ctx.nodes.slice(fetched), [20.005, 20.105]);
      // Pause: every node stops at once, with no ended.
      sink.stop(2);
      expect(ctx.nodes.slice(fetched).map((n) => n.stopped)).toEqual([true, true]);
      ctx.nodes[fetched]?.finish();
      expect(ended).toBe(0);
      // Resume: from its start, its first sample reported again, ended once.
      ctx.currentTime = 50;
      sink.play(2, () => ended++);
      expect(firsts).toEqual(['1 10005.000', '2 20005.000', '2 50005.000']);
      expectStarts(ctx.nodes.slice(fetched + 2), [50.005, 50.105]);
      for (const n of ctx.nodes.slice(fetched + 2)) n.finish();
      expect(ended).toBe(1);
      expect(requested).toEqual([1]);
    });
  });
});

describe('webAudioSink outputFor (radio-fx R.4)', () => {
  /** A node that records what it was connected to. */
  class RecordingNode extends FakeNode {
    readonly to: unknown[] = [];
    override connect(...args: unknown[]): void {
      this.to.push(args[0]);
    }
  }
  class RecordingContext extends FakeContext {
    override createBufferSource(): RecordingNode {
      const n = new RecordingNode();
      this.nodes.push(n);
      return n;
    }
  }
  const noError = () => {
    throw new Error('no error expected');
  };
  /** Streams `c` in two chunks and plays it, so both chunks' nodes exist. */
  function playTwoChunks(sink: ReturnType<typeof webAudioSink>, stream: ReturnType<typeof handSource>['stream'], c: Clip): void {
    sink.load(c);
    stream(c.id).onPcm(pcm(2400));
    stream(c.id).onPcm(pcm(2400));
    stream(c.id).onEnd(null);
    sink.play(c.id, () => {});
  }

  it("connects each chunk to outputFor(clip)'s node, asking with the clip", () => {
    const ctx = new RecordingContext();
    const { source, stream } = handSource();
    const out = {} as AudioNode;
    const asked: Clip[] = [];
    const sink = webAudioSink(ctx, source, noError, {
      outputFor: (c) => {
        asked.push(c);
        return out;
      },
    });
    playTwoChunks(sink, stream, clip);
    expect(ctx.nodes).toHaveLength(2);
    // Identity, not deep equality: `out` and the fake destination are both `{}`.
    for (const n of ctx.nodes) {
      expect((n as RecordingNode).to).toHaveLength(1);
      expect((n as RecordingNode).to[0]).toBe(out);
    }
    expect(asked).toEqual([clip, clip]);
  });

  it('connects each chunk to the destination without outputFor', () => {
    const ctx = new RecordingContext();
    const { source, stream } = handSource();
    playTwoChunks(webAudioSink(ctx, source, noError), stream, clip);
    expect(ctx.nodes).toHaveLength(2);
    for (const n of ctx.nodes) {
      expect((n as RecordingNode).to).toHaveLength(1);
      expect((n as RecordingNode).to[0]).toBe(ctx.destination);
    }
  });
});

describe("webAudioSink gives up on audio that doesn't come (review-fixes 2.4)", () => {
  afterEach(() => void vi.useRealTimers());

  function scene() {
    vi.useFakeTimers();
    const ctx = new FakeContext();
    const { source, stream } = handSource();
    const errors: string[] = [];
    const sink = webAudioSink(ctx, source, (c, e) => errors.push(`${c.id}: ${e}`));
    return { ctx, stream, errors, sink };
  }

  it('a line with no audio is skipped at the deadline and reported once, the next line airs, and its late audio is ignored', () => {
    const { ctx, stream, errors, sink } = scene();
    const radio = new Radio(sink, { now: () => Date.now(), setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (id) => clearTimeout(id as number) });
    const events: string[] = [];
    radio.onEvent((e) => events.push(`${e.type} ${e.clip.id}`));
    radio.expectReply().answer(clip.line, clip.voice);
    radio.expectReply().answer({ speaker: 'pilot', callsign: 'JBU11', text: 'Wilco.' }, clip.voice);
    stream(2).onPcm(pcm(2400));
    stream(2).onEnd(null);
    vi.advanceTimersByTime(AUDIO_TIMEOUT_MS - 1);
    expect([events, errors]).toEqual([['start 1'], []]);
    vi.advanceTimersByTime(1);
    expect([events, errors]).toEqual([['start 1', 'end 1'], ['1: no audio for 5 s']]);
    stream(1).onPcm(pcm(2400));
    stream(1).onEnd('voice: HTTP 500');
    vi.advanceTimersByTime(LINE_GAP_MS);
    expect(events).toEqual(['start 1', 'end 1', 'start 2']);
    expect(ctx.nodes).toHaveLength(1); // JBU11's
    ctx.nodes[0]?.finish();
    vi.advanceTimersByTime(60_000);
    expect([events.at(-1), errors]).toEqual(['end 2', ['1: no audio for 5 s']]);
  });

  it('a line that stalls partway ends once its audio has run out and the deadline has passed since its last chunk; one whose chunks keep coming, or that was released, is left alone', () => {
    const { ctx, stream, errors, sink } = scene();
    const ended: number[] = [];
    for (const id of [1, 2, 3]) sink.load({ ...clip, id });
    sink.play(1, () => ended.push(1));
    sink.release(3); // dropped before any audio
    vi.advanceTimersByTime(AUDIO_TIMEOUT_MS - 1);
    stream(1).onPcm(pcm(2400));
    stream(2).onPcm(pcm(2400));
    ctx.nodes[0]?.finish();
    vi.advanceTimersByTime(AUDIO_TIMEOUT_MS - 1);
    stream(2).onPcm(pcm(2400));
    expect([ended, errors]).toEqual([[], []]);
    vi.advanceTimersByTime(1);
    expect([ended, errors]).toEqual([[1], ['1: no audio for 5 s']]);
    stream(2).onEnd(null);
    vi.advanceTimersByTime(60_000);
    expect(errors).toHaveLength(1);
  });
});
