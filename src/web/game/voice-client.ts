// The browser's side of the voice server (Phase 2 PLAN, 2.5 and 2.6; protocol in
// src/voice/protocol.ts). Three requests, each with an id from one counter:
// - `speak` (2.5): a line's text in a voice, answered by PCM frames under its id, then
//   `speak-end`. It's a PcmSource, so it feeds the radio's Web Audio sink (radio-audio.ts).
// - a speech-to-text turn (2.6): `stt-start` at key-down, the mic's PCM frames under its id,
//   `stt-end` at release, answered by a `transcript`; or `stt-cancel`, answered by nothing.
// - `interpret` (2.6): the prompt, live context and transcript, answered by the model's text.
// - `log` (2.7): a row for the server's session log, answered by nothing (an error has no id, so
//   it's a problem). Rows after the server is lost are dropped: the loss was said once, and only
//   the server writes the log.
//
// The socket is injected (a browser WebSocket in voice-setup.ts, a fake in tests). An `error`
// for an id fails that request; a lost server fails every open request and every later one,
// each with the reason.
//
// A request the radio's frequency waits on is given up on at a deadline (review-fixes 2.4): a turn's
// transcript, from its release, and an `interpret`. It fails like any other, so the player hears "say
// again"; an answer that comes after that is ignored. A `speak` has its deadline in radio-audio.ts.

import type { Airport } from '../../airport/types.ts';
import { closeReason, decodeAudio, encodeAudio, PROTOCOL_VERSION, type InterpretTimings, type JsonSchema, type ServerMessage, type SttTimings } from '../../voice/protocol.ts';
import { requestsHash } from '../../voice/requests.ts';
import type { BrowserRow } from '../../voice/session-log.ts';
import { VOICES } from '../../voice/voices.ts';
import type { PcmSource } from './radio-audio.ts';

/**
 * From a turn's release to its transcript: just over the server's own 5 s (FINAL_TIMEOUT_MS,
 * src/server/deepgram.ts). The server also waits for a speech-to-text connection still opening at
 * the release, and this can give up before that does.
 */
export const STT_END_TIMEOUT_MS = 6_000;
/** From an `interpret` to its answer: just over the server's own 15 s (TIMEOUT_MS, src/server/openai.ts). */
export const INTERPRET_TIMEOUT_MS = 16_000;

/** The parts of a browser WebSocket the client uses. */
export interface SocketLike {
  binaryType: string;
  onopen: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(): void;
}

/** The socket closed before hello, with this close code: voice-setup.ts tells a wrong password (CLOSE.badPassword) by `code`, not by the message. */
export class VoiceCloseError extends Error {
  readonly code: number;
  constructor(message: string, code: number) {
    super(message);
    this.name = 'VoiceCloseError';
    this.code = code;
  }
}

/**
 * The server's hello had another PROTOCOL_VERSION, or a hosted server's had another hash for the page's
 * airport (src/voice/requests.ts): a page or a server a deploy behind. Reloading the page can fix it.
 */
export class ProtocolMismatchError extends Error {}

export interface Transcript {
  text: string;
  timings: SttTimings;
}

export interface Answer {
  text: string;
  timings: InterpretTimings;
}

export interface SttTurn {
  /** Mic audio: PCM16LE mono at MIC_SAMPLE_RATE. */
  push(pcm: Uint8Array): void;
  /** Release: the final transcript, or the turn's error. */
  end(): Promise<Transcript>;
  /** Drop the turn: nothing follows. */
  cancel(): void;
}

export interface InterpretRequest {
  prompt: string;
  context: string;
  transcript: string;
  schema: JsonSchema | null;
}

export interface VoiceClient {
  /** A line's audio, streamed: a PcmSource for webAudioSink. */
  speak: PcmSource;
  /** Push-to-talk down: a speech-to-text turn listening for `hints`. */
  sttStart(hints: readonly string[]): SttTurn;
  interpret(request: InterpretRequest): Promise<Answer>;
  /** A row for the session log. */
  log(row: BrowserRow): void;
  /** Something went wrong that isn't one request's: a server error with no id, a frame for no request, the connection lost. */
  onProblem(listener: (message: string) => void): void;
  /** The connection is gone, as onProblem said once: every open and later request fails with the same reason. */
  readonly isLost: boolean;
}

