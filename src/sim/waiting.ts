// What an aircraft is waiting on, and since when (playtest PLAN P.1): for the player's panel
// (Q's note: "waiting for runway crossing permission, can't go forward, awaiting instructions,
// awaiting gate assignment, awaiting takeoff slot").
//
// Read only. Everything here is derived from state the sim keeps anyway, plus three records kept
// only for it, which nothing in the sim reads:
// - `Aircraft.stoppedSince` (`trackStopped`, run after movement each tick): when it last stopped
// - `TowerDeparture.hold`: why tower hasn't lined it up or rolled it, set where tower decides
// - `CrossingRequestState.reason`: why tower holds a crossing, kept up to date while held
//
// An aircraft is waiting only while it's stopped: `v === 0`, or stopped for traffic (which may
// creep up a little, movement.ts `statusOf`). `sinceTick` is when it stopped, the same for every
// reason at that stop: a crossing requested, then held, is one wait.

import type { HoldShortTarget } from './commands.ts';
import type { GateId, HoldShortId, RunwayEndDesignator, TerminalId } from '../airport/types.ts';
import { departureHold } from './still-holding.ts';
import { nextStop, nodeAt } from './stops.ts';
import { crossingOnRoute, designators, needsTower } from './tower.ts';
import { groundStopOf } from './traffic-manager.ts';
import type { Aircraft, DepartureHold, GateHoldCause, Sim } from './world.ts';

/** What an aircraft is waiting on. In precedence order: the first that applies is the one. */
export type WaitReason =
  /** The player called a tug (tow.ts, 3A.8): it's coming (due at `dueTick`), or towing and stopped for the way behind. */
  | { kind: 'tug'; phase: 'coming' | 'towing'; dueTick: number }
  /** Told to hold position. */
  | { kind: 'hold-position' }
  /** Stopped for the aircraft ahead or at a junction (traffic.ts). */
  /** `crossing`: `behind` has tower's approval to cross, so this is a wait for its crossing (its room or its body; crossing-room.ts). */
  | { kind: 'traffic'; behind: string; crossing?: true }
  /**
   * At a runway hold line it has no crossing clearance for: no request, asked, or held by tower (with tower's reason);
   * or `unused`, a runway the configuration doesn't use, so only the player's cross is wanted (crossings 3).
   */
  | { kind: 'crossing'; runways: string[]; state: 'not-requested' | 'requested' | 'held' | 'unused'; reason: string | null }
  /** The same, approved by tower (at `approvedTick`) and not yet told to cross: the player's cross is wanted (review-fixes 1.3). */
  | { kind: 'crossing'; runways: string[]; state: 'approved'; reason: null; approvedTick: number }
  /** At one of its clearance's hold-shorts, until "continue". */
  | { kind: 'hold-short'; target: HoldShortTarget }
  /** Tower's, at its departure line or lined up, waiting to line up or roll. `hold`: tower's reason; null before tower has looked. */
  | { kind: 'departure-queue'; runwayEnd: RunwayEndDesignator; hold: DepartureHold | null }
  /** At a ramp entrance, handed to ramp, with no gate it can take. */
  | { kind: 'gate'; terminal: TerminalId | null }
  /**
   * At a ramp entrance, handed to ramp and given `gate`, still ground's: ramp hasn't taken it in yet, as another
   * ramp movement is in its way in (ramp.ts, phase `called`). Ramp's to end, not the player's (review-fixes 1.1).
   */
  | { kind: 'taxi-in'; gate: GateId }
  /** At its departure hold or ramp entrance, not yet handed to tower or ramp. */
  | { kind: 'handoff'; facility: 'tower' | 'ramp' }
  /** Ground's, with no clearance or at the end of one. */
  | { kind: 'instructions' }
  /** Ramp's, held at its gate by metering (metering.ts, 3B.4): departures backed up, and whose backup it is. */
  | { kind: 'gate-hold'; cause: GateHoldCause }
  /** Ramp's, kept at its gate by a ground stop for where it's bound (traffic-manager.ts, 3B.5). */
  | { kind: 'ground-stop'; destination: string };

export type Waiting = WaitReason & { sinceTick: number };

/** What `callsign` is waiting on now, and since when; null while it moves or waits on nothing. Throws if there's no such aircraft. */
export function waitingOf(sim: Sim, callsign: string): Waiting | null {
  const ac = sim.world.aircraft.find((a) => a.callsign === callsign);
  if (!ac) throw new Error(`no aircraft ${callsign}`);
  // Held at its gate by ramp metering (3B.4): since this hold's cause began.
  const gateHold = sim.world.rules.gateHolds.find((h) => h.callsign === callsign && h.toTick === null);
  if (gateHold) return { kind: 'gate-hold', cause: gateHold.cause, sinceTick: gateHold.fromTick };
  // Boarded, and kept at its gate by a ground stop (3B.5).
  const stop = groundStopOf(sim, ac);
  const readyTick = sim.world.ramp.aircraft.find((r) => r.callsign === callsign && r.phase === 'at-gate')?.readyTick ?? null;
  if (stop && readyTick !== null && sim.world.tick >= readyTick) return { kind: 'ground-stop', destination: stop.destination, sinceTick: Math.max(readyTick, stop.fromTick) };
  if (ac.stoppedSince === null) return null;
  const reason = reasonOf(sim, ac);
  return reason && { ...reason, sinceTick: ac.stoppedSince };
}

