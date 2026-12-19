// The real-time scheduler: a fixed-step clock (PLAN 1.13). Each animation frame hands it the
// real time since the last frame; it says how many sim ticks to run now, and how far into the
// next tick the frame is, for drawing between the last two states. Pure: no timers.
//
// - Real time × speed accumulates; whole ticks are taken from it.
// - At most `maxTicksPerFrame` per frame. A backlog beyond that (a slow frame) is dropped, so the
//   sim slows down rather than spiralling into ever longer frames. The step says how many ticks
//   it dropped, as the player is told when the speed picked isn't the speed run.
// - A hidden tab gets no frames at all; the page pauses the session for it (main.ts).
// - Paused, time stops: no ticks, and the accumulator (so the drawn frame) stays where it was.

export interface ClockState {
  /** Sim seconds banked toward the next tick, in [0, tickS). */
  accumulatorS: number;
}

export interface ClockOptions {
  /** One sim tick, seconds (the sim's TICK_S). */
  tickS: number;
  maxTicksPerFrame: number;
}

export interface ClockControls {
  /** Sim seconds per real second, e.g. 1, 2 or 4. */
  speed: number;
  paused: boolean;
}

export interface ClockStep {
  state: ClockState;
  /** Ticks to run now. */
  ticks: number;
  /** Ticks that were due and won't be run: those past the cap. */
  dropped: number;
  /** How far the frame is between the state before the last tick and after it, in [0, 1). */
  alpha: number;
}

/** In ticks: banked time this close under a whole tick counts as the tick. */
const TICK_TOLERANCE = 1e-9;

export function initialClock(): ClockState {
  return { accumulatorS: 0 };
}

export function advanceClock(state: ClockState, realDtS: number, controls: ClockControls, options: ClockOptions): ClockStep {
  if (!(Number.isFinite(realDtS) && realDtS >= 0)) throw new Error(`real frame time must be finite and ≥ 0, got ${realDtS}`);
  if (controls.paused) return { state, ticks: 0, dropped: 0, alpha: state.accumulatorS / options.tickS };
  const banked = state.accumulatorS + realDtS * controls.speed;
  // The tolerance: frame times that add up to a whole tick (0.05 + 0.05) must give it, though
  // in floating point they sum to a hair under.
  const due = Math.floor(banked / options.tickS + TICK_TOLERANCE);
  // Whole ticks past the cap are dropped; the fraction of the next one is kept.
  const accumulatorS = Math.max(0, banked - due * options.tickS);
  const ticks = Math.min(due, options.maxTicksPerFrame);
  return { state: { accumulatorS }, ticks, dropped: due - ticks, alpha: accumulatorS / options.tickS };
}

/** The rate asked for and how the last second's frames kept to it, for saying when the game runs slower than the speed picked. */
export interface Pace {
  /** Sim seconds per real second asked for; null before the first frame. */
  rate: number | null;
  /** The last second's frames, oldest first: real seconds, and ticks dropped (`ClockStep.dropped`). */
  frames: ReadonlyArray<{ dtS: number; dropped: number }>;
}

/** No frames yet: at the start, and while paused. */
export const NO_PACE: Pace = { rate: null, frames: [] };

/** How far back the pace looks, real seconds. */
const PACE_WINDOW_S = 1;

/** `pace` with one more frame, run at `rate`. Frames the window no longer needs go; a new rate starts it again. */
export function notePace(pace: Pace, rate: number, frame: { dtS: number; dropped: number }): Pace {
  const frames = pace.rate === rate ? [...pace.frames, frame] : [frame];
  let covered = frames.reduce((sum, f) => sum + f.dtS, 0);
  let first = 0;
  // The oldest goes once those after it cover the window by themselves.
  for (let oldest = frames[first]; oldest !== undefined && covered - oldest.dtS >= PACE_WINDOW_S; oldest = frames[++first]) covered -= oldest.dtS;
  return { rate, frames: frames.slice(first) };
}

/**
 * Sim seconds run per real second over the pace's frames, or null with none. Worked out from the
 * ticks dropped, not the ticks run: at 1× a second holds 9 to 11 ticks by where its frames fall,
 * which is not the game running slow.
 */
export function achievedRate(pace: Pace, tickS: number): number | null {
  if (pace.rate === null) return null;
  let [realS, dropped] = [0, 0];
  for (const f of pace.frames) {
    realS += f.dtS;
    dropped += f.dropped;
  }
  return dropped === 0 ? pace.rate : pace.rate - (dropped * tickS) / realS;
}
