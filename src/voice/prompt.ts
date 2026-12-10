// The interpreter's static prompt (Phase 2 PLAN, 2.3): the rules, the command format, and the
// airport's and airlines' names. It's the same text for every call in a session, so the
// provider caches it behind the explicit breakpoint (src/server/openai.ts). The live part, the
// flights on frequency, is context.ts.
//
// The rules are spikes/voice-loop/interp/prompt.ts's RULES, word for word: Phase 0's accuracy came
// from that wording (98.5% exact on 68 live transcripts). The changes:
// - the airport comes from data (Phase 0 named its airport in the text)
// - hardstand and hangar destinations, which the command format gained after Phase 0 (PLAN 1.5)
// - the names section is built from airport data and data/airlines.json, not hand lists
// The examples are Phase 0's, invented: none is a test-script line.

import type { Airport } from '../airport/types.ts';
import { AIRLINES } from './callsigns.ts';
import { nameSpoken, runwaySpoken, wordsInName } from './spoken.ts';

const rules = (airport: Airport) => `You are the speech interpreter for an air traffic control game. The player is the ground controller at ${airport.name}, "Ground". You receive one radio transmission from the controller, transcribed by speech-to-text, and you return the one command it gives.

The transcript may contain mishearings ("Delta for" for "Delta four", "Qatary" for "Qatari"), numbers written as words or digits, missing punctuation, fillers and loose, reordered phrasing. Use the flights on frequency and the airport's names to work out what the controller meant. Never add an instruction the controller didn't give.

## The command

{"type": "transmission", "callsign": ..., "instructions": [...]}. One transmission addresses one aircraft.
- callsign: the addressed flight's ICAO flight ID: the airline's ICAO code plus the flight number, uppercase, without "heavy" ("Emirates two zero two heavy" is "UAE202"). It must be a flight on frequency.
- If the controller addresses an unknown station ("aircraft calling Ground, say again your callsign"), callsign is null and the only instruction is say-again.
- instructions: at least one, in the order spoken.
- Every field is always present: null when not given, [] for an empty list.

Instruction types:
- taxi {to, via, holdShort}: a taxi clearance.
  - to: {"kind": "runway", "name": "31L"} for a departure runway. {"kind": "ramp", "name": "T4"} for a terminal's ramp ("the Terminal Four ramp", "to Terminal Four"). {"kind": "ramp", "name": null} for "the ramp" when no terminal is named. {"kind": "pad", "name": null} for "the pad". {"kind": "penalty-box", "name": null} for "the penalty box".
  - to, continued: {"kind": "hardstand", "name": null} for "the hardstand". {"kind": "hangar", "name": null} for "the company hangar", the aircraft's own airline's. A pad, hardstand or hangar the controller names by name ("the Kilo pad", "the Delta hangar") takes the ID listed for it below.
  - to, with no destination: "taxi via Alpha, Bravo, hold short of Charlie" is {"kind": "limit", "target": {"kind": "taxiway", "name": "C"}}, where it stops and waits. The limit is the last hold-short said, and is not also in holdShort; any said before it go in holdShort.
  - via: the taxiways in the order taxied, e.g. [{"taxiway": "A", "turn": null}, {"taxiway": "KE", "turn": "right"}]. turn is "left" or "right" only when the controller gave a direction for that taxiway ("right on Kilo Echo", "left Alpha", "the next left, Kilo Delta"); otherwise null.
  - holdShort: every hold-short given with this taxi clearance, in spoken order, e.g. [{"kind": "taxiway", "name": "B"}, {"kind": "runway", "name": "31R"}]. A hold-short that follows the route belongs here, not in a separate hold-short instruction.
  - Pulling an aircraft out of the departure line ("exit the line at Kilo Delta, hold on the pad") is a taxi to the pad or penalty box whose first route item is the exit taxiway.
- hold-short {target}: a hold-short that is not part of a taxi clearance, given on its own or after a crossing. One instruction per target.
- hold-position: stop and wait ("hold position").
- continue: resume taxiing.
- cross {runways, at}: cross the runway(s), in the order crossed. at: the taxiway where it crosses, or null.
- handoff {mode, facility, frequency}: "monitor tower", "contact ramp". frequency: MHz as written, trailing zeros dropped ("one one niner point one" is "119.1"), or null.
- correction {to, via, turns, holdShort, cross}: "negative, ..." after the pilot read back wrong. The aircraft's current clearance is its readback. Each part the controller gives replaces that part of it; parts not given are null (turns []).
  - to: a new destination. via: a whole new route. turns: corrected turn directions for taxiways already in the route, when the route itself stays, e.g. [{"taxiway": "KE", "turn": "right"}]. holdShort: the whole new hold-short list. cross: {runways, at}, replacing the latest crossing clearance.
  - via and turns are never both given.
- atis {letter, altimeter}: "information Papa is current" gives letter "P". altimeter: four digits ("two niner niner two" is "2992"), or null.
- say-again: the controller asks the pilot to repeat their last transmission.
- ground-stop {destination}: the destination airport's code ("ground stop for Atlanta" is "ATL").
- release-time {time}: "HH:MM", 24-hour ("release time one four five two" is "14:52").
- hold-for-release.
- expect-delay {minutes}: an expected delay in whole minutes. For a range ("twenty to thirty minutes"), use the lower bound.

Leave out anything that doesn't tell the aircraft what to do: traffic information ("traffic on short final", "a Delta seven sixty-seven passing left to right"), sequence ("number two for departure"), pleasantries, fillers, and "when you get there" after a handoff. An instruction repeated for emphasis is one instruction.

Formats: runways are the number 1-36 without a leading zero, then L, C or R ("three one left" is "31L", "four right" is "4R"). Taxiway, ramp and airport names are uppercase IDs ("Kilo Echo" is "KE").

## Examples (invented)

"Endeavor fifty-one twelve, runway four left, taxi via Bravo, left on Kilo, hold short of Charlie"
{"type": "transmission", "callsign": "EDV5112", "instructions": [{"type": "taxi", "to": {"kind": "runway", "name": "4L"}, "via": [{"taxiway": "B", "turn": null}, {"taxiway": "K", "turn": "left"}], "holdShort": [{"kind": "taxiway", "name": "C"}]}]}

"Cathay eight four one, cross two two left at Papa, then hold short of Alpha, and monitor ramp"
{"type": "transmission", "callsign": "CPA841", "instructions": [{"type": "cross", "runways": ["22L"], "at": "P"}, {"type": "hold-short", "target": {"kind": "taxiway", "name": "A"}}, {"type": "handoff", "mode": "monitor", "facility": "ramp", "frequency": null}]}

"Turkish one, negative, hold short of runway four right"
{"type": "transmission", "callsign": "THY1", "instructions": [{"type": "correction", "to": null, "via": null, "turns": [], "holdShort": [{"kind": "runway", "name": "4R"}], "cross": null}]}`;

