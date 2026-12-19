// Voice (Phase 2 PLAN, 2.5 and 2.6; hosted-voice PLAN, Task 7). main.ts imports this file in the dev
// build, and in a production build only when `VITE_VOICE_SERVER_URL` is set and the player gave
// the voice password (game/voice-password.ts): a build without the URL never reaches for a server.
//
// It connects to the voice server: in dev the local one (`npm run voice-server`, no password), in
// production the hosted one, sending the password first. With no server, or one that refuses,
// voice is off and the game is as it always was. With one:
// - the radio (src/voice/radio.ts) plays through Web Audio (radio-audio.ts), fed by the server's
//   voices (voice-client.ts), and the speaker (voice.ts) puts the session's lines on it (2.5)
// - holding Space talks (2.6): the microphone, through capture-worklet.js at 16 kHz, streams to
//   the transmitter (transmit.ts), which hears, interprets and applies each transmission
// - once the session exists, the interpreter is primed with its prompt (review-fixes 2.2), so the
//   player's first transmission isn't the slow first request. One paid request, about $0.0004.
//
// Chrome keeps an AudioContext suspended until the page gets a click or a key, so audio starts on
// the first one. Dev aids: `window.atcRadioTrace`, every line aired (and a `console.debug` per
// line), each marked replayed or fetched (2.12); `window.atcRadioSpeaks`, every speak request the
// radio's lines sent, so a replayed line can be seen to send none; `window.atcTransmitSpeech(text,
// voice)`, a controller transmission synthesized with one of the server's voices and sent as if
// spoken into the mic, for checks without a microphone (Phase 0's 0.6 method).

import type { Airport } from '../../airport/types.ts';
import type { RadioLine } from '../../voice/lines.ts';
import type { BrowserRow } from '../../voice/session-log.ts';
import { CLOSE, closeReason, MIC_SAMPLE_RATE, VOICE_SAMPLE_RATE } from '../../voice/protocol.ts';
import { Radio, type Clip, type Clock } from '../../voice/radio.ts';
import { voiceNamed } from '../../voice/voices.ts';
import type { LogLine } from './event-log.ts';
import { searchWithoutSeed, type InterpMode, type RadioFxMode } from './params.ts';
import { webAudioSink, type PcmSource } from './radio-audio.ts';
import { createRadioFx, RADIO_FX_DEFAULT } from './radio-fx.ts';
import { withRadioFx } from './radio-fx-sink.ts';
import type { Session, SessionRadio } from './session.ts';
import { Transmitter } from './transmit.ts';
import { createSpeaker, type TraceEntry } from './voice.ts';
import { connectVoice, ProtocolMismatchError, VoiceCloseError, type VoiceClient } from './voice-client.ts';
import { clearPassword } from './voice-password.ts';

/** The voice server's address: src/server/server.ts's HOST and DEFAULT_PORT (src/web/ never imports src/server/). */
export const VOICE_SERVER_URL = 'ws://127.0.0.1:8742/ws';
/** How long to wait for the server's hello before playing without voice. */
const CONNECT_TIMEOUT_MS = 3000;
/**
 * The hosted server's. It refuses at once, but Fly's proxy then holds the connection open for 5 s, and a
 * browser gives the code only when it counts the connection over: 2 s in Chrome. Too short, and a wrong
 * password reads as an unreachable server and is kept.
 */
const HOSTED_CONNECT_TIMEOUT_MS = 10_000;
/** Mic frames: 20 ms at 16 kHz (capture-worklet.js). */
const FRAME_SAMPLES = 320;

declare global {
  interface Window {
    /** Dev only: every line the radio has aired. */
    atcRadioTrace?: readonly TraceEntry[];
    /** Dev only: every speak request for a radio line, in order (atcTransmitSpeech's own aren't in it). */
    atcRadioSpeaks?: ReadonlyArray<{ clip: number; voice: string; text: string }>;
    /** Dev only: `text` said in `voice` and sent as a transmission; resolves at the key's release. */
    atcTransmitSpeech?: (text: string, voice?: string) => Promise<void>;
  }
}

/** Push-to-talk, for main.ts's keys. */
export interface Talk {
  keyDown(): void;
  keyUp(): void;
  /** The page lost focus mid-transmission. */
  cancel(): void;
  readonly isTalking: boolean;
}

export interface GameVoice {
  /** For createSession. */
  radio: SessionRadio;
  pause(): void;
  resume(): void;
  /** Once the session exists: push-to-talk on it, with its lines for the log. */
  attach(session: Session, log: (lines: LogLine[]) => void): Talk;
  /** A line's audio failed, or the server went away: for the log. */
  onProblem(listener: (message: string) => void): void;
  /** For the log at the start. */
  status: string;
  /** A row for the session log (3A.5: the end-of-session report). */
  logRow(row: BrowserRow): void;
}

/** Where to connect: `password` null is the local dev server, which has none; a string is a hosted server's. */
export interface VoiceServer {
  url: string;
  password: string | null;
}

/**
 * The log row for a line whose audio failed, or null once the server is lost: the loss was said
 * once, every later line fails for it, and the radio log still has the words.
 */