function reasonOf(sim: Sim, ac: Aircraft): WaitReason | null {
  const tow = sim.world.tows.find((t) => t.callsign === ac.callsign);
  if (tow) return { kind: 'tug', phase: tow.phase, dueTick: tow.dueTick };
  if (ac.holdPosition) return { kind: 'hold-position' };
  if (ac.status === 'stopped-for-traffic') {
    if (ac.blockedBy === null) throw new Error(`${ac.callsign}: stopped for traffic, but blocked by no one`);
    const behind = ac.blockedBy;
    return sim.world.tower.approvals.some((a) => a.callsign === behind) ? { kind: 'traffic', behind, crossing: true } : { kind: 'traffic', behind };
  }
  if (ac.status === 'holding-short') {
    const stop = nextStop(sim.index, ac);
    // A command (cross, continue, a new taxi) applies at once, but the status is the last tick's:
    // when the stop it held at is no longer at its nose, it's been released and moves on the next
    // tick, so it waits on nothing (Q's freeze, 2026-11-23: "holding short, but its next stop is end").
    if (stop.at !== ac.s) return null;
    if (stop.kind === 'runway-hold') return crossingWait(sim, ac, stop.holdShort, stop.runways);
    if (stop.kind === 'clearance-hold') return { kind: 'hold-short', target: stop.target };
    throw new Error(`${ac.callsign}: holding short, but its next stop is ${stop.kind}`);
  }
  const departure = sim.world.tower.departures.find((d) => d.callsign === ac.callsign);
  if (departure) return { kind: 'departure-queue', runwayEnd: departure.runwayEnd, hold: departure.hold };
  if (sim.world.ramp.waiting.some((w) => w.callsign === ac.callsign)) return { kind: 'gate', terminal: ac.terminal };
  const called = sim.world.ramp.aircraft.find((r) => r.callsign === ac.callsign && r.phase === 'called');
  if (called) return { kind: 'taxi-in', gate: called.gate };
  if (ac.controller !== 'ground') return null;
  if (departureHold(sim, ac) !== null && ac.advisories.handoff?.facility !== 'tower') return { kind: 'handoff', facility: 'tower' };
  if (atRampEntrance(ac) && ac.advisories.handoff?.facility !== 'ramp') return { kind: 'handoff', facility: 'ramp' };
  if (ac.status === 'idle' || ac.status === 'arrived') return { kind: 'instructions' };
  return null;
}

function crossingWait(sim: Sim, ac: Aircraft, holdShort: HoldShortId, runways: Parameters<typeof designators>[1]): WaitReason {
  if (!needsTower(sim, crossingOnRoute(sim, ac, holdShort))) return { kind: 'crossing', runways: designators(sim, runways), state: 'unused', reason: null };
  const request = sim.world.tower.requests.find((r) => r.callsign === ac.callsign);
  // Approving drops the request, so without one, an approval for this hold line not yet used is its answer.
  const approval = sim.world.tower.approvals.find((a) => a.callsign === ac.callsign && a.holdShort === holdShort && !a.entered);
  if (request === undefined && approval !== undefined) return { kind: 'crossing', runways: designators(sim, runways), state: 'approved', reason: null, approvedTick: approval.tick };
  const state = request === undefined ? 'not-requested' : request.held ? 'held' : 'requested';
  return { kind: 'crossing', runways: designators(sim, runways), state, reason: request?.held ? request.reason : null };
}

/** Ground's, stopped at the end of a taxi to a ramp entrance. */
function atRampEntrance(ac: Aircraft): boolean {
  const clearance = ac.clearance;
  if (ac.motion !== 'taxi' || ac.v !== 0 || clearance?.path.destination.kind !== 'ramp') return false;
  return ac.s === nodeAt(ac.track, clearance.pathOffset + clearance.path.nodes.length - 1);
}

/** After movement each tick: when each aircraft stopped, or null while it moves (`waitingOf`). */
export function trackStopped(sim: Sim): void {
  for (const ac of sim.world.aircraft) {
    const stopped = ac.v === 0 || ac.status === 'stopped-for-traffic';
    if (!stopped) ac.stoppedSince = null;
    else ac.stoppedSince ??= sim.world.tick;
  }
}
