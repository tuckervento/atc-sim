// The text of a selected aircraft's panel card (playtest PLAN P.3; Q's note: an info window for
// the selected aircraft, with its active instructions "as the pilot understood them", where it
// is, who it talks to, and what it's waiting on). Pure: no DOM, so it's tested in node.
//
// Instructions are rendered from what the sim holds (`clearance.taxi` with any corrections
// already applied, `crossings`, `holdPosition`, `advisories.handoff`), never from the typed or
// heard text. Each is written in the console's syntax (`toTerse`), so the player reads what they
// can type.

import { junctionName, type AirportIndex } from '../../airport/graph.ts';
import type { Destination, Instruction } from '../../sim/commands.ts';
import { TICK_HZ, entrancesFor, exitPriorities, getAircraft, waitingOf, type AircraftView, type Sim, type Waiting } from '../../sim/sim.ts';
import type { DepartureHold } from '../../sim/world.ts';
import { toTerse } from '../../voice/answer.ts';
import type { Selection } from './selection.ts';

export interface CardContext {
  index: AirportIndex;
  /** The sim's current tick (`sim.world.tick`), for how long an aircraft has waited. */
  tick: number;
}

export interface Card {
  /** "DAL4 · B738 · T4 · departure → runway 31L". */
  header: string;
  /** Who it is talking to, where it is, each active instruction, then why it waits. */
  lines: string[];
}

export function cardLines(view: AircraftView, waiting: Waiting | null, ctx: CardContext): Card {
  const lines = [`talking to ${view.controller}`, `where: ${whereIs(view, ctx.index)}`];
  const given = instructionsOf(view);
  if (given.length === 0) lines.push('no instructions');
  else lines.push(...given.map((i) => `› ${terse(view.callsign, i)}`));
  if (waiting !== null) lines.push(`${waitText(waiting, ctx.tick)} (waiting ${clock(ctx.tick - waiting.sinceTick)})`);
  return { header: headerOf(view), lines };
}

// ---- header ---------------------------------------------------------------------------------

function headerOf(v: AircraftView): string {
  const to = v.clearance === null ? 'no destination yet' : `→ ${destination(v.clearance.taxi.to)}`;
  return [v.callsign, v.type, v.terminal ?? 'no terminal', v.role, to].join(' · ');
}

function destination(d: Destination): string {
  switch (d.kind) {
    case 'runway': return `runway ${d.name}`;
    case 'ramp': return d.name === null ? 'its ramp' : `ramp ${d.name}`;
    case 'pad': return d.name === null ? 'a pad' : `pad ${d.name}`;
    case 'penalty-box': return d.name === null ? 'the penalty box' : `penalty box ${d.name}`;
    case 'hardstand': return d.name === null ? 'a hardstand' : `hardstand ${d.name}`;
    case 'hangar': return d.name === null ? 'a hangar' : `hangar ${d.name}`;
    // An open taxi (3D.4): where it stops and waits.
    case 'limit': return `hold short ${d.target.kind === 'runway' ? `runway ${d.target.name}` : d.target.name}`;
    default: return d satisfies never;
  }
}

// ---- where ----------------------------------------------------------------------------------

/**
 * On a named edge: "on B, toward B/F" (the edge's name, and the junction it is heading for,
 * which `junctionName` words: "B/F", or "north of F" off a junction). On a runway edge, "on
 * runway 9/27, toward ..." likewise; on an unnamed edge, "on an unnamed connector, toward ...".
 * At a node: "at B/F".
 */
function whereIs(v: AircraftView, index: AirportIndex): string {
  const loc = v.location;
  if (loc.kind === 'node') return `at ${junctionName(index, loc.node)}`;
  const edge = index.edges.get(loc.edge);
  if (!edge) throw new Error(`${v.callsign}: on edge "${loc.edge}", which the airport doesn't have`);
  const ahead = junctionName(index, loc.to);
  if (edge.kind === 'runway' && edge.runway !== undefined) return onWay(`runway ${edge.runway}`, withoutRunway(ahead, edge.runway));
  if (edge.name !== undefined) return onWay(edge.name, ahead);
  return `on an unnamed connector, toward ${ahead}`;
}

/** A junction name with `runway` taken out of its "(runway …)" brackets; a bracket left empty goes. */
function withoutRunway(junction: string, runway: string): string {
  return junction.replace(/ \(runway ([^)]*)\)/g, (_whole, list: string) => {
    const rest = list.split(', ').filter((r) => r !== runway);
    return rest.length > 0 ? ` (runway ${rest.join(', ')})` : '';
  });
}

/**
 * Where an aircraft on `way` (a taxiway's name, or "runway 13R/31L") is, from the junction ahead
 * (graph.ts junctionName), without saying the way twice (Q, 2026-11-23):
 * - "J (runway 4L/22R)" on J → "on J, toward runway 4L/22R"
 * - "runway 13R/31L south-east of K" on 13R/31L → "on runway 13R/31L, south-east of K"
 * - a junction of other names ("A/TC", "Y") → "on A, toward A/TC"
 */
function onWay(way: string, junction: string): string {
  if (junction === way) return `on ${way}`;
  const bracket = junction.match(/^(.*) \((.*)\)$/);
  if (bracket?.[1] === way && bracket[2] !== undefined) return `on ${way}, toward ${bracket[2]}`;
  if (junction.startsWith(`${way} `)) return `on ${way}, ${junction.slice(way.length + 1)}`;
  return `on ${way}, toward ${junction}`;
}

// ---- instructions ---------------------------------------------------------------------------

