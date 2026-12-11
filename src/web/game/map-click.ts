// What a click on the map does (main.ts `pick`), as a pure decision so it can be tested: select
// (the selection rules, selection.ts `click`), extend the route being drawn to a node, mark a node
// on it (Option-click), or nothing.

import type { NodeId } from '../../airport/types.ts';
import { click, type Selection } from './selection.ts';

export type MapClick =
  | { kind: 'select'; selection: Selection }
  | { kind: 'extend'; node: NodeId }
  | { kind: 'mark'; node: NodeId }
  | { kind: 'none' }
  /** Near no node while a route is drawn: it stays, and the player is told why nothing happened. */
  | { kind: 'missed'; message: string };

export interface MapClickInput {
  selection: Selection;
  /** A route is being drawn (for the primary). */
  drawing: boolean;
  /** The primary aircraft is on ground's frequency, or one a taxi takes back from tower (3B.3): only then do clicks route it. */
  primaryOnGround: boolean;
  /** The aircraft the click hit (hit.ts, as `pickable` allows), or null. */
  callsign: string | null;
  shift: boolean;
  alt: boolean;
  /** The taxi-graph node the click snaps to (route-draw.ts nearestNode), asked only when needed. */
  snap: () => NodeId | null;
}

/**
 * A click on an aircraft, a Shift-click, or any click without a primary on ground's frequency:
 * the selection rules. Otherwise, near a node: the route goes on to it (Option-click: marks it,
 * while one is drawn). Near none: deselect, unless a route is being drawn, which a miss keeps
 * (3A.12, Q's F1: playtest A's clicks on a highlighted gate, in a ramp or mid-taxiway threw the
 * route away; investigations/click-route-ramps.md). Esc still drops it.
 */
export function mapClick(input: MapClickInput): MapClick {
  if (input.callsign !== null || input.shift || !input.primaryOnGround) return { kind: 'select', selection: click(input.selection, input.callsign, input.shift) };
  const node = input.snap();
  if (node === null) return input.drawing ? { kind: 'missed', message: 'no taxiway there (Esc drops the route)' } : { kind: 'select', selection: click(input.selection, null, false) };
  if (input.alt) return input.drawing ? { kind: 'mark', node } : { kind: 'none' };
  return { kind: 'extend', node };
}
