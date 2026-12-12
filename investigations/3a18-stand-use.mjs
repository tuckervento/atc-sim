// 3A.18's acceptance: each terminal's use of its widebody and narrowbody stands, at busy and peak.
// The soak's harness and bot, 180 min. Usage:
//   node 3a18-stand-use.mjs <capacity root> <run root> <busy|peak> <seed> <out.json>
// <capacity root>: a tree with 3A.18 (its TerminalLoad.atOnce: stands a terminal can fill at once, by size).
// <run root>: the tree to run (3A.18, or main before it, for the comparison). Same geometry either way.
// Sampled each sim minute, per terminal:
// - wide: widebodies at its gates (at-gate, ready, parked) over atOnce.wide;
// - all: everything at its gates over atOnce.wide + atOnce.narrow;
// - arrival-minutes with no gate, by size: at an entrance with no gate (waitingOf 'gate'), or sent to a holding area.
// The soak tows every arrival (departShare 0); the game departs 80%. Times at the gate are the same draw.
import { readFileSync, writeFileSync } from 'node:fs';
const [capRoot, root, level, seedArg, out] = process.argv.slice(2);
const seed = Number(seedArg);
if (!['busy', 'peak'].includes(level) || !Number.isInteger(seed) || !out) throw new Error('usage: <capacity root> <run root> <busy|peak> <seed> <out.json>');
const json = (r, p) => JSON.parse(readFileSync(`${r}/${p}`, 'utf8'));
const imp = (r, p) => import(`${r}/${p}`);

// Capacity, from the 3A.18 tree.
const cap = {};
{
  const { loadAirport } = await imp(capRoot, 'src/airport/load.ts');
  const { indexAirport } = await imp(capRoot, 'src/airport/graph.ts');
  const { createSim } = await imp(capRoot, 'src/sim/sim.ts');
  const { peakRates, soakTraffic } = await imp(capRoot, 'src/web/soak/traffic.ts');
  const airport = loadAirport(json(capRoot, 'data/airports/KJFK.json'), json(capRoot, 'data/airports/KJFK.overrides.json'));
  const t = soakTraffic(airport, seed, peakRates(airport), createSim(indexAirport(airport), { seed }));
  for (const l of t.terminals) {
    if (!l.atOnce) throw new Error(`${capRoot}: no atOnce on TerminalLoad (not a 3A.18 tree?)`);
    cap[l.terminal] = { wide: l.atOnce.wide, narrow: l.atOnce.narrow, share: l.share, wideShare: l.wideShare };
  }
}

const { loadAirport } = await imp(root, 'src/airport/load.ts');
const { KJFK_FLOWS } = await imp(root, 'src/sim/test/kjfk-flows.ts');
const { runSession } = await imp(root, 'src/web/soak/run.ts');
const { waitingOf } = await imp(root, 'src/sim/waiting.ts');
const { WIDEBODY_SPAN_M } = await imp(root, 'src/sim/ramp.ts');
const { RELEASE_LATE_S, RELEASE_SHARE, trafficManagerFor, levelRates } = await imp(root, 'src/web/game/traffic.ts');
const { peakRates } = await imp(root, 'src/web/soak/traffic.ts');
const airport = loadAirport(json(root, 'data/airports/KJFK.json'), json(root, 'data/airports/KJFK.overrides.json'));
const rates = levelRates(peakRates(airport), level);
const tm = trafficManagerFor(level, false);
const terminalOfGate = new Map(airport.gates.map((g) => [g.id, g.terminal]));
const AT_GATE = new Set(['at-gate', 'ready', 'parked']);

const samples = {}; // terminal -> [{ wide, all }]
const noGate = {}; // terminal -> { wide, narrow } arrival-minutes
const add = (o, k, n) => { o[k] = (o[k] ?? 0) + n; };
const r = runSession({
  airport, seed, minutes: 180, rates, flows: KJFK_FLOWS, zapStuck: true,
  releases: { share: RELEASE_SHARE[level], lateS: RELEASE_LATE_S }, ...(tm ? { trafficManager: tm } : {}),
  onEvents: (_events, sim) => {
    if (sim.world.tick % 600 !== 0) return;
    const acOf = new Map(sim.world.aircraft.map((a) => [a.callsign, a]));
    const n = {};
    for (const t of Object.keys(cap)) n[t] = { wide: 0, all: 0 };
    for (const x of sim.world.ramp.aircraft) {
      if (!AT_GATE.has(x.phase)) continue;
      const t = terminalOfGate.get(x.gate);
      const a = acOf.get(x.callsign);
      if (!t || !a || !n[t]) continue;
      n[t].all += 1;
      if (a.wingspanM >= WIDEBODY_SPAN_M) n[t].wide += 1;
    }
    for (const [t, v] of Object.entries(n)) (samples[t] ??= []).push(v);
    for (const a of sim.world.aircraft) {
      if (a.role !== 'arrival' || a.airborne || a.controller !== 'ground') continue;
      let w = null;
      try { w = waitingOf(sim, a.callsign); } catch { w = null; }
      const holding = a.clearance?.path.destination?.kind === 'holding';
      if (w?.kind !== 'gate' && !holding) continue;
      add((noGate[a.terminal ?? '?'] ??= {}), a.wingspanM >= WIDEBODY_SPAN_M ? 'wide' : 'narrow', 1);
    }
  },
});
const p95 = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))] ?? 0; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const r2 = (x) => Math.round(x * 100) / 100;
const terminals = {};
for (const [t, c] of Object.entries(cap)) {
  const s = samples[t] ?? [];
  const wide = s.map((v) => (c.wide > 0 ? v.wide / c.wide : 0));
  const all = s.map((v) => v.all / (c.wide + c.narrow));
  terminals[t] = {
    atOnce: { wide: r2(c.wide), narrow: r2(c.narrow) },
    wideUse: { mean: r2(mean(wide)), p95: r2(p95(wide)), fullMin: wide.filter((u) => u >= 1).length },
    allUse: { mean: r2(mean(all)), p95: r2(p95(all)), fullMin: all.filter((u) => u >= 1).length },
    noGateMin: noGate[t] ?? {},
  };
}
const result = { root: root.split('/').pop(), level, seed, minutes: r.minutes, failure: r.failure, tookOff: r.tookOffBy, terminals };
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`${result.root} ${level} seed ${seed}: ${r.minutes} min, took off ${JSON.stringify(r.tookOffBy)}, failure ${r.failure ?? 'none'}, wall ${r.wallS.toFixed(0)} s`);
