// What the page asks the voice server for at an airport, and a hash of it (review-fixes 2.5).
//
// A hosted server takes only the game's own prompt and hint list for each airport, matched whole
// (RequestLimits, src/server/connection.ts). A page built from other airport data or other prompt
// text would have every transmission refused. So the server's `hello` carries this hash for each
// airport it allows, and the page compares its own before it asks for anything (voice-client.ts).
//
// Both sides build the hash here, in the browser and in Node, so it uses no `crypto`. It tells two
// builds apart; it isn't a secret, and the server still checks every request.

import type { Airport } from '../airport/types.ts';
import { hashOf } from '../sim/hash.ts';
import { terseStaticPrompt } from './prompt.ts';
import { sttHints } from './vocab.ts';

/** The prompt and the hints a hosted page sends at `airport`. A hosted page always reads tersely (no ?interp=). */
export function gameRequests(airport: Airport): { prompt: string; hints: string[] } {
  return { prompt: terseStaticPrompt(airport), hints: sttHints(airport) };
}

/** The same for any runway configuration: the page has the player's, and the server the airport's default. */
export function requestsHash(airport: Airport): string {
  return hashOf(gameRequests(airport));
}
