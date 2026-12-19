// The flight strips (Phase 3 PLAN 3A.6; PRD §5): one for each aircraft the player is working,
// on ground's frequency from its call (check-in, clear of the runway) until tower or ramp takes it
// (Q: a handoff said early keeps the strip, marked, until then). Pure: no DOM.
//
// A strip shows the instructions as the game understood the player (understood.ts), never the
// pilot's readback: from 3C.2 the two can differ, and the player catches a mistake by ear. What
// isn't the player's to say (tower's answers, the gates) comes from the sim.
//
// A strip also says what its aircraft needs from the player now, and since when (review-fixes 1.3),
// from the sim query the Auto speed slows for (`needsOf`), so the two agree. It doesn't move the
// strip: they stay in the order their aircraft called (Q, 2026-12-17).

import { crossingRequests, entrancesFor, listAircraft, needsOf, waitingOf, type AircraftView, type CrossingRequestView, type Need, type NeedReason } from '../../sim/sim.ts';
import { terse } from './card.ts';
import { destinationOf } from './destination.ts';
import type { Session } from './session.ts';
import { timeOfDay } from './time-of-day.ts';

export interface Strip {
  callsign: string;
  type: string;
  /** A departure's runway (or other destination); an arrival's terminal or ramp. As the player gave it, else where it's expected to go (destination.ts). */
  where: string;
  /** The taxi as the game understood it, in console syntax ("taxi 27 via #7 A A9 hs C"). null: none given yet. */
  route: string | null;
  /** "→TWR" or "→RAMP" once handed off, until taken. */
  handoff: string | null;
  /** Its crossing with tower (asked, held and why, approved) and the crossing clearances it holds unused, joined by " · ". null: none. */
  crossing: string | null;
  /** An arrival's gate: free at its terminal now, none free, or waiting at the entrance for one. null for a departure. */
  gate: string | null;
  /** Release and delay flags: "REL 14:52", a departure's release time in the time of day (3B.1). More in 3B. */
  flags: string[];
  /** What it needs from the player now, in words, and since when; null: nothing. */
  need: { text: string; sinceTick: number } | null;
}

export interface StripBay {
  departures: Strip[];
  arrivals: Strip[];
}

const HANDOFF_TAG = { tower: '→TWR', ramp: '→RAMP' } as const;

/**
 * The strips now, each group in the order its aircraft called ground. An aircraft that never
 * called (added on ground's frequency, as sim tests do) comes first, in the sim's order.
 */
export function stripsOf(session: Session): StripBay {
  const ground = listAircraft(session.sim).filter((v) => v.controller === 'ground' && !v.airborne);
  const order = (v: AircraftView) => session.calledAt.get(v.callsign) ?? -1;
  const sorted = ground.map((v, i) => ({ v, i })).sort((a, b) => order(a.v) - order(b.v) || a.i - b.i).map((x) => x.v);
  const requests = crossingRequests(session.sim);
  const needs = new Map(needsOf(session.sim).map((n) => [n.callsign, n]));
  const strips = sorted.map((v) => stripOf(session, v, requests.filter((r) => r.callsign === v.callsign), needs.get(v.callsign) ?? null));
  return {
    departures: strips.filter((_, i) => sorted[i]?.role === 'departure'),
    arrivals: strips.filter((_, i) => sorted[i]?.role === 'arrival'),
  };
}

function stripOf(session: Session, v: AircraftView, requests: CrossingRequestView[], need: Need | null): Strip {
  const heard = session.understood.get(v.callsign);
  const taxi = heard?.taxi ?? null;
  const where = destinationOf(
    { role: v.role, clearance: taxi === null ? null : { taxi }, final: v.final },
    { terminal: session.terminals.get(v.callsign) ?? v.terminal, departureEnds: session.departureEnds },
  );
  return {
    callsign: v.callsign,
    type: v.type,
    where,
    route: taxi === null ? null : terse(v.callsign, taxi),
    handoff: heard?.handoff ? HANDOFF_TAG[heard.handoff.facility] : null,
    crossing: crossingText(v, requests),
    gate: v.role === 'arrival' ? gateText(session, v) : null,
    flags: [
      ...(v.groundStopped && v.destination !== null ? [`GS ${v.destination}`] : []),
      ...(v.release === null ? [] : [`REL ${timeOfDay(session.startOfDayMin, v.release.tick)}`]),
    ],
    need: need === null ? null : { text: needText(need.reason), sinceTick: need.sinceTick },
  };
}

function needText(r: NeedReason): string {
  switch (r.kind) {
    case 'instructions': return 'needs a taxi';
    case 'handoff': return `needs a handoff to ${r.facility}`;
    case 'crossing': {
      const cross = `needs to cross ${r.runways.join(' ')}`;
      if (r.state === 'not-requested') return `${cross}: ask tower (R)`;
      if (r.state === 'approved') return `${cross}: approved, say "cross"`;
      if (r.state === 'unused') return `${cross}: not in use, say "cross"`;
      throw new Error(`a crossing that's ${r.state} is tower's to answer, not the player's`);
    }
    default: return r satisfies never;
  }
}

function crossingText(v: AircraftView, requests: CrossingRequestView[]): string | null {
  const parts = requests.map((r) => {
    const rw = r.runways.length === 0 ? '' : ` ${r.runways.join(' ')}`;
    if (r.state === 'held') return `cross${rw} held${r.reason === null ? '' : `: ${r.reason}`}`;
    return `cross${rw} ${r.state}`;
  });
  for (const c of v.crossings) parts.push(`cleared: ${terse(v.callsign, { type: 'cross', runways: c.runways, at: c.at })}`);
  return parts.length === 0 ? null : parts.join(' · ');
}

/** card.ts's gate warning, as a state: waiting at an entrance, none free, or open. */
function gateText(session: Session, v: AircraftView): string | null {
  if (waitingOf(session.sim, v.callsign)?.kind === 'gate') return `waiting for a gate${v.terminal === null ? '' : ` at ${v.terminal}`}`;
  if (v.terminal === null) return null;
  const entrances = entrancesFor(session.sim, v.callsign);
  if (entrances.length === 0) return null;
  return entrances.some((e) => e.gates.length > 0) ? 'gate open' : 'no gate free';
}
