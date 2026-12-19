// The voice server's wire protocol (Phase 2 PLAN, 2.1). JSON text frames carry requests and
// answers; binary frames carry audio. The server (src/server/) and the browser (src/web/, from
// 2.5) both use this file, so it needs neither Node nor the DOM: Uint8Array and DataView only.
//
// The server offers the three services as separate requests (speech-to-text, the interpreter,
// a voice) and the browser chains them, because the sim, and with it the interpreter's context
// and the readback, lives in the browser. Phase 0 measured the localhost hop at under 1 ms.
//
// Requests carry an `id` the client picks (a u32); every answer, error and audio frame names it.
// A `log` row is not a request: it has no id, and only an error (with id null) answers it.

import { parseLogRow, type BrowserRow } from './session-log.ts';

/**
 * Sent in `hello`; the client refuses any other. Raise it when a change here would break a page or
 * a server that's a deploy behind (the hosted page and server deploy separately).
 */
export const PROTOCOL_VERSION = 2;

/** Microphone audio, client to server: PCM16LE mono at this rate (Deepgram's linear16). */
export const MIC_SAMPLE_RATE = 16_000;
/** Voice audio, server to client: PCM16LE mono at this rate (both voice providers). */
export const VOICE_SAMPLE_RATE = 24_000;

// ---- binary: audio -----------------------------------------------------------------------

/** `mic`: the player's speech, up. `voice`: a pilot's or tower's line, down. */
export type AudioKind = 'mic' | 'voice';

export interface AudioFrame {
  kind: AudioKind;
  id: number;
  /** Whole 16-bit little-endian samples. */
  pcm: Uint8Array;
}

/** Layout: [kind u8][id u32 LE][PCM16LE]. */
const HEADER_BYTES = 5;
const KIND_BYTE: Record<AudioKind, number> = { mic: 1, voice: 2 };

export function encodeAudio(frame: AudioFrame): Uint8Array {
  if (!Number.isInteger(frame.id) || frame.id < 0 || frame.id > 0xffff_ffff) throw new Error(`audio frame id must be a u32, got ${frame.id}`);
  if (frame.pcm.length % 2 !== 0) throw new Error(`audio frame ${frame.id}: ${frame.pcm.length} bytes isn't whole 16-bit samples`);
  const out = new Uint8Array(HEADER_BYTES + frame.pcm.length);
  const view = new DataView(out.buffer);
  view.setUint8(0, KIND_BYTE[frame.kind]);
  view.setUint32(1, frame.id, true);
  out.set(frame.pcm, HEADER_BYTES);
  return out;
}