export function failedLineRow(clip: Clip, error: string, serverLost: boolean): string | null {
  return serverLost ? null : `${clip.line.callsign ?? 'Radio'}: the line "${clip.line.text}" failed: ${error}`;
}

export type VoiceStart = { on: true; voice: GameVoice } | { on: false; reason: string };

/** `radioFx` (radio-fx PLAN, R.4): `on` plays the radio's lines through the radio chain (radio-fx.ts); `off` builds none of it. */
/** `pauseCapMs`: pauses inside a line shortened to this (3D.2, `?pausecap=`); null: as the voices make them. */
export async function startVoice(airport: Airport, seed: number, interp: InterpMode, radioFx: RadioFxMode, pauseCapMs: number | null, server: VoiceServer): Promise<VoiceStart> {
  let client: VoiceClient;
  const socket = new WebSocket(server.url);
  let timer: number | undefined;
  const timeoutMs = server.password === null ? CONNECT_TIMEOUT_MS : HOSTED_CONNECT_TIMEOUT_MS;
  try {
    client = await Promise.race([
      connectVoice(socket, server.password === null ? null : { password: server.password, airport }),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`no hello in ${timeoutMs} ms`)), timeoutMs);
      }),
    ]);
  } catch (e) {
    socket.close();
    const why = e instanceof Error ? e.message : String(e);
    if (server.password === null) return { on: false, reason: `no voice server at ${server.url} (${why}). Start one with npm run voice-server, then reload.` };
    if (e instanceof VoiceCloseError && e.code === CLOSE.badPassword) {
      // A URL with a seed skips the setup screen, so without both of these a reload would never ask again.
      clearPassword();
      window.history.replaceState(null, '', `${window.location.pathname}${searchWithoutSeed(window.location.search)}`);
      return { on: false, reason: `${why}. Reload to try again.` };
    }
    // A code the server chose has its own words (closeReason), and a page and server that differ say to reload;
    // anything else is for a friend, not for the console.
    if (e instanceof ProtocolMismatchError || (e instanceof VoiceCloseError && closeReason(e.code) !== null)) return { on: false, reason: why };
    return { on: false, reason: "the voice server couldn't be reached, so you're playing typed." };
  } finally {
    window.clearTimeout(timer);
  }

  const problems: Array<(message: string) => void> = [];
  const problem = (message: string) => {
    for (const p of problems) p(message);
  };
  client.onProblem(problem);

  const audio = new AudioContext();
  const startAudio = () => {
    if (audio.state === 'suspended') void audio.resume();
  };
  window.addEventListener('pointerdown', startAudio);
  window.addEventListener('keydown', startAudio);

  const clock: Clock = {
    now: () => performance.now(),
    setTimer: (fn, ms) => window.setTimeout(fn, ms),
    clearTimer: (id) => window.clearTimeout(id as number),
  };
  let transmitter: Transmitter | null = null;
  const speaks: Array<{ clip: number; voice: string; text: string }> = [];
  window.atcRadioSpeaks = speaks;
  const speak: PcmSource = (clip, onPcm, onEnd) => {
    speaks.push({ clip: clip.id, voice: clip.voice.name, text: clip.line.text });
    client.speak(clip, onPcm, onEnd);
  };
  const fx = radioFx === 'on' ? createRadioFx(audio, RADIO_FX_DEFAULT) : null;
  const report = (clip: Clip, error: string) => {
    const row = failedLineRow(clip, error, client.isLost);
    if (row !== null) problem(row);
  };
  const sink = webAudioSink(audio, speak, report, {
    onFirstSample: (clip, pageMs) => transmitter?.firstSample(clip, pageMs),
    pauseCapMs,
    ...(fx === null ? {} : { outputFor: (clip) => fx.inputFor(clip.voice.name) }),
  });
  // The Radio keys the chain through the wrapper; the speaker asks the sink itself what was replayed.
  const radio = new Radio(fx === null ? sink : withRadioFx(sink, fx, () => audio.currentTime), clock);
  radio.onEvent((e) => console.debug(`radio ${e.type} ${Math.round(e.at)} ms ${e.clip.voice.name}: ${e.clip.line.text}`));
  const speaker = createSpeaker({ airport, seed, radio, replayed: (id) => sink.replayed(id) });
  window.atcRadioTrace = speaker.trace;
  // The session log (2.7): the server writes these with its own rows, one file per connection.
  // onAired comes in the radio's end or cut event, before the sink releases the clip, so its gaps are there to read.
  speaker.onAired((e) => {
    const gaps = sink.gaps(e.clip);
    client.log({ kind: 'line', clip: e.clip, speaker: e.speaker, callsign: e.callsign, voice: e.voice, text: e.text, start: e.start, end: e.end, cut: e.cut, replayed: e.replayed, gaps: gaps.count, gapMs: gaps.ms });
  });

  return {
    on: true,
    voice: {
      radio: speaker,
      pause: () => radio.pause(),
      resume: () => radio.resume(),
      onProblem: (listener) => problems.push(listener),
      logRow: (row) => client.log(row),
      status: `Voice on (${interp} interpreter, radio FX ${radioFx}, ${pauseCapMs === null ? 'pauses as voiced' : `pauses capped at ${pauseCapMs} ms`}).${audio.state === 'suspended' ? ' Click the page or press a key to start the radio.' : ''}`,
      attach(session, log) {
        const tx = new Transmitter({ session, radio, server: client, interp, now: () => performance.now(), lastLines: () => speaker.lastLines(), log, writeRow: (row) => client.log(row) });
        transmitter = tx;
        tx.prime();
        window.atcTransmitSpeech = (text, voice = 'Rob') => transmitSpeech(client, tx, text, voice);
        return microphone(tx, problem);
      },
    },
  };
}

