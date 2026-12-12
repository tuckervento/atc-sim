// 3A.18's soak, one seed, where takeoffs went. Needs a scratch `onEvents` hook in run.ts's RunOptions
// (called with each tick's drained events and the sim). Usage: node 3a18-seeds-scan.mjs <repo root> <seed> <out.json>
import { readFileSync, writeFileSync } from 'node:fs';
const [root, seedArg, out] = process.argv.slice(2);
const seed = Number(seedArg);
const imp = (p) => import(`${root}/${p}`);
const json = (p) => JSON.parse(readFileSync(`${root}/${p}`, 'utf8'));
const { loadAirport } = await imp('src/airport/load.ts');
const { KJFK_FLOWS } = await imp('src/sim/test/kjfk-flows.ts');
const { runSession } = await imp('src/web/soak/run.ts');
const { departureDemand, meterCapacity } = await imp('src/sim/metering.ts');
const { departurePlansFor, departureTracks } = await imp('src/sim/ramp.ts');
const { admit } = await imp('src/sim/reservations.ts');
const { PUSH_SPEED_MPS, PUSH_DECEL_MPS2, RAMP_TAXI_KT } = await imp('src/sim/ramp.ts');
const { SEGMENT_M } = await imp('src/sim/reservations.ts');
const { KNOT_MPS, DECEL_MPS2 } = await imp('src/sim/movement.ts');
// As ramp.ts's (not exported).
const PUSH_LOOKAHEAD_M = PUSH_SPEED_MPS ** 2 / (2 * PUSH_DECEL_MPS2) + 2 * SEGMENT_M;
const taxiLookahead = (c) => { const v = Math.min(c, RAMP_TAXI_KT * KNOT_MPS); return (v * v) / (2 * DECEL_MPS2) + 2 * SEGMENT_M; };
const WATCHES = (process.argv[5] ?? '').split(',').filter(Boolean); // callsigns to follow
const WATCH = WATCHES[0] ?? null;
// As soak.ts (not imported: it imports vitest).
const { RELEASE_LATE_S, RELEASE_SHARE, trafficManagerFor } = await imp('src/web/game/traffic.ts');
const [SOAK_MINUTES, SOAK_LOAD] = [180, 1];
const SOAK_RELEASES = { share: RELEASE_SHARE.peak, lateS: RELEASE_LATE_S };
const SOAK_TRAFFIC_MANAGER = trafficManagerFor('peak', false);
const { peakRates, scaledRates } = await imp('src/web/soak/traffic.ts');
const airport = loadAirport(json('data/airports/KJFK.json'), json('data/airports/KJFK.overrides.json'));

