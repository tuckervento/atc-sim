// The browser's side of the voice server (Phase 2 PLAN, 2.5; protocol in src/voice/protocol.ts).
// 2.5 uses one request, `speak`: a line's text in a voice, answered by PCM frames under the
// request's id, then `speak-end`, or an `error`. `speak` is a PcmSource, so it feeds the radio's
// Web Audio sink (radio-audio.ts) directly.
//
// The socket is injected (a browser WebSocket in voice-setup.ts, a fake in tests). Failures end
// the clip they belong to with a message, and the radio moves on; a lost server ends every clip
// in flight and every later one, each with the reason.

import { decodeAudio, type ServerMessage } from '../../voice/protocol.ts';
import { VOICES } from '../../voice/voices.ts';
import type { PcmSource } from './radio-audio.ts';

/** The parts of a browser WebSocket the client uses. */
export interface SocketLike {
  binaryType: string;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
  send(data: string): void;
  close(): void;
}

interface Pending {
  onPcm: (pcm: Uint8Array) => void;
  onEnd: (error: string | null) => void;
}

export interface VoiceClient {
  /** A line's audio, streamed: a PcmSource for webAudioSink. */
  speak: PcmSource;
  /** Something went wrong that isn't one clip's: a server error with no id, an audio frame for no request, the connection lost. */
  onProblem(listener: (message: string) => void): void;
}

/**
 * Resolves once the server says hello with every voice in src/voice/voices.ts; rejects if the
 * socket closes or fails first, or if the server lacks a voice the radio may ask for.
 */
export function connectVoice(socket: SocketLike): Promise<VoiceClient> {
  socket.binaryType = 'arraybuffer';
  const pending = new Map<number, Pending>();
  const problems: Array<(message: string) => void> = [];
  const problem = (message: string) => {
    for (const p of problems) p(message);
  };
  let nextId = 1;
  let lost: string | null = null;

  const end = (id: number, error: string | null) => {
    const p = pending.get(id);
    if (p === undefined) {
      problem(`voice server: ${error === null ? 'speak-end' : 'an error'} for request ${id}, which isn't open`);
      return;
    }
    pending.delete(id);
    p.onEnd(error);
  };

  const client: VoiceClient = {
    speak(clip, onPcm, onEnd) {
      if (lost !== null) {
        onEnd(lost);
        return;
      }
      const id = nextId++;
      pending.set(id, { onPcm, onEnd });
      socket.send(JSON.stringify({ type: 'speak', id, voice: clip.voice.name, text: clip.line.text }));
    },
    onProblem(listener) {
      problems.push(listener);
    },
  };

  return new Promise((resolve, reject) => {
    let ready = false;
    const fail = (reason: string) => {
      if (!ready) {
        reject(new Error(reason));
        return;
      }
      if (lost !== null) return;
      lost = reason;
      const open = [...pending.values()];
      pending.clear();
      for (const p of open) p.onEnd(reason);
      problem(reason);
    };
    socket.onclose = () => fail('the voice server closed the connection');
    socket.onerror = () => fail('the voice server connection failed');
    socket.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) {
        const frame = decodeAudio(new Uint8Array(ev.data));
        const p = frame.kind === 'voice' ? pending.get(frame.id) : undefined;
        if (p === undefined) problem(`voice server: ${frame.kind} audio for request ${frame.id}, which isn't open`);
        else p.onPcm(frame.pcm);
        return;
      }
      if (typeof ev.data !== 'string') throw new Error(`voice server: a message of type ${typeof ev.data}`);
      const m = JSON.parse(ev.data) as ServerMessage;
      switch (m.type) {
        case 'hello': {
          const missing = VOICES.filter((v) => !m.voices.includes(v.name)).map((v) => v.name);
          if (missing.length > 0) {
            ready = false;
            socket.close();
            reject(new Error(`the voice server can't speak as ${missing.join(', ')}`));
            return;
          }
          ready = true;
          resolve(client);
          return;
        }
        case 'speak-start':
          return;
        case 'speak-end':
          return end(m.id, null);
        case 'error':
          if (m.id === null) problem(`voice server (${m.where}): ${m.message}`);
          else end(m.id, `${m.where}: ${m.message}`);
          return;
        case 'transcript':
        case 'answer':
          problem(`voice server: an unasked-for ${m.type}`);
          return;
        default:
          problem(`voice server: unknown message ${JSON.stringify((m as { type: unknown }).type)}`);
      }
    };
  });
}
