// Pilots' mistakes (Phase 3 PLAN 3C.2; PRD §4.6): now and then a pilot hears a taxi wrong, reads it
// back wrong, and taxis what they read back until the player corrects them. apply.ts asks here as
// it applies a taxi; what it gets back is what `command-applied` carries, so the readback, the card
// and the route all follow.
//
// A mistake is one the pilot can fly: the same destination, by a route that resolves and isn't
// much longer. One that can't be isn't made, as the pilot would say "unable", which gives it away.
// Never a runway (Q, 2026-12-16: "too high context, it's mostly taxiways that will be messed up").
//
// A departure may also check in with the ATIS letter before the current one (ramp.ts `checkIn`).
//
// Its own generator (a seed mixed with MISTAKE_SEED_MIX), so its draws move no other; with no
// mistakes it makes none.

import type { AirportIndex } from '../airport/graph.ts';
import { previousLetter } from './atis.ts';
import type { RouteItem, Taxi } from './commands.ts';
import { createRng, nextFloat, type Rng } from './rng.ts';
import type { RoutePath, RouteStart } from './route.ts';
import type { MistakesState, Sim } from './world.ts';

/** Mixed into the session's seed for its generator. Any fixed value: it only has to differ from the others'. */
const MISTAKE_SEED_MIX = 0x3c2b1a09;
/** [Builder] The longest a wrong route may be, against the right one: a wrong turn onto a parallel, not a tour. */
const MAX_LONGER = 1.5;
/**
 * [Builder] Wrong taxiways tried before the pilot gets it right after all. Measured on the bot's 197
 * taxis at KJFK: 12 find one for 80%, 53 ms at the slowest; 24 for 87%, but 97 ms, long enough to see.
 */
const MAX_TRIES = 12;

/** A taxi the pilot could have heard, and how to tell it from the one said. */
export interface Hearing {
  /** Where both start. */
  start: RouteStart;
  /** The route of the taxi as said. */
  path: RoutePath;
  /** The route the aircraft would take for `heard`, or null if it can't. */
  route(heard: Taxi): RoutePath | null;
}

/** null with no mistakes (`chance` 0). */
export function initialMistakes(chance: number, seed: number): MistakesState | null {
  return chance === 0 ? null : { rng: createRng((seed ^ MISTAKE_SEED_MIX) | 0) };
}

/** The taxi as the pilot heard it, if they got it wrong; null if they got it right. */
export function mishear(sim: Sim, said: Taxi, hearing: Hearing): Taxi | null {
  const state = sim.world.mistakes;
  if (!mistaken(sim) || state === null) return null;
  // Any kind this taxi has, evenly; one that comes to nothing gives way to the next.
  const kinds = [
    () => wrongTaxiway(sim.index, state.rng, said, hearing),
    ...(said.via.some((item) => item.turn !== null) ? [() => wrongTurn(state.rng, said, hearing)] : []),
    ...(said.holdShort.some((target) => target.kind === 'taxiway') ? [() => missedHoldShort(state.rng, said, hearing)] : []),
  ];
  for (const kind of shuffled(state.rng, kinds)) {
    const heard = kind();
    if (heard) return heard;
  }
  return null;
}

/** The ATIS letter a pilot checks in with, when `current` is: now and then the one before. */
export function reportedLetter(sim: Sim, current: string): string {
  return mistaken(sim) ? previousLetter(current) : current;
}

/** Draws whether this one goes wrong; with no mistakes, no draw. */
function mistaken(sim: Sim): boolean {
  const state = sim.world.mistakes;
  return state !== null && nextFloat(state.rng) < sim.mistakes;
}

