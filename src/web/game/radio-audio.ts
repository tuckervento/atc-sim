// The radio's audio sink in the browser (Phase 2 PLAN, 2.4): plays each clip's voice audio on a
// Web Audio context. Ported from spikes/voice-loop/live/client.js (`schedule`): PCM16 chunks
// become 24 kHz Float32 buffers, each scheduled to start where the last one ends, so a line
// plays gaplessly while it's still streaming in.
//
// Where the audio comes from is injected (`source`): 2.5 points it at the voice server's
// `speak`. A clip's audio is fetched when the radio queues it (`load`), kept while the line
// waits its turn and if pause cuts it (it plays again from the start), and dropped on `release`.

import type { AudioSink, Clip } from '../../voice/radio.ts';
import { VOICE_SAMPLE_RATE } from '../../voice/protocol.ts';

/** Scheduling margin for a line's first chunk (the spike's LEAD_S). */
const LEAD_S = 0.005;

/** The parts of an AudioContext the sink uses, so tests can pass a fake. */
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: AudioNode;
  /** The device's output latency, s (Chrome has it). */
  readonly outputLatency?: number;
  /** Maps context time to page time (performance.now), counting the device's latency. */
  getOutputTimestamp?(): { contextTime?: number; performanceTime?: number };
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): BufferSourceLike;
}

export interface AudioBufferLike {
  readonly duration: number;
  copyToChannel(source: Float32Array<ArrayBuffer>, channel: number): void;
}

export interface BufferSourceLike {
  buffer: AudioBufferLike | null;
  onended: ((ev: Event) => unknown) | null;
  connect(destination: AudioNode): unknown;
  start(when: number): void;
  stop(): void;
}

/**
 * Streams a clip's audio: PCM16LE mono at VOICE_SAMPLE_RATE through `onPcm`, then `onEnd` once,
 * with an error message if it failed.
 */
export type PcmSource = (clip: Clip, onPcm: (pcm: Uint8Array) => void, onEnd: (error: string | null) => void) => void;

interface Playing {
  ended: () => void;
  nodes: BufferSourceLike[];
  /** How many of the clip's chunks are scheduled. */
  scheduled: number;
  /** Context time the next chunk starts at. */
  nextAt: number;
  /** Scheduled nodes that haven't finished. */
  live: number;
}

interface Entry {
  clip: Clip;
  chunks: Float32Array<ArrayBuffer>[];
  done: boolean;
  playing: Playing | null;
}

/** PCM16LE bytes as samples in [-1, 1). */
function toFloat(pcm: Uint8Array): Float32Array<ArrayBuffer> {
  if (pcm.length % 2 !== 0) throw new Error(`voice audio of ${pcm.length} bytes isn't whole 16-bit samples`);
  const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  const out = new Float32Array(pcm.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 0x8000;
  return out;
}

/**
 * When a clip's first sample comes out of the speakers, on the page's clock (performance.now),
 * for the release-to-readback latency (Phase 2 PLAN, 2.6). Mapped through getOutputTimestamp as
 * the spike's client did, so the device's output latency counts.
 */
function outputPageMs(ctx: AudioContextLike, at: number): number {
  const ts = ctx.getOutputTimestamp?.();
  if (ts?.performanceTime !== undefined && ts.performanceTime > 0 && ts.contextTime !== undefined) return ts.performanceTime + (at - ts.contextTime) * 1000;
  return performance.now() + (at - ctx.currentTime) * 1000 + (ctx.outputLatency ?? 0) * 1000;
}

export interface SinkOptions {
  /** A clip's first chunk was scheduled, in each play: its first sample's page time, ms. */
  onFirstSample?(clip: Clip, pageMs: number): void;
}

/** `report`: a clip's audio failed. The line still ends, so the radio moves on, but it's said. */
export function webAudioSink(ctx: AudioContextLike, source: PcmSource, report: (clip: Clip, error: string) => void, options: SinkOptions = {}): AudioSink {
  const entries = new Map<number, Entry>();

  const entry = (id: number): Entry => {
    const e = entries.get(id);
    if (e === undefined) throw new Error(`radio audio: no clip ${id} (never loaded, or released)`);
    return e;
  };

  const finishIfDone = (e: Entry) => {
    const p = e.playing;
    if (p === null || !e.done || p.scheduled < e.chunks.length || p.live > 0) return;
    e.playing = null;
    p.ended();
  };

  const schedule = (e: Entry) => {
    const p = e.playing;
    if (p === null) return;
    while (p.scheduled < e.chunks.length) {
      const samples = e.chunks[p.scheduled] as Float32Array<ArrayBuffer>;
      p.scheduled++;
      const buffer = ctx.createBuffer(1, samples.length, VOICE_SAMPLE_RATE);
      buffer.copyToChannel(samples, 0);
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(ctx.destination);
      const at = Math.max(ctx.currentTime, p.nextAt);
      if (p.scheduled === 1) options.onFirstSample?.(e.clip, outputPageMs(ctx, at));
      node.onended = () => {
        if (e.playing !== p) return;
        p.live--;
        finishIfDone(e);
      };
      node.start(at);
      p.nodes.push(node);
      p.live++;
      p.nextAt = at + buffer.duration;
    }
  };

  /** Silences the clip's nodes at once; its `ended` isn't called. */
  const stop = (e: Entry) => {
    const p = e.playing;
    if (p === null) return;
    e.playing = null;
    for (const node of p.nodes) {
      node.onended = null;
      node.stop();
    }
  };

  return {
    load(clip) {
      const e: Entry = { clip, chunks: [], done: false, playing: null };
      entries.set(clip.id, e);
      source(
        clip,
        (pcm) => {
          if (entries.get(clip.id) !== e) return; // released meanwhile
          e.chunks.push(toFloat(pcm));
          schedule(e);
        },
        (error) => {
          if (entries.get(clip.id) !== e) return;
          if (error !== null) report(clip, error);
          e.done = true;
          finishIfDone(e);
        },
      );
    },
    play(id, ended) {
      const e = entry(id);
      if (e.playing !== null) throw new Error(`radio audio: clip ${id} is already playing`);
      e.playing = { ended, nodes: [], scheduled: 0, nextAt: ctx.currentTime + LEAD_S, live: 0 };
      schedule(e);
      finishIfDone(e);
    },
    stop(id) {
      stop(entry(id));
    },
    release(id) {
      const e = entries.get(id);
      if (e === undefined) return;
      stop(e);
      entries.delete(id);
    },
  };
}
