// The last line between a key and the browser: every text frame the server sends is checked for
// every loaded key, and one that carries any is withheld (spikes/voice-loop/live/pipeline.ts
// hasKey/send). Errors are redacted where they're made (env.ts redact); this catches whatever
// slips past that, such as a provider echoing a key inside an answer.

/** Keys shorter than this can't be told from ordinary text; real ones are far longer. */
const MIN_KEY_CHARS = 8;

export function containsKey(text: string, keys: readonly string[]): boolean {
  for (const k of keys) if (k.length >= MIN_KEY_CHARS && text.includes(k)) return true;
  return false;
}

export const WITHHELD_MESSAGE = 'a message was withheld because it contained a secret';
