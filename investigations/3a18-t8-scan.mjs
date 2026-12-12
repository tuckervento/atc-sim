// Seed 12345 at busy, the soak's bot, 120 min: arrival minutes waiting for a gate, by terminal. Usage: node t8-scan.mjs <repo root>
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const root = process.argv[2];
const imp = (p) => import(`${root}/${p}`);
const json = (p) => JSON.parse(readFileSync(`${root}/${p}`, 'utf8'));
const { loadAirport } = await imp('src/airport/load.ts');
const { indexAirport } = await imp('src/airport/graph.ts');
const { createSim, getDelays, TICK_HZ } = await imp('src/sim/sim.ts');
const { KJFK_FLOWS } = await imp('src/sim/test/kjfk-flows.ts');
const { runSession } = await imp('src/web/soak/run.ts');
const { RELEASE_LATE_S, RELEASE_SHARE, trafficManagerFor, levelRates } = await imp('src/web/game/traffic.ts');
const { peakRates, soakTraffic } = await imp('src/web/soak/traffic.ts');
const airport = loadAirport(json('data/airports/KJFK.json'), json('data/airports/KJFK.overrides.json'));
const seed = 12345, minutes = 120;
const rates = levelRates(peakRates(airport), 'busy');
const tm = trafficManagerFor('busy', false);
const r = runSession({ airport, seed, minutes, rates, flows: KJFK_FLOWS, zapStuck: true, releases: { share: RELEASE_SHARE.busy, lateS: RELEASE_LATE_S }, ...(tm ? { trafficManager: tm } : {}) });
// Each arrival's terminal, from the same traffic.
const traffic = soakTraffic(airport, seed, rates, createSim(indexAirport(airport), { seed }));
const terminalOf = new Map();
for (const s of traffic.arrivals) for (let n = 0; n < 400; n++) { const f = s.flight(n); terminalOf.set(f.callsign, f.terminal); }
const by = {};
for (const d of getDelays(r.sim)) {
  if (d.role !== 'arrival') continue;
  const t = terminalOf.get(d.callsign) ?? '?';
  const e = (by[t] ??= { arrivals: 0, waited: 0, waitMin: 0, longest: 0 });
  const m = d.systemTicks / TICK_HZ / 60;
  e.arrivals += 1; e.waitMin += m; if (m >= 1) e.waited += 1; e.longest = Math.max(e.longest, m);
}
console.log(`${root.split('/').pop()}: ran ${r.minutes} min, failure ${r.failure ?? 'none'}`);
for (const [t, e] of Object.entries(by).sort()) console.log(`  ${t}: ${e.arrivals} arrivals, ${e.waited} waited ≥1 min for a gate, ${e.waitMin.toFixed(0)} min in all, longest ${e.longest.toFixed(0)} min`);
