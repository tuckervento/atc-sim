// The radio's audio sink in the browser (Phase 2 PLAN, 2.4): plays each clip's voice audio on a
// Web Audio context. Ported from spikes/voice-loop/live/client.js (`schedule`): PCM16 chunks
// become 24 kHz Float32 buffers, each scheduled to start where the last one ends, so a line
// plays gaplessly while it's still streaming in.
//
// Where the audio comes from is injected (`source`): 2.5 points it at the voice server's
// `speak`. A clip's audio is fetched when the radio asks for it (`load`: a readback as it's answered,
// a call when it's next to air), kept while the line waits its turn and if pause cuts it (it plays
// again from the start), and dropped on `release`.
//
// A fetched line that goes AUDIO_TIMEOUT_MS with no audio, from its request or from its last chunk, has
// failed (review-fixes 2.4): it's reported, it ends once what came has played, and anything later is
// ignored. So a stalled voice can't hold the frequency.
//
// Lines already heard (2.12): a say-again's reply is the pilot's last line again, word for word,
// in the same voice. So the finished audio of each line that played through without an error is
// kept past `release`, one line per speaker and callsign (what a say-again repeats), for the
// KEPT_LINES speakers heard most recently. A clip whose voice and text match a kept line exactly
// plays that audio, with no request to the source. A line that failed, or was released before it
// played through, isn't kept, so the next one like it is fetched as before.

import type { AudioSink, Clip } from '../../voice/radio.ts';
import { pauseCap } from '../../voice/pause-cap.ts';
import { VOICE_SAMPLE_RATE } from '../../voice/protocol.ts';

/** Scheduling margin for a line's first chunk (the spike's LEAD_S). */
const LEAD_S = 0.005;

/**
 * How many speakers' last lines are kept ([Builder], 2.12): at ~3 s of 24 kHz Float32 a line is
 * ~290 KB, so ~4.6 MB at most. Meant to cover every flight on ground's frequency at once, with
 * tower's lines; an estimate, not measured.
 */
export const KEPT_LINES = 16;

/**
 * How long a fetched line may go without audio (review-fixes 2.4; Q, 2026-12-19: 5 s, not the server's
 * 15). The slowest first audio of 2,133 lines in the voice logs took 3.8 s.
 */
export const AUDIO_TIMEOUT_MS = 5_000;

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
  /** The source ended with an error. */
  failed: boolean;
  /** It has played to its end at least once. */
  playedThrough: boolean;
  /** Its audio is a kept line's, not fetched. */
  replayed: boolean;
  playing: Playing | null;
  /** The gaps in its latest play: kept past a stop, so a cut line's can be read. */
  gaps: Gaps;
  /** Gives up on its audio; null when none is awaited. */
  deadline: ReturnType<typeof setTimeout> | null;
}

/**
 * Silences inside a play (3D.2): a chunk that arrived after the audio before it had run out
 * starts late, leaving `ms` of silence mid-line (the context's time past where it was due).
 */
export interface Gaps {
  count: number;
  ms: number;
}

/** A line heard to its end, kept for its speaker. */
interface Kept {
  voice: string;
  text: string;
  chunks: readonly Float32Array<ArrayBuffer>[];
}

/** One kept line per speaker: tower's lines and a pilot's are kept apart. */
const speakerKey = (clip: Clip) => `${clip.line.speaker} ${clip.line.callsign ?? ''}`;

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
  /** Where a clip's audio goes (radio-fx PLAN, R.4: the radio chain's input for its voice). Default: the context's destination. */
  outputFor?(clip: Clip): AudioNode;
  /** Pauses inside each fetched line shortened to this, ms (3D.2, `?pausecap=`); null or absent: as the voice made them. */
  pauseCapMs?: number | null;
}

export interface WebAudioSink extends AudioSink {
  /** Whether a loaded clip plays a kept line's audio (true) or fetched its own (false), for the trace. */
  replayed(clipId: number): boolean;
  /** The gaps in a loaded clip's latest play (3D.2), until it's released. */
  gaps(clipId: number): Gaps;
}

