// The soak (PLAN 1.14): one seed of KJFK at 0.75 of the peak for 3 simulated hours, played by the
// test bot and watched by the harness (run.ts), with stuck aircraft and ground-only gridlocks
// zapped. Each soak-NN.soak.ts runs one seed, so vitest spreads them over its workers. The line
// it logs is the soak's record (STATUS, 1.14).
//
// Acceptance (Q: 2026-11-21, 0 sim faults at 0.75 of the peak; 2026-11-22, faults by their cause
// alone): no sim fault (simFaults). PLAN's literal "0 lost or stuck aircraft, 0 collisions and 0
// gridlocks at the peak" is replaced: the zaps are the bot's mistakes and capacity, listed in the
// line for a person to classify. The full peak is a measurement: `npm run soak-sweep -- --loads 1`.

import { expect } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { getGridlocks, getUnauthorizedCrossings } from '../../sim/sim.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { runSession, type RunResult } from './run.ts';
import { peakRates, scaledRates } from './traffic.ts';

export const SOAK_MINUTES = 180;
/** The fraction of the peak 1.14 gates at (Q, 2026-11-21). */
export const SOAK_LOAD = 0.75;

/** The value at or below which `p` of `xs` lie (nearest rank); NaN for none. */
export function percentile(xs: readonly number[], p: number): number {
  if (xs.length === 0) return Number.NaN;
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1))] ?? Number.NaN;
}

/** The first minutes of a run, while departures fill the way from gate to runway (about 16 min, 1.14). */
export const FILL_MIN = 20;

/**
 * Events an hour from `ticks` (10 Hz) after the first FILL_MIN of a `minutes`-long run: the
 * steady-state rate, without the hour it takes departures to fill the pipeline. NaN if the run
 * is no longer than that.
 */
export function steadyPerHour(ticks: readonly number[], minutes: number): number {
  if (minutes <= FILL_MIN) return Number.NaN;
  return (ticks.filter((t) => t >= FILL_MIN * 600).length / (minutes - FILL_MIN)) * 60;
}

/** The soak's line for one seed. */
export function soakLine(r: RunResult): string {
  const waits = (d: string) => {
    const xs = r.crossingWaitsS[d] ?? [];
    return xs.length === 0 ? 'none' : `n ${xs.length} max ${Math.max(...xs).toFixed(0)} s p95 ${percentile(xs, 0.95).toFixed(0)} s`;
  };
  const c = r.report.counts;
  return [
    `soak seed ${r.seed} at ${SOAK_LOAD} of the peak: ${r.minutes.toFixed(0)} min, session ${r.session.state}`,
    `took off 31L ${r.tookOffBy['31L'] ?? 0} / 31R ${r.tookOffBy['31R'] ?? 0} (${steadyPerHour(r.sim.world.score.departures.map((d) => d.tick), r.minutes).toFixed(1)}/h after ${FILL_MIN} min)`,
    `landed ${c.landed}, at gate ${c.atGate}, towed ${c.towed}, go-arounds ${r.goArounds}`,
    `4L crossings ${waits('4L')}; 31R crossings ${waits('31R')}`,
    `opposing holds ${r.bot.opposingHolds} (longest ${r.bot.maxOpposingWaitS.toFixed(0)} s), re-routes ${r.bot.reroutes}, holding ${r.bot.holdingUses}`,
    `lost ${r.report.lost.length}, stuck ${r.report.stuck.length}, gridlocks ${getGridlocks(r.sim).length}, collisions ${r.session.state === 'running' ? 0 : 1}, unauthorized crossings ${getUnauthorizedCrossings(r.sim).length}`,
    `zaps ${r.report.zaps.length}${r.report.zaps.map((z) => ` [${z.callsign} ${(z.tick / 600).toFixed(1)} min: ${z.cause === 'gridlock' ? `gridlock with ${z.with.join(', ')}` : z.stuck.map((x) => x.bound).join(', ')}]`).join('')}, jammed ${r.report.jammed.length}`,
    `failure ${r.failure ?? 'none'}; wall ${r.wallS.toFixed(0)} s`,
  ].join('; ');
}

/**
 * The run's sim faults, empty for a pass (1.14's gate; Q, 2026-11-22: only what's the sim's by
 * its cause alone). With zapping on, a run's failure is only a collision, a gridlock with tower's
 * or ramp's aircraft in it, a lost aircraft, an unauthorized crossing, the bot or runner throwing,
 * or too many zaps. Then each stuck bound only tower or ramp can break (`jammed`), zapped or not,
 * and a run that stopped short. Stuck and ground-gridlock zaps aren't faults here: the soak line
 * lists them for a person to classify (investigations/1.14-zap-sweep.md).
 */
export function simFaults(r: Pick<RunResult, 'failure' | 'minutes'> & { report: Pick<RunResult['report'], 'jammed'> }): string[] {
  const faults: string[] = [];
  if (r.failure !== null) faults.push(r.failure);
  for (const j of r.report.jammed) faults.push(`jammed: ${j.callsign}, ${j.bound}, since tick ${j.since}, ${j.state}`);
  if (Math.abs(r.minutes - SOAK_MINUTES) > 1e-6) faults.push(`ran ${r.minutes.toFixed(1)} of ${SOAK_MINUTES} min`);
  return faults;
}

/** Runs and checks one seed. */
export function soak(seed: number): void {
  const airport = loadAirport(kjfkBase, kjfkOverrides);
  const r = runSession({ airport, seed, minutes: SOAK_MINUTES, rates: scaledRates(peakRates(airport), SOAK_LOAD), flows: KJFK_FLOWS, zapStuck: true });
  console.info(soakLine(r));
  expect(simFaults(r), `seed ${seed}: sim faults`).toEqual([]);
}