/**
 * What an open request does with what comes back under its id. `message` removes the request
 * from the open ones when it's answered; on an error or a lost server the router removes it
 * before calling `fail`, which may run before the request has its id.
 */
interface Handler {
  audio?(pcm: Uint8Array): void;
  message(m: ServerMessage): void;
  fail(reason: string): void;
}

/**
 * Resolves once the server says hello with this page's protocol version and every voice in
 * src/voice/voices.ts; rejects if the socket closes or fails first (a VoiceCloseError, with
 * closeReason's text for a code the server chose), if the versions differ, if a server that limits
 * requests doesn't take this page's at the airport (review-fixes 2.5: it would refuse every
 * transmission), or if the server lacks a voice the radio may ask for. `hosted` is for a server in public
 * mode: the socket's first message is `auth` with its password, sent on open. Without it nothing is
 * sent on open. Nothing else is sent before the hello is accepted.
 */
export function connectVoice(socket: SocketLike, hosted: { password: string; airport: Airport } | null = null): Promise<VoiceClient> {
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => {
    if (hosted !== null) socket.send(JSON.stringify({ type: 'auth', password: hosted.password }));
  };
  const open = new Map<number, Handler>();
  /** Requests failed at their deadline, whose one answer may still come. */
  const givenUp = new Set<number>();
  const problems: Array<(message: string) => void> = [];
  const problem = (message: string) => {
    for (const p of problems) p(message);
  };
  let nextId = 1;
  let lost: string | null = null;

  /** Sends `first` and keeps `handler` for the answers, or fails at once when the server is gone. */
  const request = (handler: Handler, first: (id: number) => object): number => {
    const id = nextId++;
    if (lost !== null) {
      handler.fail(lost);
      return id;
    }
    open.set(id, handler);
    socket.send(JSON.stringify(first(id)));
    return id;
  };

  /** Fails request `id` if it's still open in `ms`. One answered or failed by then isn't in `open`. */
  const giveUpAfter = (id: number, ms: number, where: string, missing: string): void => {
    setTimeout(() => {
      const handler = open.get(id);
      if (handler === undefined) return;
      open.delete(id);
      givenUp.add(id);
      handler.fail(`${where}: no ${missing} in ${ms / 1000} s`);
    }, ms);
  };

  const client: VoiceClient = {
    speak(clip, onPcm, onEnd) {
      const id = request(
        {
          audio: onPcm,
          message(m) {
            if (m.type === 'speak-start') return;
            if (m.type !== 'speak-end') throw new Error(`voice server: a ${m.type} for a speak`);
            open.delete(id);
            onEnd(null);
          },
          fail: onEnd,
        },
        (i) => ({ type: 'speak', id: i, voice: clip.voice.name, text: clip.line.text }),
      );
    },
    sttStart(hints) {
      let failure: string | null = null;
      let waiting: { resolve: (t: Transcript) => void; reject: (e: Error) => void } | null = null;
      const fail = (reason: string) => {
        if (waiting === null) failure ??= reason;
        else waiting.reject(new Error(reason));
        waiting = null;
      };
      const id = request(
        {
          message(m) {
            if (m.type !== 'transcript') throw new Error(`voice server: a ${m.type} for a speech-to-text turn`);
            open.delete(id);
            if (waiting === null) throw new Error(`voice server: a transcript for turn ${id} before its end`);
            waiting.resolve({ text: m.text, timings: m.timings });
            waiting = null;
          },
          fail,
        },
        (i) => ({ type: 'stt-start', id: i, hints }),
      );
      let state: 'open' | 'ended' | 'cancelled' = 'open';
      return {
        push(pcm) {
          if (state !== 'open') throw new Error(`speech-to-text turn ${id} is ${state}: no more audio`);
          if (lost === null && failure === null) socket.send(encodeAudio({ kind: 'mic', id, pcm }) as Uint8Array<ArrayBuffer>);
        },
        end() {
          if (state !== 'open') throw new Error(`speech-to-text turn ${id} is ${state}`);
          state = 'ended';
          return new Promise<Transcript>((resolve, reject) => {
            if (failure !== null) {
              reject(new Error(failure));
              return;
            }
            waiting = { resolve, reject };
            socket.send(JSON.stringify({ type: 'stt-end', id }));
            giveUpAfter(id, STT_END_TIMEOUT_MS, 'stt', 'transcript');
          });
        },
        cancel() {
          if (state !== 'open') throw new Error(`speech-to-text turn ${id} is ${state}`);
          state = 'cancelled';
          open.delete(id);
          if (lost === null) socket.send(JSON.stringify({ type: 'stt-cancel', id }));
        },
      };
    },
    interpret(req) {
      return new Promise<Answer>((resolve, reject) => {
        const id = request(
          {
            message(m) {
              if (m.type !== 'answer') throw new Error(`voice server: a ${m.type} for an interpret`);
              open.delete(id);
              resolve({ text: m.text, timings: m.timings });
            },
            fail: (reason) => reject(new Error(reason)),
          },
          (i) => ({ type: 'interpret', id: i, ...req }),
        );
        giveUpAfter(id, INTERPRET_TIMEOUT_MS, 'interpret', 'answer');
      });
    },
    log(row) {
      if (lost === null) socket.send(JSON.stringify({ type: 'log', row }));
    },
    onProblem(listener) {
      problems.push(listener);
    },
    get isLost() {
      return lost !== null;
    },
  };

  return new Promise((resolve, reject) => {
    let ready = false;
    const fail = (reason: string, code?: number) => {
      if (!ready) {
        reject(code === undefined ? new Error(reason) : new VoiceCloseError(reason, code));
        return;
      }
      if (lost !== null) return;
      lost = reason;
      const handlers = [...open.values()];
      open.clear();
      for (const h of handlers) h.fail(reason);
      problem(reason);
    };
    socket.onclose = (ev) => fail(closeReason(ev.code) ?? 'the voice server closed the connection', ev.code);
    socket.onerror = () => fail('the voice server connection failed');
    socket.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        const frame = decodeAudio(new Uint8Array(ev.data));
        const h = frame.kind === 'voice' ? open.get(frame.id) : undefined;
        if (h?.audio === undefined) problem(`voice server: ${frame.kind} audio for request ${frame.id}, which isn't an open speak`);
        else h.audio(frame.pcm);
        return;
      }
      if (typeof ev.data !== 'string') throw new Error(`voice server: a message of type ${typeof ev.data}`);
      const m = JSON.parse(ev.data) as ServerMessage;
      if (m.type === 'hello') {
        // Before the voices: another version may name them differently. A server from before versions sends none.
        if (m.protocol !== PROTOCOL_VERSION) {
          socket.close();
          reject(new ProtocolMismatchError(`the voice server speaks protocol ${m.protocol ?? 'unversioned'} and this page speaks ${PROTOCOL_VERSION}. Reload the page.`));
          return;
        }
        // An airport the server doesn't list is refused too. Null is a local server, which takes any request.
        if (hosted !== null && m.hashes !== null && m.hashes[hosted.airport.id] !== requestsHash(hosted.airport)) {
          socket.close();
          reject(new ProtocolMismatchError('this page and the voice server are from different versions of the game. Reload the page.'));
          return;
        }
        const missing = VOICES.filter((v) => !m.voices.includes(v.name)).map((v) => v.name);
        if (missing.length > 0) {
          socket.close();
          reject(new Error(`the voice server can't speak as ${missing.join(', ')}`));
          return;
        }
        ready = true;
        resolve(client);
        return;
      }
      const id = m.id;
      if (id === null) {
        problem(`voice server (${m.type === 'error' ? m.where : m.type}): ${m.type === 'error' ? m.message : 'a message with no id'}`);
        return;
      }
      if (givenUp.delete(id)) return; // too late: it was failed at its deadline
      const h = open.get(id);
      if (h === undefined) {
        problem(`voice server: a ${m.type} for request ${id}, which isn't open`);
        return;
      }
      if (m.type === 'error') {
        open.delete(id);
        h.fail(`${m.where}: ${m.message}`);
      } else h.message(m);
    };
  });
}