const BUCKET = 20 * 60 * 10; // 20 min in ticks
const b = (tick) => Math.floor(tick / BUCKET);
const tookOff = {}, landed = {}, goArounds = [], missed = [];
// Departure-seconds on the ground, by controller, stopped or moving; stopped ones by blocker's role/controller.
const pairs = {}, traces = {}, ground = {}, blockedBy = {}, snaps = [], demandBy = {}, watch = [], readyWhy = {}, readyByTerminal = {};
let demandSec = 0, fullSec = 0, sec = 0;
const add = (o, k, n = 1) => { o[k] = (o[k] ?? 0) + n; };
const r = runSession({
  airport, seed, minutes: SOAK_MINUTES, rates: scaledRates(peakRates(airport), SOAK_LOAD), flows: KJFK_FLOWS, zapStuck: true,
  releases: SOAK_RELEASES, ...(SOAK_TRAFFIC_MANAGER ? { trafficManager: SOAK_TRAFFIC_MANAGER } : {}),
  onEvents: (events, sim) => {
    for (const e of events) {
      if (e.type === 'took-off') add((tookOff[b(e.tick)] ??= {}), e.runwayEnd);
      if (e.type === 'landed') add((landed[b(e.tick)] ??= {}), e.runwayEnd);
      if (e.type === 'go-around') goArounds.push({ min: +(e.tick / 600).toFixed(1), callsign: e.callsign, runwayEnd: e.runwayEnd, reason: e.reason });
      if (e.type === 'release-missed') missed.push({ min: +(e.tick / 600).toFixed(1), callsign: e.callsign });
      if (WATCHES.includes(e.callsign) && e.callsign !== WATCH) (traces[e.callsign] ??= []).push({ min: +(e.tick / 600).toFixed(2), type: e.type });
      if (WATCH && e.callsign === WATCH) watch.push({ min: +(e.tick / 600).toFixed(2), type: e.type, ...(e.reason ? { reason: e.reason } : {}), ...(e.runwayEnd ? { runwayEnd: e.runwayEnd } : {}) });
    }
    const tick = sim.world.tick;
    if (tick % 10 !== 0) return;
    if (tick % 300 === 0) for (const cs of WATCHES.slice(1)) { const o = sim.world.aircraft.find((a) => a.callsign === cs); if (o) (traces[cs] ??= []).push({ min: tick / 600, role: o.role, controller: o.controller, status: o.status, v: +o.v.toFixed(1), runways: o.runways, blockedBy: o.blockedBy, holdPosition: o.holdPosition, crossings: o.crossings.length, dest: o.clearance?.path.destination ?? null }); }
    sec += 1;
    const demand = departureDemand(sim);
    const phases = new Map(sim.world.ramp.aircraft.map((x) => [x.callsign, x.phase]));
    demandSec += demand.length; if (demand.length >= meterCapacity(sim)) fullSec += 1;
    for (const a of demand) add(demandBy, `${phases.get(a.callsign) ?? a.controller}${a.v === 0 ? '/stopped' : ''}`);
    // Why each ready one hasn't pushed: startPushback's own checks, replayed read-only.
    const rampOf = new Map(sim.world.ramp.aircraft.map((x) => [x.callsign, x]));
    const acOf = new Map(sim.world.aircraft.map((x) => [x.callsign, x]));
    const bound = (h) => h !== null && sim.world.aircraft.some((o) => { const d = o.controller === 'ground' ? o.clearance?.path.destination : undefined; return d?.kind === 'ramp' && d.rampHandoff === h; });
    for (const r of sim.world.ramp.aircraft) {
      if (r.phase !== 'ready') continue;
      const ac = acOf.get(r.callsign);
      add(readyByTerminal, ac.terminal ?? '?');
      const plans = departurePlansFor(sim, r.gate, ac.type);
      let plan = r.plan;
      if (bound(plans[plan]?.rampHandoff ?? null)) {
        const other = plans.findIndex((p) => !bound(p.rampHandoff) && (p.swing === null || p.swing === r.swingInto || !sim.world.aircraft.some((o) => o.status === 'parked' && rampOf.get(o.callsign)?.gate === p.swing)));
        if (other < 0) { add(readyWhy, `arrival-bound ${ac.terminal} ${plans[plan]?.rampHandoff}`); continue; }
        plan = other;
      }
      const { plan: pl, push, out } = departureTracks(sim, r.gate, ac.type, plan);
      const legs = [
        { nodes: push.nodes, edges: push.edges, from: push.lengthM, to: pl.pushTo, seeAndAvoid: false, lookaheadM: PUSH_LOOKAHEAD_M },
        { nodes: out.nodes, edges: out.edges, from: pl.pushTo, to: out.lengthM, seeAndAvoid: true, lookaheadM: taxiLookahead(ac.cruiseMps) },
      ];
      const yieldTo = sim.world.ramp.aircraft.filter((x) => x.phase === 'taxi-in' && x.since <= r.since).map((x) => x.callsign);
      const saved = sim.world.reservations.movements;
      const blocker = admit(sim, { id: ac.callsign, lengthM: ac.lengthM, wingspanM: ac.wingspanM, legs, stays: false }, 0, yieldTo);
      sim.world.reservations.movements = saved;
      if (blocker === null) { add(readyWhy, 'admitted now'); continue; }
      const bo = acOf.get(blocker), br = rampOf.get(blocker);
      add(pairs, `${ac.callsign} ${ac.type} ${r.gate} (${ac.terminal}) <- ${blocker} ${bo?.type ?? '?'} ${br?.gate ?? '?'} ${br?.phase ?? '-'}`);
      const tow = sim.world.rules.tows?.some?.((t) => t.callsign === blocker);
      add(readyWhy, bo ? `blocked by ${bo.role}/${bo.controller}/${br?.phase ?? '-'}${tow ? '/tow' : ''}${yieldTo.includes(blocker) ? '/yield' : ''}` : `blocked by ${blocker.replace(/[A-Z]+\d+/, 'X')}`);
    }
    const w = WATCH && tick % (sim.world.tower.departures.some((d) => d.callsign === WATCH) ? 50 : 300) === 0 ? sim.world.aircraft.find((a) => a.callsign === WATCH) : null;
    if (w) watch.push({ min: +(tick / 600).toFixed(2), towerHold: sim.world.tower.departures.find((d) => d.callsign === WATCH)?.hold ?? undefined, release: w.release, role: w.role, controller: w.controller, status: w.status, v: +w.v.toFixed(1), runways: w.runways, blockedBy: w.blockedBy, holdPosition: w.holdPosition, dest: w.clearance?.path.destination ?? null });
    const byCs = new Map(sim.world.aircraft.map((a) => [a.callsign, a]));
    for (const a of sim.world.aircraft) {
      if (a.role !== 'departure' || a.airborne) continue;
      const stopped = a.v === 0;
      add(ground, `${a.controller}/${stopped ? 'stopped' : 'moving'}`);
      if (stopped && a.controller === 'ground') {
        const o = a.blockedBy ? byCs.get(a.blockedBy) : null;
        add(blockedBy, o ? `${o.role}/${o.controller}${o.v === 0 ? '/stopped' : ''}` : a.holdPosition ? 'hold-position' : a.clearance === null ? 'no-clearance' : 'other');
      }
    }
    if (tick % (10 * 600) === 0) {
      const c = {};
      for (const a of sim.world.aircraft) if (!a.airborne) add(c, `${a.role}/${a.controller}`);
      snaps.push({ min: tick / 600, ...c });
    }
  },
});
const holds = {};
for (const h of r.sim.world.rules.gateHolds) add(holds, h.cause, ((h.toTick ?? r.sim.world.tick) - h.fromTick) / 600);
const toMin = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v / 60)]));
const result = {
  root: root.split('/').pop(), seed, minutes: r.minutes, failure: r.failure,
  tookOff: r.tookOffBy, landed: r.landedBy, goArounds, zaps: r.report.zaps.map((z) => ({ callsign: z.callsign, min: +(z.tick / 600).toFixed(1), cause: z.cause })),
  takeoffsBy20: tookOff, landedBy20: landed,
  missedWindows: { n: r.sim.world.rules.missedReleases.length, yours: r.sim.world.rules.missedReleases.filter((m) => m.yours).length, at: missed },
  gateHoldMin: Object.fromEntries(Object.entries(holds).map(([k, v]) => [k, Math.round(v)])),
  depGroundMin: toMin(ground), depStoppedByBlockerMin: toMin(blockedBy),
  towed: r.report.counts.towed, snaps,
  readyWhyMin: toMin(readyWhy), pairsMin: toMin(pairs), traces, readyByTerminalMin: toMin(readyByTerminal),
  demand: { mean: +(demandSec / sec).toFixed(2), fullMin: Math.round(fullSec / 60), byPhaseMin: toMin(demandBy) }, watch,
};
writeFileSync(out, JSON.stringify(result, null, 1));
console.log(`${result.root} seed ${seed}: took off ${JSON.stringify(r.tookOffBy)} go-arounds ${goArounds.length} failure ${r.failure ?? 'none'} wall ${r.wallS.toFixed(0)} s`);