/** Throws for a frame too short for its header, an unknown kind, or a half sample. */
export function decodeAudio(bytes: Uint8Array): AudioFrame {
  if (bytes.length < HEADER_BYTES) throw new Error(`audio frame of ${bytes.length} bytes is shorter than its ${HEADER_BYTES}-byte header`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const kindByte = view.getUint8(0);
  const kind = (Object.keys(KIND_BYTE) as AudioKind[]).find((k) => KIND_BYTE[k] === kindByte);
  if (kind === undefined) throw new Error(`audio frame has unknown kind byte ${kindByte}`);
  const id = view.getUint32(1, true);
  const pcm = bytes.subarray(HEADER_BYTES);
  if (pcm.length % 2 !== 0) throw new Error(`audio frame ${id}: ${pcm.length} bytes isn't whole 16-bit samples`);
  return { kind, id, pcm };
}

// ---- text: requests and answers ----------------------------------------------------------

/** Longer than any password the server would be given. */
export const MAX_PASSWORD_CHARS = 200;

/** A JSON Schema, passed through to the language model untouched. */
export type JsonSchema = Record<string, unknown>;

export type ClientMessage =
  /** The shared password, before anything else, to a server in public mode. A local server ignores it. */
  | { type: 'auth'; password: string }
  /** Push-to-talk down: open a speech-to-text turn. `hints`: words to listen for (taxiways, airlines). */
  | { type: 'stt-start'; id: number; hints: string[] }
  /** Push-to-talk up: finish the turn; a `transcript` follows. */
  | { type: 'stt-end'; id: number }
  /** Drop the turn (the page lost focus mid-transmission); nothing follows. */
  | { type: 'stt-cancel'; id: number }
  /** `prompt` is the static, cacheable part (2.3 owns it); `schema` asks for strict JSON, or null for free text. */
  | { type: 'interpret'; id: number; prompt: string; context: string; transcript: string; schema: JsonSchema | null }
  /** Say `text` in the voice named `voice` (src/voice/voices.ts). */
  | { type: 'speak'; id: number; voice: string; text: string }
  /** A row for the session log (session-log.ts), written as it comes. Nothing answers it, except an error. */
  | { type: 'log'; row: BrowserRow };

/**
 * A client's text frame, checked field by field. Throws a message naming the message type and
 * the field, so the server can answer with an `error` frame instead of acting on half a request.
 */
export function parseClientMessage(text: string): ClientMessage {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error(`message isn't JSON: ${text.slice(0, 80)}`);
  }
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('message is not an object');
  const m = raw as Record<string, unknown>;
  const type = m.type;
  const id = (): number => {
    const v = m.id;
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 0xffff_ffff) throw new Error(`${String(type)}: id must be a u32`);
    return v;
  };
  const str = (field: string): string => {
    const v = m[field];
    if (typeof v !== 'string') throw new Error(`${String(type)}: ${field} must be a string`);
    return v;
  };
  switch (type) {
    case 'auth': {
      const password = str('password');
      if (password.length > MAX_PASSWORD_CHARS) throw new Error(`auth: password is over ${MAX_PASSWORD_CHARS} characters`);
      return { type, password };
    }
    case 'stt-start': {
      const i = id();
      const hints = m.hints;
      if (!Array.isArray(hints) || !hints.every((h) => typeof h === 'string')) throw new Error('stt-start: hints must be a list of strings');
      return { type, id: i, hints: hints as string[] };
    }
    case 'stt-end':
    case 'stt-cancel':
      return { type, id: id() };
    case 'interpret': {
      const i = id();
      const [prompt, context, transcript] = [str('prompt'), str('context'), str('transcript')];
      const schema = m.schema;
      if (schema !== null && (typeof schema !== 'object' || Array.isArray(schema))) throw new Error('interpret: schema must be an object or null');
      return { type, id: i, prompt, context, transcript, schema: schema as JsonSchema | null };
    }
    case 'speak': {
      const i = id();
      return { type, id: i, voice: str('voice'), text: str('text') };
    }
    case 'log':
      return { type, row: parseLogRow(m.row) };
    default:
      throw new Error(`unknown message type ${JSON.stringify(type)}`);
  }
}

export interface SttTimings {
  /** Turn start to the provider being ready for audio. */
  connectMs: number;
  /** The provider was ready before release: connection setup was hidden behind the hold. */
  readyBeforeRelease: boolean;
  /** Release to the final transcript. */
  finalMs: number;
  /** Audio received for the turn. */
  audioMs: number;
  usd: number;
}

export interface InterpretTimings {
  ms: number;
  /** The provider's own processing time, when it reports one. */
  serverMs: number | null;
  /** The request opened a new connection (a cold one costs about 0.4 s). */
  newConnection: boolean;
  usd: number;
}

export interface SpeakTimings {
  /** Request to the first audio byte. */
  firstByteMs: number;
  ms: number;
  usd: number;
}

export type ServerMessage =
  /**
   * On connect (in public mode, after the password): the voices this server can speak in, its
   * PROTOCOL_VERSION, and for each airport it allows, by id, the hash of the requests it takes
   * (requests.ts). `hashes` is null from a local server, which takes any.
   */
  | { type: 'hello'; voices: string[]; protocol: number; hashes: Readonly<Record<string, string>> | null }
  | { type: 'transcript'; id: number; text: string; timings: SttTimings }
  | { type: 'answer'; id: number; text: string; timings: InterpretTimings }
  /** Audio frames with this id follow, then `speak-end`. */
  | { type: 'speak-start'; id: number }
  | { type: 'speak-end'; id: number; timings: SpeakTimings }
  /** A request failed, or a message couldn't be read (id null). `where`: which part failed. */
  | { type: 'error'; id: number | null; where: string; message: string };

// ---- close codes -------------------------------------------------------------------------

/** Why a server in public mode closed the socket (4000–4999 are the application's to use). */
export const CLOSE = { badPassword: 4401, budgetSpent: 4402, authTimeout: 4408, lockedOut: 4429, full: 4503 } as const;

const CLOSE_REASONS: ReadonlyMap<number, string> = new Map([
  [CLOSE.badPassword, 'wrong voice password'],
  [CLOSE.budgetSpent, 'voice is done for today (the daily budget is spent); playing typed'],
  [CLOSE.authTimeout, "the voice server didn't get a password in time"],
  [CLOSE.lockedOut, 'too many wrong passwords; try again in 10 minutes'],
  [CLOSE.full, 'voice is full right now; playing typed'],
]);

/** What to tell the player about a close code; null for one that isn't in CLOSE (1006: the connection dropped). */
export function closeReason(code: number): string | null {
  return CLOSE_REASONS.get(code) ?? null;
}
