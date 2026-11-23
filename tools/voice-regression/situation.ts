// A regression line's game situation as the interpreter sees it (2.3's live context,
// src/voice/context.ts), from the fixture. Each flight is spawned in a fresh sim at its place, so
// where it is comes from the airport's real edges; then the line's status, clearance and last
// pilot line are laid over the sim's view. The overlay is what lets a clearance be one the sim
// never routed (Phase 0's routes are plausible, not real: script.md).

import { edgeLength, type AirportIndex } from '../../src/airport/graph.ts';
import type { Taxi } from '../../src/sim/commands.ts';
import { addAircraft, createSim, listAircraft, type SpawnPosition } from '../../src/sim/sim.ts';
import { parseTerse } from '../../src/sim/terse.ts';
import { liveContext, onFrequency, type ContextAircraft } from '../../src/voice/context.ts';
import { FLIGHTS, type FlightState, type Line, type Place } from './fixture.ts';

export interface Situation {
  views: ContextAircraft[];
  lastLines: Map<string, string>;
  onFrequency: Set<string>;
  /** The live context sent with this line's transcript. */
  context: string;
}

function spawnAt(index: AirportIndex, place: Place): SpawnPosition {
  const airport = index.airport;
  if ('entrance' in place) {
    const h = airport.rampHandoffs.find((r) => r.id === place.entrance);
    if (!h) throw new Error(`no ramp entrance ${place.entrance} at ${airport.id}`);
    // Out of the ramp: arrived along a ramp lane at the entrance, if there is one.
    const lane = (index.edgesAtNode.get(h.node) ?? []).find((e) => e.kind === 'rampLane');
    return { kind: 'node', node: h.node, arrivedVia: lane?.id ?? null };
  }
  const nth = place.nth ?? 1;
  const edge = airport.edges.filter((e) => e.kind === 'taxiway' && e.name === place.taxiway)[nth - 1];
  if (!edge) throw new Error(`no taxiway edge ${place.taxiway} #${nth} at ${airport.id}`);
  return { kind: 'edge', edge: edge.id, from: edge.from, distanceM: edgeLength(index, edge) / 2 };
}

function clearanceOf(callsign: string, terse: string): Taxi {
  const r = parseTerse(`${callsign} ${terse}`);
  if (!r.ok) throw new Error(`${callsign}'s clearance '${terse}' doesn't parse: ${r.error.message}`);
  const [taxi, ...rest] = r.command.type === 'transmission' ? r.command.instructions : [];
  if (taxi?.type !== 'taxi' || rest.length > 0) throw new Error(`${callsign}'s clearance '${terse}' isn't one taxi instruction`);
  return taxi;
}

/** Every fixture flight, with its state on `line`. */
export function lineSituation(index: AirportIndex, line: Line): Situation {
  for (const cs of Object.keys(line.states)) {
    if (!FLIGHTS.some((f) => f.callsign === cs)) throw new Error(`line ${line.num} sets the state of unknown flight ${cs}`);
  }
  const states = new Map<string, FlightState>(FLIGHTS.map((f) => [f.callsign, { ...f.base, ...line.states[f.callsign] }]));
  const sim = createSim(index, { seed: 1 });
  for (const f of FLIGHTS) {
    const state = states.get(f.callsign)!;
    addAircraft(sim, { callsign: f.callsign, type: f.type, role: f.role, terminal: f.terminal, airline: f.callsign.slice(0, 3), at: spawnAt(index, state.place) });
  }
  const lastLines = new Map<string, string>();
  const views = listAircraft(sim).map((v): ContextAircraft => {
    const state = states.get(v.callsign);
    if (!state) throw new Error(`the sim has ${v.callsign}, which the fixture doesn't`);
    if (state.lastLine !== null) lastLines.set(v.callsign, state.lastLine);
    return { ...v, status: state.status, clearance: state.clearance === null ? null : { taxi: clearanceOf(v.callsign, state.clearance) } };
  });
  return { views, lastLines, onFrequency: onFrequency(views), context: liveContext(views, index.airport, lastLines) };
}
