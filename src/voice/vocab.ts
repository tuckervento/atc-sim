// Speech-to-text vocabulary hints (Phase 2 PLAN, 2.3): words Nova-3 should listen for, one
// `keyterm` each (src/server/deepgram.ts). Phase 0's shape (spikes/voice-loop/stt/vocab.ts, 87
// terms), built from data instead of hand lists (Q, 2026-11-22):
// - the phonetic alphabet: taxiways are said letter by letter, so two-letter names ("Kilo
//   Echo") aren't hinted as pairs; their words already are
// - runway ends as spoken ("three one left")
// - every airline's radio name (data/airlines.json): the words a general model knows least
//   ("Speedbird", "Shamrock")
// - the airport's terminals and holding areas, by display name. Not hangars (Q, 2026-11-22):
//   each is an airline's radio name and "hangar", both already hinted
// - generic ground-control phrases
// No flight numbers or whole callsigns, as in Phase 0.
//
// A term that appears twice ("Delta", a letter and an airline) is kept once. The list fails
// loudly rather than being trimmed: over 100 terms (the size Phase 0 measured with, under
// Deepgram's 500-token keyterm limit), or a character a provider rejects.

import type { Airport } from '../airport/types.ts';
import { AIRLINES } from './callsigns.ts';
import { letterSpoken, runwaySpoken, wordsInName } from './spoken.ts';

export const MAX_HINTS = 100;

const PHRASES = [
  'Ground', 'niner', 'heavy', 'hold short', 'hold position', 'taxi via', 'cross runway', 'monitor tower',
  'contact ramp', 'monitor ramp', 'penalty box', 'holding pad', 'hardstand', 'hangar', 'ground stop',
  'release time', 'hold for release', 'say again', 'altimeter', 'information',
] as const;

/** The hints for `airport`, deduplicated case-insensitively, the first spelling kept. */
export function sttHints(airport: Airport): string[] {
  const terms = [
    ...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(letterSpoken),
    ...airport.runways.flatMap((r) => r.ends.map((e) => runwaySpoken(e.designator))),
    ...Object.values(AIRLINES).map((a) => a.radio),
    ...airport.terminals.map((t) => wordsInName(t.name)),
    ...airport.holdingAreas.map((a) => wordsInName(a.name)),
    ...PHRASES,
  ];
  const seen = new Set<string>();
  const hints = terms.filter((t) => {
    const key = t.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const problems = hints.flatMap((t) => (/[<>\r\n,;\d]/.test(t) || t.length > 50 ? [`"${t}"`] : []));
  if (problems.length > 0) throw new Error(`speech-to-text hints at ${airport.id} a provider would reject: ${problems.join(', ')}`);
  if (hints.length > MAX_HINTS) throw new Error(`${hints.length} speech-to-text hints at ${airport.id}, over ${MAX_HINTS}`);
  return hints;
}