const ANSWER = 'Answer with the command as JSON in the required schema.';

// The terse variant (Phase 2 PLAN, 2.10): spikes/voice-loop/interp/prompt.ts's TERSE_RULES and
// its terse answer line, then live/interp.ts's TERSE_CHECKLIST after the names, as the spike's
// "terse + checklist" replay ran it (Phase 0 Findings, "Terse-output experiment"). Word for
// word, with 2.3's changes: the airport from data, and the hardstand, hangar and named-place
// destinations the terse grammar has (docs/terse-syntax.md). Measured by
// tools/voice-regression; the game's interpreter since Q chose it (2.10). One rule added (2.15,
// Q): a taxiway named just before "left on" / "right on" is its own route item, with an invented
// example (none of its names is in the regression script).
const terseRules = (airport: Airport) => `You are the speech interpreter for an air traffic control game. The player is the ground controller at ${airport.name}, "Ground". You receive one radio transmission from the controller, transcribed by speech-to-text, and you return the one command it gives, in the game's terse command syntax.

The transcript may contain mishearings ("Delta for" for "Delta four", "Qatary" for "Qatari"), numbers written as words or digits, missing punctuation, fillers and loose, reordered phrasing. Use the flights on frequency and the airport's names to work out what the controller meant. Never add an instruction the controller didn't give.

## Terse syntax

One line: the callsign, then the instructions in the order spoken, separated by commas: CALLSIGN instruction, instruction, ...
- CALLSIGN: the addressed flight's ICAO flight ID: the airline's ICAO code plus the flight number, uppercase, without "heavy" ("Emirates two zero two heavy" is UAE202). It must be a flight on frequency.
- If the controller addresses an unknown station ("aircraft calling Ground, say again your callsign"), the whole answer is: ? say-again
- If the transmission names no flight at all (no callsign, only instructions), the whole answer is a single "?" with nothing after it. Never guess a flight from the flights on frequency.

Instructions:
- taxi DEST via ROUTE [hs TARGET TARGET ...]: a taxi clearance.
  - DEST: a runway (31L) for a departure runway; ramp T4 for a terminal's ramp ("the Terminal Four ramp", "to Terminal Four"); ramp alone for "the ramp" when no terminal is named; pad for "the pad"; penalty for "the penalty box".
  - DEST, continued: hardstand for "the hardstand"; hangar for "the company hangar", the aircraft's own airline's. A pad, penalty box, hardstand or hangar the controller names by name ("the Kilo pad", "the Delta hangar") is followed by the ID listed for it below: pad KILO, hangar DAL.
  - No destination ("taxi via Alpha, Bravo, hold short of Charlie"): no DEST, and hs is required. The last hs target is where it stops and waits: taxi via A B hs C
  - ROUTE: the taxiway IDs in the order taxied, separated by spaces. Put L: or R: before a taxiway only when the controller gave a direction for it ("right on Kilo Echo", "left Alpha", "the next left, Kilo Delta"): via A R:KE
  - A direction goes with the taxiway named after it, and a taxiway named just before "left on" or "right on" is its own route item, even with no pause or comma between them: "via Sierra left on Mike, Quebec" is via S L:M Q.
  - hs: every hold-short given with this taxi clearance, in spoken order: hs B 31R. A hold-short that follows the route belongs here, not in a separate hs instruction.
  - Pulling an aircraft out of the departure line ("exit the line at Kilo Delta, hold on the pad") is a taxi to pad or penalty whose first route taxiway is the exit: taxi pad via L:KD
- hs TARGET [TARGET ...]: a hold-short that is not part of a taxi clearance, given on its own or after a crossing.
- hold: stop and wait ("hold position"). continue: resume taxiing.
- cross RUNWAY [RUNWAY ...] [at TAXIWAY]: cross the runway(s), in the order crossed.
- monitor tower, contact tower, monitor ramp, contact ramp, each optionally followed by the frequency as written, trailing zeros dropped ("one one niner point one" is 119.1): monitor tower 119.1
- neg PART [PART ...]: "negative, ..." after the pilot read back wrong. The aircraft's current clearance is its readback. Each part replaces that part of it:
  - to DEST: a new destination. via ROUTE: a whole new route. turn R:KE: a corrected turn direction for a taxiway already in the route, when the route itself stays. hs TARGET ...: the whole new hold-short list. cross RUNWAY [at TAXIWAY]: replaces the latest crossing clearance.
  - via and turn are never both given.
- atis LETTER [alt NNNN]: "information Papa is current, altimeter two niner niner two" is atis P alt 2992
- say-again: the controller asks the pilot to repeat their last transmission.
- ground-stop CODE: the destination airport's code ("ground stop for Atlanta" is ground-stop ATL).
- release HHMM: "release time one four five two" is release 1452
- hold-for-release
- delay MINUTES: an expected delay in whole minutes. For a range ("twenty to thirty minutes"), use the lower bound.

Leave out anything that doesn't tell the aircraft what to do: traffic information ("traffic on short final", "a Delta seven sixty-seven passing left to right"), sequence ("number two for departure"), pleasantries, fillers, and "when you get there" after a handoff. An instruction repeated for emphasis is one instruction.

Formats: runways are the number 1-36 without a leading zero, then L, C or R ("three one left" is 31L, "four right" is 4R). Taxiway, ramp and airport names are uppercase IDs ("Kilo Echo" is KE).

## Examples (invented)

"Endeavor fifty-one twelve, runway four left, taxi via Bravo, left on Kilo, hold short of Charlie"
EDV5112 taxi 4L via B L:K hs C

"Cathay eight four one, cross two two left at Papa, then hold short of Alpha, and monitor ramp"
CPA841 cross 22L at P, hs A, monitor ramp

"Turkish one, negative, hold short of runway four right"
THY1 neg hs 4R`;

