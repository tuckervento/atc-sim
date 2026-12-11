// The interpreter's live context (Phase 2 PLAN, 2.3): the flights on ground's frequency now, in
// the format of Phase 0's `liveContext` (spikes/voice-loop/interp/context.ts), built from the
// sim's `AircraftView`s instead of hand-written states. It goes in the user message, after the
// cached static prompt (prompt.ts), with the transcript.
//
// Flights are listed by callsign, so the order never points at the addressee. Positions and
// clearances are in words with the airport's own IDs, as the static prompt lists them.

import { configurationIdOf } from '../airport/graph.ts';
import type { Airport, Edge } from '../airport/types.ts';
import type { Destination, HoldShortTarget, RouteItem, Taxi } from '../sim/commands.ts';
import type { AircraftTypeCode } from '../sim/aircraft-types.ts';
import type { AircraftStatus, AircraftView } from '../sim/sim.ts';
import { callsignSpoken } from './callsigns.ts';
import { radioNames, type RadioNames } from './names.ts';

/**
 * What the live context reads of an aircraft: an `AircraftView` fits, and so does a situation
 * written by hand (tools/voice-regression), whose clearance has no path.
 */
export type ContextAircraft = Pick<AircraftView, 'callsign' | 'type' | 'role' | 'controller' | 'recallable' | 'status' | 'location' | 'crossings' | 'holdPosition'> & {
  clearance: { taxi: Taxi } | null;
};

/** Whether the player can talk to it: on ground's frequency, or tower's at the front of its line, which a taxi takes back (3B.3). */
const reachable = (a: Pick<AircraftView, 'controller' | 'recallable'>): boolean => a.controller === 'ground' || a.recallable;

/** The aircraft the player can talk to (`reachable`). */
export function onFrequency(aircraft: readonly Pick<AircraftView, 'callsign' | 'controller' | 'recallable'>[]): Set<string> {
  return new Set(aircraft.filter(reachable).map((a) => a.callsign));
}

const STATUS: Readonly<Record<AircraftStatus, string>> = {
  idle: 'stopped, waiting for instructions',
  taxiing: 'taxiing',
  'holding-short': 'holding short',
  'holding-position': 'holding position',
  'stopped-for-traffic': 'stopped for traffic',
  arrived: 'arrived at its clearance limit',
  'on-final': 'on final',
  landing: 'landing',
  'lining-up': 'lining up',
  'lined-up': 'lined up',
  'taking-off': 'taking off',
  airborne: 'airborne',
  parked: 'parked',
  'pushing-back': 'pushing back',
  'under-tow': 'being towed back',
};

function edgeSaid(edge: Edge, names: RadioNames): string | null {
  if (edge.kind === 'runway') return edge.runway === undefined ? 'a runway' : `runway ${names.runway(edge.runway)}`;
  if (edge.name === undefined) return null;
  return edge.kind === 'rampLane' ? `ramp lane ${edge.name}` : edge.name;
}

function positionSaid(view: ContextAircraft, edges: ReadonlyMap<string, Edge>, names: RadioNames): string {
  const loc = view.location;
  const edgeId = loc.kind === 'edge' ? loc.edge : loc.arrivedVia;
  const edge = edgeId === null ? undefined : edges.get(edgeId);
  const where = edge === undefined ? null : edgeSaid(edge, names);
  return where === null ? STATUS[view.status] : `${STATUS[view.status]} on ${where}`;
}

function destinationSaid(to: Exclude<Destination, { kind: 'limit' }>, names: RadioNames): string {
  if (to.kind === 'runway') return `runway ${to.name}`;
  const named = names.destination(to);
  if (named !== null) return to.kind === 'ramp' ? `the ${named} ramp` : `the ${named}`;
  const unnamed: Record<Exclude<Destination['kind'], 'runway' | 'limit'>, string> = {
    ramp: 'the ramp',
    pad: 'the pad',
    'penalty-box': 'the penalty box',
    hardstand: 'the hardstand',
    hangar: 'the company hangar',
  };
  return unnamed[to.kind];
}

const itemSaid = (r: RouteItem) => (r.turn === null ? r.taxiway : `${r.turn} on ${r.taxiway}`);
const targetSaid = (t: HoldShortTarget) => (t.kind === 'runway' ? `runway ${t.name}` : t.name);

function clearanceSaid(taxi: Taxi, names: RadioNames): string {
  const hold = taxi.holdShort.length === 0 ? '' : `, hold short of ${taxi.holdShort.map(targetSaid).join(' and ')}`;
  const route = taxi.via.map(itemSaid).join(', ');
  // An open taxi (3D.4): its limit, said last, is where it stops and waits.
  if (taxi.to.kind === 'limit') return `taxi via ${route}${hold}, hold short of ${targetSaid(taxi.to.target)} (its clearance limit)`;
  return `taxi to ${destinationSaid(taxi.to, names)} via ${route}${hold}`;
}

function flightLine(view: ContextAircraft, edges: ReadonlyMap<string, Edge>, names: RadioNames, lastLine: string | undefined): string {
  const spoken = callsignSpoken(view.callsign, view.type as AircraftTypeCode);
  const parts = [`${view.callsign} "${spoken}" ${view.type}, ${view.role}. Status: ${positionSaid(view, edges, names)}.`];
  if (view.clearance !== null) parts.push(`Clearance: ${clearanceSaid(view.clearance.taxi, names)}.`);
  for (const c of view.crossings) {
    parts.push(`Cleared to cross ${c.runways.map((r) => `runway ${names.runway(r)}`).join(' and ')}${c.at === null ? '' : ` at ${c.at}`}.`);
  }
  if (view.holdPosition) parts.push('Told to hold position.');
  if (view.recallable) parts.push('With tower, waiting to line up: only a taxi clearance takes it back.');
  if (lastLine !== undefined) parts.push(`Last pilot transmission: "${lastLine}"`);
  return `- ${parts.join(' ')}`;
}

/**
 * The live part of the interpreter's prompt. `lastLines`: each flight's most recent radio line,
 * when the caller has them (the radio, from 2.5).
 */
export function liveContext(aircraft: readonly ContextAircraft[], airport: Airport, lastLines: ReadonlyMap<string, string> = new Map()): string {
  const names = radioNames(airport);
  const edges = new Map(airport.edges.map((e) => [e.id, e]));
  const configId = configurationIdOf(airport);
  const config = airport.configurations.find((c) => c.id === configId);
  if (config === undefined) throw new Error(`no runway configuration at ${airport.id}`);
  const flights = aircraft
    .filter(reachable)
    .sort((a, b) => (a.callsign < b.callsign ? -1 : a.callsign > b.callsign ? 1 : 0))
    .map((a) => flightLine(a, edges, names, lastLines.get(a.callsign)));
  return [`Runway configuration: ${config.name}.`, '', 'Flights on frequency:', ...(flights.length > 0 ? flights : ['(none)'])].join('\n');
}
