// The cloud implementations of the three services, built from the keys, and the warm-up the
// server runs before it listens. Shared by main.ts (the server) and smoke.ts.

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOICES } from '../voice/voices.ts';
import type { Budget } from './budget.ts';
import { cartesiaVoice } from './cartesia.ts';
import { deepgramStt } from './deepgram.ts';
import { elevenlabsVoice } from './elevenlabs.ts';
import { KEY_VARS, readEnvFile, requireKey } from './env.ts';
import { trackConnections } from './net.ts';
import { openaiInterpreter } from './openai.ts';
import type { Services } from './services.ts';

/** The repo root's .env.local (gitignored by `.env.*`). */
export const ENV_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '.env.local');

export interface Cloud {
  services: Services;
  /** Every key, for redaction and the guard. */
  keys: string[];
  close(): void;
}

/** The four providers, from .env.local. */
export function cloudServices(envPath = ENV_PATH): Cloud {
  return cloudServicesFrom(readEnvFile(envPath));
}

/** The four providers, with the keys in `env`: .env.local's, or in public mode the process's. Throws naming any missing key. */
export function cloudServicesFrom(env: Readonly<Record<string, string | undefined>>): Cloud {
  const [deepgram, openai, cartesia, elevenlabs] = KEY_VARS.map((name) => requireKey(env, name)) as [string, string, string, string];
  trackConnections();
  const cartesiaVoices = cartesiaVoice({ key: cartesia });
  return {
    services: {
      stt: deepgramStt({ key: deepgram }),
      interpreter: openaiInterpreter({ key: openai }),
      voices: { cartesia: cartesiaVoices, elevenlabs: elevenlabsVoice({ key: elevenlabs }) },
    },
    keys: [deepgram, openai, cartesia, elevenlabs],
    close: () => cartesiaVoices.close(),
  };
}

/**
 * Opens every connection before the first transmission needs it: one trivial interpreter call,
 * and "Roger." in each voice. The first API use of an ElevenLabs library voice took about 5 s in
 * Phase 0, so no transmission should pay that. About $0.003. Throws on the first failure.
 */
export async function warmUp(services: Services, budget: Budget, log: (line: string) => void): Promise<void> {
  const t0 = performance.now();
  const interp = await services.interpreter.interpret({ prompt: 'Reply with the single word: ready.', context: 'Warm-up.', transcript: 'warm-up', schema: null });
  budget.add(interp.usd);
  log(`  interpreter warm: ${Math.round(interp.ms)} ms`);
  for (const voice of VOICES) {
    const r = await services.voices[voice.provider].speak({ voice, text: 'Roger.' }, () => undefined);
    budget.add(r.usd);
    log(`  ${voice.name} (${voice.provider}) warm: first byte ${Math.round(r.firstByteMs)} ms`);
  }
  log(`  warm-up done in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