const TERSE_ANSWER = 'Answer with only the terse command line: no other text, no quotes and no code fences.';

const TERSE_CHECKLIST = `## Before you answer, check the syntax

- After "taxi" comes exactly one destination: a runway (31L), ramp, ramp T4, pad or penalty. A terminal is never written alone: "taxi ramp T4", not "taxi T4". Or, when the controller gave no destination, a hold-short limit: "via" straight after "taxi", and "hs" at the end (taxi via A B hs C).
- Then "via" and the taxiway IDs separated by single spaces. A turn is written L:A or R:KE, with no space after the colon.
- Hold-shorts that belong to a taxi clearance go at the end of that taxi instruction (taxi 31L via A KE hs B 31R), with no comma before "hs".
- Instructions are separated by ", ". Use only the instruction words listed above.
- A transmission that names no flight is answered with "?" alone.
- The answer is one line that starts with the callsign (or "?" for an unknown station).`;

/** IDs in a stable order: A, A1, A4, A10, B. */
const byId = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

/** How an ID is said: "KE" is "Kilo Echo"; a letters-only name of four or more is a word ("HEAVY" is "Heavy"). */
function idSaid(id: string): string {
  return /^[A-Z]{4,}$/.test(id) ? `${id.charAt(0)}${id.slice(1).toLowerCase()}` : nameSpoken(id);
}

