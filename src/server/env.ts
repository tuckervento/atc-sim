// API keys for the voice server, and keeping them out of everything it prints or sends. Ported
// from spikes/voice-loop/stt/env.ts, with the keys passed in rather than held module-wide:
// - keys come from the repo root's .env.local (gitignored by `.env.*`), or in public mode from the
//   environment (Fly's secrets), never from the browser
// - an empty value counts as missing; a value with whitespace is refused before use
// - redact() removes each key, and any word carrying its first 6 or last 4 characters (OpenAI
//   echoes a masked key in its errors)

import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** Says what this is and nothing about who runs it. */
export const USER_AGENT = 'atc-sim/0.1';

/** The four keys the voice server needs (Phase 0's picks). */
export const KEY_VARS = ['DEEPGRAM_API_KEY', 'OPENAI_API_KEY', 'CARTESIA_API_KEY', 'ELEVENLABS_API_KEY'] as const;
export type KeyVar = (typeof KEY_VARS)[number];

const MAX_MESSAGE_CHARS = 300;
/** Shorter keys get no fragment matching: 6 or 4 characters of them would match ordinary words. */
const MIN_KEY_FOR_FRAGMENTS = 12;

/** The name=value pairs in an env file. Throws, saying where it looked, if there's no file. */
export function readEnvFile(path: string): Record<string, string> {
  if (!existsSync(path)) throw new Error(`no ${path}: put the API keys there (see docs/plans/phase2/PLAN.md, Context, "Keys")`);
  const parsed = parseEnv(readFileSync(path, 'utf8'));
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(parsed)) if (value !== undefined) out[name] = value;
  return out;
}

/** The key in `env[name]`, or an error naming the variable (never the value). */
export function requireKey(env: Readonly<Record<string, string | undefined>>, name: string): string {
  const key = env[name];
  if (key === undefined || key.trim() === '') throw new Error(`${name} is missing or empty in .env.local or the environment`);
  if (/\s/.test(key)) throw new Error(`${name} contains whitespace; re-paste it`);
  return key;
}

/** `text` with every key, and every word carrying a masked piece of one, replaced; then shortened. */
export function redact(text: string, keys: readonly string[], maxChars = MAX_MESSAGE_CHARS): string {
  let out = text;
  for (const key of keys) if (key !== '') out = out.split(key).join('[redacted]');
  const words = out
    .split(/\s+/)
    .filter((word) => word !== '')
    .map((word) => {
      for (const key of keys) {
        if (key.length >= MIN_KEY_FOR_FRAGMENTS && (word.includes(key.slice(0, 6)) || word.includes(key.slice(-4)))) return '[redacted]';
      }
      return word;
    });
  const flat = words.join(' ');
  return flat.length > maxChars ? `${flat.slice(0, maxChars - 3)}...` : flat;
}

/** An error's message (and its cause's), redacted. */
export function describeError(err: unknown, keys: readonly string[]): string {
  if (err instanceof Error) {
    const cause = err.cause instanceof Error ? ` (${err.cause.message})` : '';
    return redact(`${err.message}${cause}`, keys);
  }
  return redact(String(err), keys);
}
