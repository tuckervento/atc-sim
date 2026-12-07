// The radio without voice (3A.7; Q): the built page, and dev with no voice server. The game's
// pilots speak as they do with voice (voice.ts, the speaker) on the one frequency (radio.ts), with
// a sink that plays nothing and holds the frequency for each line's reading time
// (silent-sink.ts). So the radio log reads, ordered and paced, as the frequency would sound.

import type { Airport } from '../../airport/types.ts';
import { Radio, type Clock } from '../../voice/radio.ts';
import { silentSink } from '../../voice/silent-sink.ts';
import { createSpeaker, type Speaker } from './voice.ts';

export interface SilentRadio {
  /** For createSession. */
  speaker: Speaker;
  pause(): void;
  resume(): void;
}

export function createSilentRadio(airport: Airport, seed: number, clock: Clock): SilentRadio {
  const radio = new Radio(silentSink(clock), clock);
  // No audio, so nothing is ever replayed from kept audio.
  const speaker = createSpeaker({ airport, seed, radio, replayed: () => false });
  return { speaker, pause: () => radio.pause(), resume: () => radio.resume() };
}
