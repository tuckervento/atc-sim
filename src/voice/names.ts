// The names the radio needs from the airport: sim events carry ids (a hold line, a ramp entrance,
// a terminal) and commands carry destination names as the player gave them. These resolve them
// to the airport's own names, for lines.ts to say. Built from airport data, so no airport is
// named in code. Anything it can't resolve throws: the sim named something the airport lacks.
//
// Runways are named as tower names them (src/sim/tower.ts; src/web/game/session.ts's
// runwayNamer): the end in use in the default configuration, else the runway's first end. That
// rule is written a second time here, not shared yet.

import { configurationIdOf, holdingAreaNames } from '../airport/graph.ts';
import type { Airport, HoldingArea } from '../airport/types.ts';
import type { Destination } from '../sim/commands.ts';

/** A destination other than a runway or a clearance limit: the ones that have a display name. */
export type NamedPlace = Exclude<Destination, { kind: 'runway' | 'limit' }>;

export interface RadioNames {
  /** A runway by id ('13R/31L'), as tower says it: '31L'. */
  runway(runwayId: string): string;
  /** A runway hold line: the runways it protects, as tower says them, and the taxiway it's on. */
  holdLine(holdShortId: string): { runways: string[]; taxiway: string | null };
  /** A ramp entrance's name: "KG". */
  entrance(rampHandoffId: string): string;
  /** A terminal's display name: "Terminal 4". */
  terminal(terminalId: string): string;
  /**
   * A destination's display name ("Kilo pad", "South Hardstand", "Delta hangar", "Terminal 4"),
   * matched as the sim matches it; null for an unnamed one ("the pad", "the company hangar").
   */
  destination(place: NamedPlace): string | null;
}

const AREA_KIND: Readonly<Record<'pad' | 'penalty-box' | 'hardstand', HoldingArea['kind']>> = { pad: 'pad', 'penalty-box': 'penaltyBox', hardstand: 'hardstand' };

export function radioNames(airport: Airport): RadioNames {
  const configId = configurationIdOf(airport);
  const endsInUse = airport.configurations.find((c) => c.id === configId)?.runways.map((r) => r.end) ?? [];
  const runwaySaid = new Map(airport.runways.map((r) => [r.id, r.ends.find((e) => endsInUse.includes(e.designator))?.designator ?? r.ends[0]?.designator]));
  const edgeName = new Map(airport.edges.map((e) => [e.id, e.name ?? null]));
  const missing = (what: string): never => {
    throw new Error(`no ${what} at ${airport.id}`);
  };
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

  const runway = (id: string): string => runwaySaid.get(id) ?? missing(`runway ${id}`);

  return {
    runway,
    holdLine(id) {
      const hold = airport.holdShorts.find((h) => h.id === id) ?? missing(`hold line ${id}`);
      return {
        runways: hold.runways.map(runway),
        taxiway: edgeName.get(hold.towardEdge) ?? null,
      };
    },
    entrance(id) {
      return (airport.rampHandoffs.find((h) => h.id === id) ?? missing(`ramp entrance ${id}`)).name;
    },
    terminal(id) {
      return (airport.terminals.find((t) => t.id === id) ?? missing(`terminal ${id}`)).name;
    },
    destination(place) {
      const name = place.name;
      if (name === null) return null;
      switch (place.kind) {
        case 'ramp':
          return (airport.terminals.find((t) => same(t.id, name) || same(t.name, name)) ?? missing(`terminal "${name}"`)).name;
        case 'hangar':
          return (airport.hangars.find((h) => same(h.id, name) || same(h.name, name) || h.airlines.some((a) => same(a, name))) ?? missing(`hangar "${name}"`)).name;
        case 'pad':
        case 'penalty-box':
        case 'hardstand': {
          const kind = AREA_KIND[place.kind];
          const area = airport.holdingAreas.find((a) => a.kind === kind && holdingAreaNames(a).includes(name.toLowerCase()));
          return (area ?? missing(`${place.kind === 'penalty-box' ? 'penalty box' : place.kind} "${name}"`)).name;
        }
      }
    },
  };
}
