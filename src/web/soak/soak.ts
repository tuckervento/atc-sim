// The soak (PLAN 1.14): one seed of KJFK at the peak for 3 simulated hours, played by the test bot
// and watched by the harness (run.ts). Each soak-NN.soak.ts runs one seed, so vitest spreads them
// over its workers. Acceptance: nothing lost or stuck, no collision, no gridlock, no unauthorized
// crossing. The line it logs is the soak's record (STATUS, 1.14).

import { expect } from 'vitest';
import kjfkBase from '../../../data/airports/KJFK.json' with { type: 'json' };
import kjfkOverrides from '../../../data/airports/KJFK.overrides.json' with { type: 'json' };
import { loadAirport } from '../../airport/load.ts';
import { getUnauthorizedCrossings } from '../../sim/sim.ts';
import { KJFK_FLOWS } from '../../sim/test/kjfk-flows.ts';
import { runSession, type RunResult } from './run.ts';
import { PEAK } from './traffic.ts';

export const SOAK_MINUTES = 180;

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
    `soak seed ${r.seed}: ${r.minutes.toFixed(0)} min, session ${r.session.state}`,
    `took off 31L ${r.tookOffBy['31L'] ?? 0} / 31R ${r.tookOffBy['31R'] ?? 0} (${steadyPerHour(r.sim.world.score.departures.map((d) => d.tick), r.minutes).toFixed(1)}/h after ${FILL_MIN} min)`,
    `landed ${c.landed}, at gate ${c.atGate}, towed ${c.towed}, go-arounds ${r.goArounds}`,
    `4L crossings ${waits('4L')}; 31R crossings ${waits('31R')}`,
    `opposing holds ${r.bot.opposingHolds} (longest ${r.bot.maxOpposingWaitS.toFixed(0)} s), re-routes ${r.bot.reroutes}, holding ${r.bot.holdingUses}`,
    `lost ${r.report.lost.length}, stuck ${r.report.stuck.length}, gridlocks/collisions ${r.session.state === 'running' ? 0 : 1}, unauthorized crossings ${getUnauthorizedCrossings(r.sim).length}`,
    `failure ${r.failure ?? 'none'}; wall ${r.wallS.toFixed(0)} s`,
  ].join('; ');
}

/** Runs and checks one seed. */
export function soak(seed: number): void {
  const airport = loadAirport(kjfkBase, kjfkOverrides);
  const r = runSession({ airport, seed, minutes: SOAK_MINUTES, rates: PEAK, flows: KJFK_FLOWS });
  console.info(soakLine(r));
  expect(r.failure, `seed ${seed}`).toBeNull();
  expect(r.session, `seed ${seed}`).toEqual({ state: 'running' });
  expect(r.report.lost, `seed ${seed} lost`).toEqual([]);
  expect(r.report.stuck, `seed ${seed} stuck`).toEqual([]);
  expect(getUnauthorizedCrossings(r.sim), `seed ${seed} unauthorized crossings`).toEqual([]);
  expect(r.minutes, `seed ${seed}`).toBeCloseTo(SOAK_MINUTES, 5);
}
