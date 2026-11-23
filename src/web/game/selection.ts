// The player's selection (PLAN P.2): several aircraft, each in its own color. Pure and immutable.

import { SELECTION_PALETTE } from '../map/style.ts';

export interface Selected {
  callsign: string;
  color: string;
  /** When the color was given out: a count, up by one each time, so later is larger. */
  since: number;
}

/** In the order the aircraft were selected: the last is the most recently clicked. */
export type Selection = readonly Selected[];

export const emptySelection: Selection = [];

/** The most recently clicked aircraft still selected, or null for none. */
export function primary(sel: Selection): string | null {
  return sel.length === 0 ? null : sel[sel.length - 1]!.callsign;
}

export function clear(_sel: Selection): Selection {
  return emptySelection;
}

/** Drops the aircraft not in `present` (they left the sim). The same selection back when none did. */
export function prune(sel: Selection, present: ReadonlySet<string>): Selection {
  const kept = sel.filter((s) => present.has(s.callsign));
  return kept.length === sel.length ? sel : kept;
}

/**
 * The color for a new selection: the first palette color no selected aircraft holds. With every
 * color held, the one given out longest ago (so it is shared for the time being).
 */
function nextColor(sel: Selection): Pick<Selected, 'color' | 'since'> {
  const since = sel.reduce((n, s) => Math.max(n, s.since + 1), 0);
  const free = SELECTION_PALETTE.find((c) => !sel.some((s) => s.color === c));
  if (free !== undefined) return { color: free, since };
  const lastGiven = (c: string) => Math.max(...sel.filter((s) => s.color === c).map((s) => s.since));
  const oldest = SELECTION_PALETTE.reduce((a, b) => (lastGiven(b) < lastGiven(a) ? b : a));
  return { color: oldest, since };
}

/**
 * A click on the map: `callsign` is the aircraft under it, null for none. A click on nothing
 * clears; a plain click on an aircraft selects just it; Shift+click adds or removes it.
 */
export function click(sel: Selection, callsign: string | null, shift: boolean): Selection {
  if (callsign === null) return emptySelection;
  const held = sel.find((s) => s.callsign === callsign);
  if (!shift) return [held ?? { callsign, ...nextColor(emptySelection) }];
  if (held) return sel.filter((s) => s !== held);
  return [...sel, { callsign, ...nextColor(sel) }];
}

/** Each selected aircraft's color, for the map. */
export function colorsOf(sel: Selection): ReadonlyMap<string, string> {
  return new Map(sel.map((s) => [s.callsign, s.color]));
}
