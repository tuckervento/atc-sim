// The interpreter's one paid check (Phase 2 PLAN, 2.3 Acceptance):
//
//   npm run interp-check -- [--max-spend 0.25] [--dry-run] [--variant json|terse] [--transcripts <file>]
//
// --dry-run builds each line's sim and context and prints them, with no provider call.
// --variant: the interpreter's variant (tools/voice-regression/variant.ts): its prompt, schema
//   and reader. Default json, the game's first; terse is what the game runs now (2.10).
// --transcripts: a text file, one transcript per line (blank lines and lines starting with # are
//   skipped), sent instead of Phase 0's five, with the variant's prompt and the live context of
//   the same KJFK sim. Each answer is printed with the reader's verdict, with no expected
//   command: for checking what the model does with transcripts that have a property, such as no
//   callsign (P.10, tools/interp-check/no-callsign.txt). With --dry-run, the transcripts and the
//   context are printed and nothing is sent.
//
// Five of Phase 0's Nova-3 transcripts go through gpt-6-luna with the game's own prompt
// (src/voice/prompt.ts), live context (src/voice/context.ts, from a KJFK sim set up to match
// each line) and schema, then through readAnswer. Each is compared with the line's expected
// command from spikes/voice-loop/test-set/script.md, and applied to the sim to report its answer.
// About $0.01-0.03. Here, not in src/server/, because it names an airport (KJFK), and the radio's
// and the server's code may not.
//
// The setup follows each line's context in script.md as far as KJFK's data allows. Lines 08 and
// 09 have their arrivals "clear of three one right at Kilo Echo / Kilo Foxtrot", but KJFK has no
// runway exit on a K taxiway, so they're placed stopped on KE and KF (Q, 2026-11-22). Their
// routes aren't expected to work in the sim: the check is the interpreter's exact match, and the
// sim's answer is reported beside it.

import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { edgeLength, indexAirport, type AirportIndex } from '../src/airport/graph.ts';
import { loadAirport } from '../src/airport/load.ts';
import type { Airport } from '../src/airport/types.ts';
import { readEnvFile, requireKey } from '../src/server/env.ts';
import { CEILING_USD, SpendMeter } from '../src/server/spend.ts';
import { addAircraft, applyCommand, createSim, drainEvents, listAircraft, type AircraftSpec, type SpawnPosition } from '../src/sim/sim.ts';
import { parseTerse } from '../src/sim/terse.ts';
import { liveContext, onFrequency } from '../src/voice/context.ts';
import { DEFAULT_VARIANT, VARIANTS } from './voice-regression/variant.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Phase 0's Nova-3 transcripts (spikes/voice-loop/results/stt/deepgram-nova-3.json, `transcript`)
 * and the expected commands (spikes/voice-loop/test-set/script.md), copied for lines 01, 02, 08,
 * 09 and 13.
 */
const LINES = [
  { num: '01', transcript: 'delta four runway three one left taxi via alpha right on kilo echo hold short of bravo', expected: 'DAL4 taxi 31L via A R:KE hs B' },
  { num: '02', transcript: 'jetblue eleven twenty three three one left taxi via alpha kilo delta hold short of bravo and hold short of runway three one right', expected: 'JBU1123 taxi 31L via A KD hs B 31R' },
  { num: '08', transcript: 'emirates two zero two heavy taxi to the terminal four ramp via kilo echo left on alpha', expected: 'UAE202 taxi ramp T4 via KE L:A' },
  { num: '09', transcript: 'jetblue three eighty seven alright kilo foxtrot right on alpha into the ramp and monitor ramp when you get there', expected: 'JBU387 taxi ramp via KF R:A, monitor ramp' },
  { num: '13', transcript: "iberia six two six heavy hold short of bravo you'll have a delta seven six seven passing left to right", expected: 'IBE626 hs B' },
] as const;

type Place = { entrance: string } | { taxiway: string };

/**
 * The flights on frequency on every line: the five addressees as script.md describes them, DAL40
 * (line 13's Delta 767, and a near-twin of "Delta four") and DAL1204.
 */
const FLIGHTS: Array<{ callsign: string; type: string; role: 'departure' | 'arrival'; terminal: string; place: Place }> = [
  { callsign: 'DAL4', type: 'A321', role: 'departure', terminal: 'T4', place: { entrance: 'rhHB' } },
  { callsign: 'DAL1204', type: 'A321', role: 'departure', terminal: 'T4', place: { entrance: 'rhG' } },
  { callsign: 'JBU1123', type: 'A320', role: 'departure', terminal: 'T5', place: { entrance: 'rhDA' } },
  { callsign: 'UAE202', type: 'A388', role: 'arrival', terminal: 'T4', place: { taxiway: 'KE' } },
  { callsign: 'JBU387', type: 'E175', role: 'arrival', terminal: 'T5', place: { taxiway: 'KF' } },
  { callsign: 'IBE626', type: 'A359', role: 'departure', terminal: 'T8', place: { taxiway: 'A' } },
  { callsign: 'DAL40', type: 'B763', role: 'arrival', terminal: 'T4', place: { taxiway: 'B' } },
];

