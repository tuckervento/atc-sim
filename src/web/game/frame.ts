// What an animation frame has to redo (review-fixes 1.6). The screen draws 60 times a second and
// the sim changes 10, or not at all while paused, so the page asks here before it works out the
// overlays and the status bar again, or has the map redraw. Pure: main.ts does the work.
//
// - `aircraft`: they may be drawn somewhere new: the sim changed, or the frame is elsewhere between
//   two ticks.
// - `overlays`: what the sim is asked about (exits, occupied segments, paths ahead, the status bar)
//   may have a new answer: the sim changed, or the selection did.
// - Neither: the frame asks for no redraw. Panning, zooming, resizing and the route being drawn ask
//   for their own (map-view.ts).
// - The sim changes by a command as well as by a tick: one given while paused shows at once. So the
//   test is the session's count of changes, not the sim's tick.

import type { Selection } from './selection.ts';

/** What a frame's drawing depends on, apart from the map's own view. */
export interface FrameState {
  /** session.ts `Session.changes`. */
  changes: number;
  /** How far the frame is between the last two ticks (session.ts `Session.alpha`). */
  alpha: number;
  selection: Selection;
}

export interface FrameWork {
  aircraft: boolean;
  overlays: boolean;
}

/** What to redo for a frame at `now`, when `last` is what was last drawn; null: nothing yet, so everything. */
export function frameWork(last: FrameState | null, now: FrameState): FrameWork {
  const changed = last === null || now.changes !== last.changes;
  return {
    aircraft: changed || now.alpha !== last.alpha,
    overlays: changed || now.selection !== last.selection,
  };
}
