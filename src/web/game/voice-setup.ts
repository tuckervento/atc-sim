// Voice in the dev build (Phase 2 PLAN, 2.5). main.ts imports this file only under
// `import.meta.env.DEV`, Vite's build-time switch, so the production build (GitHub Pages) leaves
// it out, with everything it imports: the built page never reaches for the voice server.
//
// In the dev build it connects to the voice server (`npm run voice-server`). With no server,
// voice is off and the game is as it always was. With one: the radio (src/voice/radio.ts) plays
// through Web Audio (radio-audio.ts), fed by the server's voices (voice-client.ts), and the
// speaker (voice.ts) puts the session's lines on it.
//
// Chrome keeps an AudioContext suspended until the page gets a click or a key, so audio starts on
// the first one. The dev trace of every line aired is `window.atcRadioTrace`, and a
// `console.debug` per line.

import type { Airport } from '../../airport/types.ts';
import { Radio, type Clock } from '../../voice/radio.ts';
import { webAudioSink } from './radio-audio.ts';
import type { SessionRadio } from './session.ts';
import { createSpeaker, type TraceEntry } from './voice.ts';
import { connectVoice } from './voice-client.ts';

/** The voice server's address: src/server/server.ts's HOST and DEFAULT_PORT (src/web/ never imports src/server/). */
export const VOICE_SERVER_URL = 'ws://127.0.0.1:8742/ws';
/** How long to wait for the server's hello before playing without voice. */
const CONNECT_TIMEOUT_MS = 3000;

declare global {
  interface Window {
    /** Dev only: every line the radio has aired. */
    atcRadioTrace?: readonly TraceEntry[];
  }
}

export interface GameVoice {
  /** For createSession. */
  radio: SessionRadio;
  pause(): void;
  resume(): void;
  /** A line's audio failed, or the server went away: for the log. */
  onProblem(listener: (message: string) => void): void;
  /** For the log at the start. */
  status: string;
}

export type VoiceStart = { on: true; voice: GameVoice } | { on: false; reason: string };

export async function startVoice(airport: Airport, seed: number): Promise<VoiceStart> {
  let client;
  const socket = new WebSocket(VOICE_SERVER_URL);
  let timer: number | undefined;
  try {
    client = await Promise.race([
      connectVoice(socket),
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(`no hello in ${CONNECT_TIMEOUT_MS} ms`)), CONNECT_TIMEOUT_MS);
      }),
    ]);
  } catch (e) {
    socket.close();
    return { on: false, reason: `no voice server at ${VOICE_SERVER_URL} (${e instanceof Error ? e.message : String(e)}). Start one with npm run voice-server, then reload.` };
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
  const sink = webAudioSink(audio, client.speak, (clip, error) => problem(`${clip.line.callsign ?? 'Radio'}: the line "${clip.line.text}" failed: ${error}`));
  const radio = new Radio(sink, clock);
  radio.onEvent((e) => console.debug(`radio ${e.type} ${Math.round(e.at)} ms ${e.clip.voice.name}: ${e.clip.line.text}`));
  const speaker = createSpeaker({ airport, seed, radio });
  window.atcRadioTrace = speaker.trace;

  return {
    on: true,
    voice: {
      radio: speaker,
      pause: () => radio.pause(),
      resume: () => radio.resume(),
      onProblem: (listener) => problems.push(listener),
      status: audio.state === 'suspended' ? 'Voice on. Click the page or press a key to start the radio.' : 'Voice on.',
    },
  };
}