/** One taxiway of the route heard as another that joins the same neighbours. */
function wrongTaxiway(index: AirportIndex, rng: Rng, said: Taxi, hearing: Hearing): Taxi | null {
  // The taxiway it's on: the pilot knows that one.
  const { arrivedVia } = hearing.start;
  const on = arrivedVia === null ? undefined : index.edges.get(arrivedVia)?.name;
  const options = said.via.flatMap((item, i) => {
    const before = i === 0 ? on : said.via[i - 1]?.taxiway;
    const after = said.via[i + 1]?.taxiway;
    if (i === 0 && item.taxiway === on) return [];
    return joining(index, [before, after]).filter((name) => name !== item.taxiway && name !== before && name !== after).map((taxiway) => ({ i, taxiway }));
  });
  // Inside the route first: one that joins both neighbours is likelier to work than one at its end, and to be believed (B for A).
  const inside = ({ i }: { i: number }) => i < said.via.length - 1;
  const order = shuffled(rng, options);
  for (const { i, taxiway } of [...order.filter(inside), ...order.filter((o) => !inside(o))].slice(0, MAX_TRIES)) {
    // With the turn said, if there's one that way; else the pilot leaves it out.
    const turns = new Set([said.via[i]?.turn ?? null, null]);
    for (const turn of turns) {
      const heard = { ...said, via: said.via.map((item, k): RouteItem => (k === i ? { taxiway, turn } : item)) };
      if (differs(hearing, heard)) return heard;
    }
  }
  return null;
}

/** One of the turns said heard as the other way. */
function wrongTurn(rng: Rng, said: Taxi, hearing: Hearing): Taxi | null {
  for (const wrong of shuffled(rng, said.via.filter((item) => item.turn !== null))) {
    const via = said.via.map((item): RouteItem => (item === wrong ? { ...item, turn: item.turn === 'left' ? 'right' : 'left' } : item));
    const heard = { ...said, via };
    if (differs(hearing, heard)) return heard;
  }
  return null;
}

/**
 * One of its taxiway hold-shorts missed. Not a runway's: the pilot stops at a runway's hold line
 * whatever they heard (apply.ts), so nothing would come of it.
 */
function missedHoldShort(rng: Rng, said: Taxi, hearing: Hearing): Taxi | null {
  // One the route never meets changes nothing either.
  const applies = said.holdShort.filter((target, i) => target.kind === 'taxiway' && (hearing.path.clearanceHolds[i]?.at.length ?? 0) > 0);
  for (const missed of shuffled(rng, applies)) {
    const heard = { ...said, holdShort: said.holdShort.filter((target) => target !== missed) };
    if (hearing.route(heard)) return heard;
  }
  return null;
}

/**
 * The taxiways that meet every one of `names` somewhere; undefined ones don't count, and with none
 * given there are none. Ramp lanes and runways aren't taxiways.
 */
function joining(index: AirportIndex, names: readonly (string | undefined)[]): string[] {
  const meets = meetings(index);
  const [first, ...rest] = names.filter((n) => n !== undefined).map((n) => meets.get(n) ?? new Set<string>());
  return first === undefined ? [] : [...first].filter((name) => rest.every((set) => set.has(name)));
}

const MEETINGS = new WeakMap<AirportIndex, Map<string, Set<string>>>();

/** Which taxiways each taxiway or lane meets at a node, worked out once per airport. */
function meetings(index: AirportIndex): Map<string, Set<string>> {
  const known = MEETINGS.get(index);
  if (known) return known;
  const meets = new Map<string, Set<string>>();
  for (const edges of index.edgesAtNode.values()) {
    for (const a of edges) {
      if (a.name === undefined || a.closed) continue;
      for (const b of edges) {
        if (b.kind !== 'taxiway' || b.name === undefined || b.closed || b.name === a.name) continue;
        const set = meets.get(a.name) ?? new Set<string>();
        meets.set(a.name, set.add(b.name));
      }
    }
  }
  MEETINGS.set(index, meets);
  return meets;
}

/** `items` in a random order (Fisher–Yates). */
function shuffled<T>(rng: Rng, items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat(rng) * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

/** Whether `heard` takes another way that isn't much longer. */
function differs(hearing: Hearing, heard: Taxi): boolean {
  const route = hearing.route(heard);
  return route !== null && route.lengthM <= hearing.path.lengthM * MAX_LONGER && route.edges.join() !== hearing.path.edges.join();
}