/** A worklet's chunk, or its "stopped" after the last one. */
type CaptureMessage = { type: 'chunk'; pcm: ArrayBuffer } | { type: 'stopped' };

/**
 * The microphone, asked for at once. Until it's ready (or if it's refused), Space says so in the
 * log instead of opening a transmission with no audio.
 */
function microphone(tx: Transmitter, problem: (message: string) => void): Talk {
  let node: AudioWorkletNode | null = null;
  let failed: string | null = null;
  /** The key's release, while the worklet sends the last frame. */
  let releasing: number | null = null;

  void (async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext({ sampleRate: MIC_SAMPLE_RATE });
      if (ctx.sampleRate !== MIC_SAMPLE_RATE) throw new Error(`the capture context runs at ${ctx.sampleRate} Hz, not ${MIC_SAMPLE_RATE}`);
      await ctx.audioWorklet.addModule(new URL('./capture-worklet.js', import.meta.url));
      const worklet = new AudioWorkletNode(ctx, 'capture');
      ctx.createMediaStreamSource(stream).connect(worklet);
      worklet.port.onmessage = (e: MessageEvent<CaptureMessage>) => {
        if (e.data.type === 'chunk') tx.audio(new Uint8Array(e.data.pcm));
        else if (releasing !== null) {
          tx.keyUp(releasing);
          releasing = null;
        }
      };
      await ctx.resume();
      node = worklet;
    } catch (e) {
      failed = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
      problem(`no microphone (${failed}). Allow it in Chrome's address bar and reload; typed commands still work.`);
    }
  })();

  return {
    keyDown() {
      if (node === null) {
        problem(failed === null ? 'the microphone isn’t ready yet' : `no microphone (${failed})`);
        return;
      }
      if (tx.isTalking || releasing !== null) return;
      tx.keyDown();
      node.port.postMessage('start');
    },
    keyUp() {
      if (node === null || !tx.isTalking || releasing !== null) return;
      releasing = performance.now();
      node.port.postMessage('stop');
    },
    cancel() {
      if (node === null || !tx.isTalking) return;
      node.port.postMessage('stop');
      releasing = null;
      tx.cancel();
    },
    get isTalking() {
      return tx.isTalking;
    },
  };
}

/** PCM16LE at VOICE_SAMPLE_RATE to MIC_SAMPLE_RATE, by linear interpolation. */
function toMicRate(chunks: readonly Uint8Array[]): Int16Array {
  const bytes = chunks.reduce((n, c) => n + c.length, 0);
  const joined = new Uint8Array(bytes);
  let at = 0;
  for (const c of chunks) {
    joined.set(c, at);
    at += c.length;
  }
  const view = new DataView(joined.buffer);
  const n = bytes / 2;
  const sample = (i: number) => view.getInt16(Math.min(i, n - 1) * 2, true);
  const step = VOICE_SAMPLE_RATE / MIC_SAMPLE_RATE;
  const out = new Int16Array(Math.floor(n / step));
  for (let i = 0; i < out.length; i++) {
    const x = i * step;
    const k = Math.floor(x);
    out[i] = Math.round(sample(k) + (sample(k + 1) - sample(k)) * (x - k));
  }
  return out;
}

/** Dev only: `text` in `voice`, sent through `tx` as if spoken into the mic, in real time. */
async function transmitSpeech(client: VoiceClient, tx: Transmitter, text: string, voice: string): Promise<void> {
  const line: RadioLine = { speaker: 'pilot', callsign: null, text };
  const chunks: Uint8Array[] = [];
  await new Promise<void>((resolve, reject) =>
    client.speak({ id: 0, line, voice: voiceNamed(voice) }, (pcm) => chunks.push(pcm), (error) => (error === null ? resolve() : reject(new Error(`atcTransmitSpeech: ${error}`)))),
  );
  const samples = toMicRate(chunks);
  tx.keyDown();
  for (let i = 0; i < samples.length; i += FRAME_SAMPLES) {
    const frame = new Int16Array(FRAME_SAMPLES);
    frame.set(samples.subarray(i, i + FRAME_SAMPLES));
    tx.audio(new Uint8Array(frame.buffer));
    await new Promise((r) => setTimeout(r, (FRAME_SAMPLES / MIC_SAMPLE_RATE) * 1000));
  }
  tx.keyUp();
}