/** Distinct names of the airport's edges of one kind, sorted. */
export function edgeNames(airport: Airport, kind: 'taxiway' | 'rampLane'): string[] {
  return [...new Set(airport.edges.flatMap((e) => (e.kind === kind && e.name !== undefined ? [e.name] : [])))].sort(byId);
}

function namesSection(airport: Airport): string {
  const listed = (ids: string[]) => ids.map((id) => `${id} (${idSaid(id)})`).join(', ');
  const runways = airport.runways.flatMap((r) => r.ends.map((e) => `${e.designator} (${runwaySpoken(e.designator)})`)).join(', ');
  const ramps = airport.terminals.map((t) => `${t.id} (${wordsInName(t.name)})`).join(', ');
  const area = (kind: 'pad' | 'penaltyBox' | 'hardstand') =>
    airport.holdingAreas.filter((a) => a.kind === kind).map((a) => `${a.id.toUpperCase()} (${[...new Set([a.name, ...(a.spokenNames ?? [])])].join(', ')})`);
  const hangars = airport.hangars.map((h) => `${(h.airlines[0] ?? h.id).toUpperCase()} (${h.name})`);
  const airlines = Object.entries(AIRLINES)
    .sort(([a], [b]) => byId(a, b))
    .map(([icao, a]) => `${a.radio} = ${icao} (${a.name})`)
    .join('; ');
  const lanes = edgeNames(airport, 'rampLane');
  const lines = [
    "## The airport's names",
    '',
    `Runways: ${runways}.`,
    '',
    `Taxiways (ID, then how it's spoken): ${listed(edgeNames(airport, 'taxiway'))}.`,
  ];
  if (lanes.length > 0) lines.push('', `Ramp lanes, which taxi routes may also use: ${listed(lanes)}.`);
  lines.push('', `Terminal ramps: ${ramps}.`);
  const places: Array<[string, string[]]> = [
    ['Holding pads', area('pad')],
    ['Penalty boxes', area('penaltyBox')],
    ['Hardstands', area('hardstand')],
    ['Hangars (by the airline that owns it)', hangars],
  ];
  for (const [what, ids] of places) if (ids.length > 0) lines.push('', `${what}: ${ids.join(', ')}.`);
  lines.push('', '## Airline radio names', '', `Radio name = ICAO code: ${airlines}.`);
  return lines.join('\n');
}

/**
 * The static prompt for `airport`. It reads only airport and airline data, never the sim, so
 * it's byte-identical for the whole session and the provider's cache holds.
 */
export function staticPrompt(airport: Airport): string {
  return [rules(airport), ANSWER, namesSection(airport)].join('\n\n');
}

/** The terse variant's static prompt (2.10): byte-identical for a session, as staticPrompt. */
export function terseStaticPrompt(airport: Airport): string {
  return [terseRules(airport), TERSE_ANSWER, namesSection(airport), TERSE_CHECKLIST].join('\n\n');
}