function instructionsOf(v: AircraftView): Instruction[] {
  const out: Instruction[] = [];
  if (v.clearance) out.push(v.clearance.taxi);
  for (const c of v.crossings) out.push({ type: 'cross', runways: c.runways, at: c.at });
  if (v.holdPosition) out.push({ type: 'hold-position' });
  const h = v.advisories.handoff;
  if (h) out.push({ type: 'handoff', mode: h.mode, facility: h.facility, frequency: h.frequency });
  return out;
}

/** One instruction in console syntax, without the callsign `toTerse` leads with. Also the strips' (3A.6). */
export function terse(callsign: string, i: Instruction): string {
  const line = toTerse({ type: 'transmission', callsign, instructions: [i] });
  const lead = `${callsign} `;
  if (!line.startsWith(lead)) throw new Error(`toTerse didn't lead with "${lead}": ${line}`);
  return line.slice(lead.length);
}

// ---- waiting --------------------------------------------------------------------------------

/** m:ss. Also the strips' (review-fixes 1.3). */
export function clock(ticks: number): string {
  const s = Math.max(0, Math.floor(ticks / TICK_HZ));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** One line per reason (waiting.ts `WaitReason`), as of `tick`. */
function waitText(w: Waiting, tick: number): string {
  switch (w.kind) {
    case 'tug': return w.phase === 'coming' ? `waiting for its tug, here in ${clock(w.dueTick - tick)}` : 'under tow, waiting for the way behind it to clear';
    case 'hold-position': return 'holding position: say "continue" to move';
    case 'traffic': return w.crossing ? `holding for ${w.behind}'s crossing` : `stopped behind ${w.behind}`;
    case 'crossing': {
      const rw = `runway ${w.runways.join(', ')}`;
      if (w.state === 'not-requested') return `at the hold line for ${rw}, no crossing requested (R asks tower)`;
      if (w.state === 'unused') return `at the hold line for ${rw} (not in use): say "cross"`;
      if (w.state === 'approved') return `tower approved crossing ${rw}: say "cross"`;
      if (w.state === 'requested') return `asked tower to cross ${rw}, no answer yet`;
      return `tower is holding its crossing of ${rw}${w.reason === null ? '' : `: ${w.reason}`}`;
    }
    case 'hold-short': return `holding short of ${w.target.kind === 'runway' ? 'runway ' : ''}${w.target.name}, until you say "continue"`;
    case 'departure-queue': return `awaiting takeoff slot, runway ${w.runwayEnd}${w.hold === null ? '' : `: ${holdText(w.hold)}`}`;
    case 'gate': return `awaiting gate assignment${w.terminal === null ? '' : ` at ${w.terminal}`}`;
    case 'taxi-in': return `handed to ramp, gate ${w.gate}: waiting for ramp to take it in`;
    case 'handoff': return `awaiting handoff to ${w.facility}`;
    case 'instructions': return 'awaiting instructions';
    case 'ground-stop': return `held at the gate: ground stop ${w.destination}`;
    case 'gate-hold': return `held at the gate: departures backed up${w.cause === 'player' ? ' (your congestion)' : ''}`;
    default: return w satisfies never;
  }
}

function holdText(h: DepartureHold): string {
  switch (h.kind) {
    case 'behind': return `behind ${h.callsign} in the queue`;
    case 'beat': return 'tower has just taken it';
    case 'runway-occupied': return `${h.callsign} on the runway`;
    case 'too-close-ahead': return `${h.callsign} departed just ahead`;
    case 'crossing-approved': return 'a crossing is approved over the runway';
    case 'crossing-waiting': return "a held crossing's turn comes first";
    case 'spacing': return 'departure or wake spacing behind the last roll';
    case 'arrival': return `arrival ${h.callsign} on final`;
    case 'rolling': return 'lined up, about to roll';
    case 'release': return 'waiting for its release window';
    case 'ground-stop': return `ground stop ${h.destination}`;
    default: return h satisfies never;
  }
}

// ---- the panel's cards ----------------------------------------------------------------------

export interface PanelCard extends Card {
  /** The aircraft's selection colour, for the card's left edge. */
  color: string;
}

/** A card for each selected aircraft, in selection order. Throws for a callsign the sim no longer has (the caller prunes first). */
export function cardsOf(sim: Sim, selection: Selection): PanelCard[] {
  return selection.map((s) => {
    const view = getAircraft(sim, s.callsign);
    const waiting = waitingOf(sim, s.callsign);
    const card = cardLines(view, waiting, { index: sim.index, tick: sim.world.tick });
    const warning = gateWarning(sim, view, waiting);
    return { color: s.color, header: card.header, lines: warning === null ? card.lines : [...card.lines, warning] };
  });
}

/**
 * For an arrival not yet given a gate: a line when no entrance serving its terminal has a gate it
 * could be given now (playtest P.7; Q: "i should know this before i start routing the aircraft
 * over"). Not once it's waiting at an entrance: its waiting line says so then.
 */
function gateWarning(sim: Sim, view: AircraftView, waiting: Waiting | null): string | null {
  if (view.role !== 'arrival' || view.terminal === null || waiting?.kind === 'gate') return null;
  const entrances = entrancesFor(sim, view.callsign);
  if (entrances.length === 0 || entrances.some((e) => e.gates.length > 0)) return null;
  return `no gate free at ${view.terminal} right now`;
}

/** Tower's exit priorities (P.19) as the panel's one line, e.g. "Tower exits · 31R: U2 C5 · 31L: PA"; null with none set. */
export function exitPrioritiesText(sim: Sim): string | null {
  const lists = exitPriorities(sim);
  if (lists.length === 0) return null;
  return ['Tower exits', ...lists.map((p) => `${p.runwayEnd}: ${p.exits.join(' ')}`)].join(' · ');
}
