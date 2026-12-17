// The junction audit (runway-configs 1.1): `npm run audit-routes -- [KJFK] [--config 31s]`.
// Says every drivable turn between named taxiways, and every trip in each runway configuration (or
// only --config's), to the sim's own router, and lists what doesn't work as a player would expect.
// What counts, and why, is in src/sim/test/route-audit.ts.
//
// Prints counts, then the numbered failures as a markdown table, and writes the same numbers on a map
// sheet, dist/maps/<ID>-audit.html. About 15 s at KJFK. Each has Q's verdict (1.2), with its number then;
// "none yet" is a new failure, which route-audit.test.ts fails on.
//
// Exit codes: 0 = it ran and everything has a class (failures are results), 1 = something has none, or
// the airport doesn't load, 2 = usage.

import { indexAirport, withConfiguration } from '../src/airport/graph.ts';
import { KJFK_ROUTE_VERDICTS } from '../src/sim/test/kjfk-route-verdicts.ts';
import { auditTrips, auditTurns, joinedPairs, numberedFailures, TURN_CLASSES, TURN_MAX_DEG, verdictOn, type AuditedTrip, type AuditedTurn, type NumberedFailure, type VerdictGroup } from '../src/sim/test/route-audit.ts';
import { readAirport, writeSheet } from './airport-import/sheet.ts';

const USAGE = 'usage: npm run audit-routes -- [<ID>] [--config <configuration>]   (e.g. KJFK --config 31s)';

const CLASS_TEXT: Record<string, string> = {
  plain: 'works said plainly',
  side: 'needs a side said',
  long: 'long way round',
  asks: 'asks which way, no side settles it',
  refused: 'refused',
  'not-real': `not a real turn (a bend over ${TURN_MAX_DEG}°)`,
  elsewhere: 'ends somewhere else',
  'no-route': 'no route found',
};

/** Q's verdicts, by airport. One with none shows every failure as having none yet. */
const VERDICTS: Record<string, VerdictGroup[]> = { KJFK: KJFK_ROUTE_VERDICTS };

function main(args: string[]): number {
  const at = args.indexOf('--config');
  const only = at < 0 ? null : args[at + 1];
  const rest = at < 0 ? args : [...args.slice(0, at), ...args.slice(at + 2)];
  const id = rest[0] ?? 'KJFK';
  if (only === undefined || rest.length > 1 || !/^[A-Za-z0-9_]+$/.test(id)) {
    console.error(USAGE);
    return 2;
  }
  const source = readAirport(id);
  if (source === null) {
    console.error(`no airport file data/airports/${id}.json`);
    return 2;
  }
  const { airport } = source;
  const configurations = airport.configurations.map((c) => c.id).filter((c) => only === null || c === only);
  if (configurations.length === 0) {
    console.error(`${id} has no configuration${only === null ? 's' : ` "${only}" (it has ${airport.configurations.map((c) => c.id).join(', ')})`}`);
    return 2;
  }

  // A turn's answer doesn't depend on the configuration, except for holds that bind only when a
  // runway lands; so turns are asked in the first one audited.
  const [first = ''] = configurations;
  const index = indexAirport(withConfiguration(airport, first));
  const turns = auditTurns(index);
  const counts = [...TURN_CLASSES, 'not-real' as const].map((c) => [c, turns.filter((t) => t.class === c).length] as const);
  const classified = counts.reduce((sum, [, n]) => sum + n, 0);
  console.log(`${id}: ${turns.length} turns between named taxiways (asked in the ${first})`);
  for (const [c, n] of counts) console.log(`  ${String(n).padStart(5)}  ${CLASS_TEXT[c]}`);
  console.log(`  ${String(turns.length - classified).padStart(5)}  unclassified`);
  const neighbours = turns.filter((t) => t.class === 'plain' && t.asks.some((a) => a.byAnotherTurn)).length;
  console.log(`  (${neighbours} of those that work take another turn of the same junction)`);

  const pairs = joinedPairs(index);
  console.log(`${pairs.length} pairs of taxiways don't meet but are joined by a third; the refusal names it:`);
  console.log(`  ${pairs.map((p) => `${p.from}–${p.to} (${p.by})`).join(', ')}`);

  const trips: AuditedTrip[] = [];
  for (const configuration of configurations) {
    const audited = auditTrips(airport, configuration);
    trips.push(...audited.trips);
    const of = (kind: AuditedTrip['kind']) => {
      const all = audited.trips.filter((t) => t.kind === kind);
      const failing = (['long', 'elsewhere', 'no-route'] as const).map((c) => [c, all.filter((t) => t.class === c).length] as const).filter(([, n]) => n > 0);
      return `${all.length} ${kind}s${failing.length === 0 ? ', all work' : ` (${failing.map(([c, n]) => `${n} ${CLASS_TEXT[c]}`).join(', ')})`}`;
    };
    console.log(`${configuration} trips: ${of('departure')}; ${of('arrival')}`);
    for (const s of audited.skipped) console.log(`  skipped, tower can't: ${s}`);
  }

  const failures = numberedFailures(index, turns, trips);
  const audited = new Map<string, AuditedTurn | AuditedTrip>([...turns, ...trips].map((item) => [item.key, item]));
  const verdict = (f: NumberedFailure) => verdictText(f, audited, VERDICTS[id] ?? []);
  console.log(`\n${failures.length} failures:\n`);
  console.log('| # | What | Verdict | Class | Where | Say | Answer | Expected / got |');
  console.log('|---|---|---|---|---|---|---|---|');
  for (const f of failures) console.log(`| ${[f.number, f.title, verdict(f), CLASS_TEXT[f.class], f.start, `\`${f.command}\``, f.answer, metres(f)].join(' | ')} |`);

  const sheet = writeSheet(
    id,
    `${id}-audit`,
    source,
    failures.map((f) => ({ number: f.number, node: f.node, edges: f.edges, title: f.title, lines: [verdict(f), CLASS_TEXT[f.class] ?? f.class, f.start, `› ${f.command}`, f.answer, metres(f)] })),
  );
  console.log(`\nwrote ${sheet.path}`);
  return classified === turns.length ? 0 : 1;
}

/** "fix in 1.3 (#23)", "accepted (#1)", or "none yet"; several where the turns under one number differ. */
function verdictText(f: NumberedFailure, audited: Map<string, AuditedTurn | AuditedTrip>, groups: VerdictGroup[]): string {
  const texts = f.keys.map((key) => {
    const item = audited.get(key);
    if (!item) throw new Error(`failure ${f.number}: ${key} wasn't audited`);
    const ruled = verdictOn(item, groups);
    if (ruled === null) return 'none yet';
    return `${ruled.group.verdict === 'fix' ? `fix in ${ruled.group.task}` : 'accepted'} (#${ruled.number})`;
  });
  return [...new Set(texts)].join('; ');
}

function metres(f: NumberedFailure): string {
  const m = (n: number | null) => (n === null ? '–' : `${Math.round(n)} m`);
  return `${m(f.intendedM)} / ${m(f.actualM)}${f.sharpestDeg === null ? '' : `, bend ${Math.round(f.sharpestDeg)}°`}`;
}

process.exitCode = main(process.argv.slice(2));