function spawnAt(index: AirportIndex, place: Place): SpawnPosition {
  const airport = index.airport;
  if ('entrance' in place) {
    const h = airport.rampHandoffs.find((r) => r.id === place.entrance);
    if (!h) throw new Error(`no ramp entrance ${place.entrance}`);
    // Out of the ramp: arrived along a ramp lane at the entrance, if there is one.
    const lane = (index.edgesAtNode.get(h.node) ?? []).find((e) => e.kind === 'rampLane');
    return { kind: 'node', node: h.node, arrivedVia: lane?.id ?? null };
  }
  const edge = airport.edges.find((e) => e.kind === 'taxiway' && e.name === place.taxiway);
  if (!edge) throw new Error(`no taxiway ${place.taxiway}`);
  return { kind: 'edge', edge: edge.id, from: edge.from, distanceM: edgeLength(index, edge) / 2 };
}

function freshSim(index: AirportIndex) {
  const sim = createSim(index, { seed: 1 });
  for (const f of FLIGHTS) {
    const spec: AircraftSpec = { callsign: f.callsign, type: f.type, role: f.role, terminal: f.terminal, airline: f.callsign.slice(0, 3), at: spawnAt(index, f.place) };
    addAircraft(sim, spec);
  }
  return sim;
}

const { values } = parseArgs({
  options: {
    'max-spend': { type: 'string', default: '0.25' },
    'dry-run': { type: 'boolean', default: false },
    variant: { type: 'string', default: DEFAULT_VARIANT },
    transcripts: { type: 'string' },
  },
});
const dryRun = values['dry-run'];
const variant = VARIANTS[values.variant];
if (variant === undefined) throw new Error(`unknown --variant '${values.variant}': expected one of ${Object.keys(VARIANTS).join(', ')}`);
const meter = new SpendMeter(Number(values['max-spend']));

const read = (name: string): unknown => JSON.parse(readFileSync(join(ROOT, 'data', 'airports', name), 'utf8'));
const airport: Airport = loadAirport(read('KJFK.json'), read('KJFK.overrides.json'));
const index = indexAirport(airport);
const prompt = variant.prompt(airport);
const interpreter = dryRun ? null : variant.interpreter(requireKey(readEnvFile(join(ROOT, '.env.local')), variant.keyVar));
console.log(`variant ${values.variant}: ${variant.description}\nstatic prompt: ${prompt.length} chars; ${FLIGHTS.length} flights on frequency\n`);

if (values.transcripts !== undefined) {
  const transcripts = readFileSync(values.transcripts, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#'));
  if (transcripts.length === 0) throw new Error(`${values.transcripts} has no transcripts: expected one per line`);
  const views = listAircraft(freshSim(index));
  const context = liveContext(views, airport);
  if (dryRun) {
    console.log(`context for every transcript:\n${context}\n`);
    transcripts.forEach((t, i) => console.log(`transcript ${i + 1} (not sent): ${t}`));
    process.exit(0);
  }
  if (interpreter === null) throw new Error('unreachable: no interpreter outside --dry-run');
  console.log('| # | transcript | answer | reader |');
  console.log('|---|---|---|---|');
  for (const [i, transcript] of transcripts.entries()) {
    const held = meter.reserve(CEILING_USD.interpret, 'interpreter call');
    const result = await interpreter.interpret({ prompt, context, transcript, schema: variant.schema });
    meter.settle(held, result.usd);
    const answer = variant.read(result.text, onFrequency(views), airport);
    const verdict = answer.ok ? `understood: ${answer.terse}` : `not understood${answer.callsign === null ? ', no pilot named' : `, pilot ${answer.callsign}`} (${answer.reason})`;
    console.log(`| ${i + 1} | ${transcript} | ${result.text.trim().replaceAll('\n', ' / ')} | ${verdict} |`);
  }
  console.log(`\n${transcripts.length} transcripts. This run spent $${meter.spent.toFixed(4)} (cap $${meter.capUsd}).`);
  process.exit(0);
}

let exact = 0;
const rows: string[] = [];
for (const line of LINES) {
  const want = parseTerse(line.expected);
  if (!want.ok) throw new Error(`line ${line.num}: expected '${line.expected}' doesn't parse`);
  const sim = freshSim(index);
  const views = listAircraft(sim);
  if (dryRun) {
    console.log(`line ${line.num}:\n${liveContext(views, airport)}\n`);
    continue;
  }
  const held = meter.reserve(CEILING_USD.interpret, 'interpreter call');
  if (interpreter === null) throw new Error('unreachable: no interpreter outside --dry-run');
  const result = await interpreter.interpret({ prompt, context: liveContext(views, airport), transcript: line.transcript, schema: variant.schema });
  meter.settle(held, result.usd);
  const answer = variant.read(result.text, onFrequency(views), airport);
  const match = answer.ok && isDeepStrictEqual(answer.command, want.command);
  if (match) exact++;
  let simSaid = '-';
  if (answer.ok) {
    drainEvents(sim);
    applyCommand(sim, answer.command);
    simSaid = drainEvents(sim).map((e) => ('reason' in e && typeof e.reason === 'string' ? `${e.type} (${e.reason})` : e.type)).join(', ');
  }
  const got = answer.ok ? answer.terse : `not understood (${answer.reason})`;
  rows.push(`| ${line.num} | ${match ? 'yes' : 'NO'} | ${got} | ${line.expected} | ${simSaid} | ${Math.round(result.ms)} | ${result.newConnection ? 'yes' : 'no'} | $${result.usd.toFixed(5)} |`);
}

console.log('| line | exact | answer | expected | sim | ms | new conn | $ |');
console.log('|---|---|---|---|---|---|---|---|');
for (const r of rows) console.log(r);
if (dryRun) process.exit(0);
console.log(`\nexact: ${exact} of ${LINES.length}. This run spent $${meter.spent.toFixed(4)} (cap $${meter.capUsd}).`);
