// The airports a hosted page can play, loaded from disk (the browser loads them through Vite,
// src/web/map/airports.ts), and from them the only requests a hosted client may make
// (hosted-voice PLAN, Task 6): the server builds the same prompts and hint lists the page does.

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadAirport } from '../airport/load.ts';
import type { Airport } from '../airport/types.ts';
import { terseStaticPrompt } from '../voice/prompt.ts';
import { sttHints } from '../voice/vocab.ts';
import type { RequestLimits } from './connection.ts';

/** The tests' fixture, which the page lists too but no friend plays. */
const FIXTURE = 'TEST';

/** Every `<id>.json` in `dir` with its `<id>.overrides.json`, if it has one, sorted by id. */
export function loadAirportsFrom(dir: string): Airport[] {
  const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
  const ids = readdirSync(dir)
    .filter((name) => name.endsWith('.json') && !name.endsWith('.overrides.json'))
    .map((name) => name.slice(0, -'.json'.length))
    .filter((id) => id !== FIXTURE)
    .sort();
  if (ids.length === 0) throw new Error(`no airports in ${dir}`);
  return ids.map((id) => {
    const overrides = join(dir, `${id}.overrides.json`);
    return loadAirport(read(join(dir, `${id}.json`)), existsSync(overrides) ? read(overrides) : undefined);
  });
}

/** Prompt and context together, about 6k tokens of the game's text. */
const MAX_INPUT_CHARS = 24_000;

/** What a hosted client may ask for. The page always reads tersely (no ?interp=), so only terse prompts. */
export function requestLimitsFor(airports: readonly Airport[]): RequestLimits {
  const prompts = airports.map(terseStaticPrompt);
  return {
    prompts: new Set(prompts),
    hintLists: new Set(airports.map((a) => JSON.stringify(sttHints(a)))),
    maxContextChars: MAX_INPUT_CHARS - Math.max(...prompts.map((p) => p.length)),
    maxTranscriptChars: 1000,
    maxSpeakChars: 300,
  };
}
