// The three AI services behind interfaces (PRD Goal 6, §9.2): speech-to-text, the interpreter's
// language model, and the voices. Each has a cloud implementation (deepgram.ts, openai.ts,
// cartesia.ts and elevenlabs.ts); moving one to a local backend, such as an Ollama-style server,
// means writing another implementation of that interface. Nothing here names a provider.
//
// Failures throw, with the message already redacted. Nothing comes back empty in place of an
// error: a turn with no final transcript is an error, not "".

import type { JsonSchema } from '../voice/protocol.ts';
import type { VoiceSpec } from '../voice/voices.ts';

// ---- speech-to-text ----------------------------------------------------------------------

export interface SpeechToText {
  /** Opens a turn at push-to-talk down, so connection setup hides behind the hold. */
  startTurn(options: { hints: readonly string[] }): SttTurn;
}

export interface SttTurn {
  /** Resolves when audio is flowing to the provider; rejects if it can't connect. */
  readonly ready: Promise<void>;
  /** PCM16LE mono at MIC_SAMPLE_RATE. Audio pushed before `ready` is kept and sent after. */
  push(pcm: Uint8Array): void;
  /** Push-to-talk up: the final transcript. Rejects if none comes. */
  finish(): Promise<SttResult>;
  /** Drops the turn: nothing more is sent, and no transcript comes. */
  cancel(): void;
}

export interface SttResult {
  transcript: string;
  /** Turn start to ready for audio. */
  connectMs: number;
  /** Ready came before finish() was called: setup was hidden behind the hold. */
  readyBeforeRelease: boolean;
  /** finish() called to the final transcript. */
  finalMs: number;
  /** Audio pushed in the turn. */
  audioMs: number;
  usd: number;
}

// ---- the interpreter's language model ----------------------------------------------------

export interface InterpretRequest {
  /** The static part: the same for every call in a session, so the provider can cache it. */
  prompt: string;
  /** The live part: the flights on frequency now. */
  context: string;
  /** What the player said. */
  transcript: string;
  /** Strict JSON in this shape, or null for free text. */
  schema: JsonSchema | null;
}

export interface InterpretResult {
  /** The model's answer, as text. Parsing it is the caller's job (2.3). */
  text: string;
  ms: number;
  /** The provider's own processing time, when it reports one. */
  serverMs: number | null;
  /** The request opened a new connection. */
  newConnection: boolean;
  usd: number;
}

export interface Interpreter {
  interpret(request: InterpretRequest): Promise<InterpretResult>;
}

// ---- voices ------------------------------------------------------------------------------

export interface SpeakResult {
  /** Request to the first audio byte. */
  firstByteMs: number;
  ms: number;
  chars: number;
  usd: number;
}

export interface Voice {
  /** Streams `text` in `voice` to `onPcm` as it arrives: whole PCM16LE samples at VOICE_SAMPLE_RATE. */
  speak(request: { voice: VoiceSpec; text: string }, onPcm: (pcm: Uint8Array) => void): Promise<SpeakResult>;
}

/** Each provider's voice service; the server picks by the voice's provider. */
export type Voices = Readonly<Record<VoiceSpec['provider'], Voice>>;

/** Everything the server relays. */
export interface Services {
  stt: SpeechToText;
  interpreter: Interpreter;
  voices: Voices;
}