/** `report`: a clip's audio failed. The line still ends, so the radio moves on, but it's said. */
export function webAudioSink(ctx: AudioContextLike, source: PcmSource, report: (clip: Clip, error: string) => void, options: SinkOptions = {}): WebAudioSink {
  const entries = new Map<number, Entry>();
  /** By speakerKey, least recently heard first. */
  const kept = new Map<string, Kept>();

  const entry = (id: number): Entry => {
    const e = entries.get(id);
    if (e === undefined) throw new Error(`radio audio: no clip ${id} (never loaded, or released)`);
    return e;
  };

  const finishIfDone = (e: Entry) => {
    const p = e.playing;
    if (p === null || !e.done || p.scheduled < e.chunks.length || p.live > 0) return;
    e.playing = null;
    e.playedThrough = true;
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
      node.connect(options.outputFor?.(e.clip) ?? ctx.destination);
      const at = Math.max(ctx.currentTime, p.nextAt);
      if (p.scheduled === 1) options.onFirstSample?.(e.clip, outputPageMs(ctx, at));
      else if (at > p.nextAt) {
        e.gaps.count++;
        e.gaps.ms += (at - p.nextAt) * 1000;
      }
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

  const clearDeadline = (e: Entry) => {
    if (e.deadline !== null) clearTimeout(e.deadline);
    e.deadline = null;
  };

  /** The clip's audio is all here, or (`error`) no more is coming. */
  const finishFetch = (e: Entry, error: string | null) => {
    clearDeadline(e);
    if (error !== null) {
      e.failed = true;
      report(e.clip, error);
    }
    e.done = true;
    finishIfDone(e);
  };

  const awaitAudio = (e: Entry) => {
    clearDeadline(e);
    e.deadline = setTimeout(() => finishFetch(e, `no audio for ${AUDIO_TIMEOUT_MS / 1000} s`), AUDIO_TIMEOUT_MS);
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
      const heard = kept.get(speakerKey(clip));
      if (heard !== undefined && heard.voice === clip.voice.name && heard.text === clip.line.text) {
        entries.set(clip.id, { clip, chunks: [...heard.chunks], done: true, failed: false, playedThrough: false, replayed: true, playing: null, gaps: { count: 0, ms: 0 }, deadline: null });
        return;
      }
      const e: Entry = { clip, chunks: [], done: false, failed: false, playedThrough: false, replayed: false, playing: null, gaps: { count: 0, ms: 0 }, deadline: null };
      entries.set(clip.id, e);
      const cap = options.pauseCapMs == null ? null : pauseCap(options.pauseCapMs, VOICE_SAMPLE_RATE);
      /** Released meanwhile, or given up on: what still comes is ignored. */
      const over = () => entries.get(clip.id) !== e || e.done;
      awaitAudio(e);
      source(
        clip,
        (pcm) => {
          if (over()) return;
          awaitAudio(e); // the next chunk, or the end
          const samples = cap === null ? toFloat(pcm) : cap(toFloat(pcm));
          if (samples.length === 0) return; // all pause past the cap: a buffer can't be empty
          e.chunks.push(samples);
          schedule(e);
        },
        (error) => {
          if (!over()) finishFetch(e, error);
        },
      );
    },
    play(id, ended) {
      const e = entry(id);
      if (e.playing !== null) throw new Error(`radio audio: clip ${id} is already playing`);
      e.playing = { ended, nodes: [], scheduled: 0, nextAt: ctx.currentTime + LEAD_S, live: 0 };
      e.gaps = { count: 0, ms: 0 };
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
      clearDeadline(e);
      entries.delete(id);
      if (!e.playedThrough || e.failed) return;
      const key = speakerKey(e.clip);
      kept.delete(key); // re-set below, so it's the most recently heard
      kept.set(key, { voice: e.clip.voice.name, text: e.clip.line.text, chunks: e.chunks });
      for (const oldest of kept.keys()) {
        if (kept.size <= KEPT_LINES) break;
        kept.delete(oldest);
      }
    },
    replayed(id) {
      return entry(id).replayed;
    },
    gaps(id) {
      const { count, ms } = entry(id).gaps;
      return { count, ms };
    },
  };
}
