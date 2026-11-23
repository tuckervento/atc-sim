// Runway occupancy per exit, for the rollout model Q asked for (playtest P.18): "touchdown at high
// speed with braking covering a lot of ground at first while the plane is still at high speed,
// until it comes down to the fastest taxi speed it can, at which point it travels that speed the
// rest of the way".
//
// For each exit of each arriving runway end in an airport's configuration, a lone arrival of each
// type is flown from the threshold to clear (tower.ts rolloutOccupancy, the sim's own rollout step)
// at the default rollout speed (tower.ts ROLLOUT_KT) and at each speed given. No traffic, so these
// are the floors; the sim can only be slower. The old model's numbers (one constant braking to
// the exit) are kept in investigations/rollout-model.md.
//
// npm run rollout-occupancy -- [--airport KJFK] [--speeds 30,40,60] [--types A320,B77W]
// Prints, per runway end, a table: exit, the braking the old constant model would need (the
// default pool's test), whether it's in the
// default pool (1.2–3.5 m/s²), then threshold → clear seconds at each speed.

import kjfkBase from '../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../data/airports/KJFK.overrides.json' with { type: 'json' };
import testAirport from '../data/airports/TEST.json' with { type: 'json' };
import { indexAirport } from '../src/airport/graph.ts';
import { loadAirport } from '../src/airport/load.ts';
import { AIRCRAFT_TYPES, type AircraftTypeCode } from '../src/sim/aircraft-types.ts';
import { createSim } from '../src/sim/sim.ts';
import { ROLLOUT_DECEL_MIN_MPS2, ROLLOUT_KT, rolloutOccupancy } from '../src/sim/tower.ts';

function arg(name: string): string | null {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? null : (process.argv[i + 1] ?? null);
}

const airportId = arg('airport') ?? 'KJFK';
const airports = { KJFK: () => loadAirport(kjfkBase, kjfkOverrides), TEST: () => loadAirport(testAirport) } as const;
if (!(airportId in airports)) throw new Error(`--airport: KJFK or TEST, got ${airportId}`);
const index = indexAirport(airports[airportId as keyof typeof airports]());
const speeds = (arg('speeds') ?? '30,40,60').split(',').map(Number);
if (speeds.some((k) => !(k > 0))) throw new Error(`--speeds: positive knots, comma-separated, got ${arg('speeds')}`);
const types = (arg('types') ?? 'A320,B77W').split(',') as AircraftTypeCode[];
for (const t of types) if (!(t in AIRCRAFT_TYPES)) throw new Error(`--types: unknown aircraft type ${t}`);

const old = createSim(index, { seed: 1 }); // the default rollout speed
const models = [{ label: `default (${ROLLOUT_KT} kt)`, sim: old }, ...speeds.map((k) => ({ label: `${k} kt`, sim: createSim(index, { seed: 1, rolloutKt: k }) }))];
const fmt = (n: number | null) => (n === null ? '—' : n.toFixed(1));

for (const [designator, end] of old.tower.ends) {
  if (!end.arrivals) continue;
  for (const type of types) {
    const lengthM = AIRCRAFT_TYPES[type].lengthM;
    console.log(`\n${airportId} ${old.tower.configuration?.id ?? ''} runway ${designator}, ${type}: seconds from threshold to clear (to the exit node in brackets)`);
    console.log(`| exit | needs m/s² | default pool | ${models.map((m) => m.label).join(' | ')} |`);
    console.log(`|---|---|---|${models.map(() => '---').join('|')}|`);
    for (const x of end.exits) {
      const rows = models.map((m) => rolloutOccupancy(m.sim, designator, x.id, lengthM));
      const first = rows[0] ?? null;
      if (first === null) {
        console.log(`| ${x.id} | — | can't plan | ${models.map(() => '—').join(' | ')} |`);
        continue;
      }
      const pool = first.requiredMps2 >= ROLLOUT_DECEL_MIN_MPS2 ? 'yes' : 'no';
      console.log(`| ${x.id} | ${first.requiredMps2.toFixed(2)} | ${pool} | ${rows.map((r) => (r === null ? '—' : `${fmt(r.toClearS)} (${fmt(r.toExitS)})`)).join(' | ')} |`);
    }
  }
}
