// A radio with no audio (3A.7; Q: the radio log without voice). The game's pilot lines go on the
// one frequency (radio.ts) as with voice, each holding it for about the time it would take to say,
// so the radio log reads, ordered and paced, as the frequency would sound. Used when there's no
// voice: the built page, and dev with no voice server.

import type { AudioSink, Clip, Clock, TimerId } from './radio.ts';

/** About how fast a pilot speaks on the radio ([Builder]: brisk, ~180 words a minute). */
export const READ_WORDS_PER_S = 3;
/** No line is shorter than this on the air. */
export const MIN_READ_MS = 1000;

/** A line's time on the air without audio: its words at READ_WORDS_PER_S, at least MIN_READ_MS. */
export function readingMs(clip: Clip): number {
  const words = clip.line.text.split(/\s+/).filter((w) => w !== '').length;
  return Math.max(MIN_READ_MS, (words / READ_WORDS_PER_S) * 1000);
}

/** An AudioSink that plays nothing: a clip ends `msFor(clip)` after it starts; stop cancels that. */
export function silentSink(clock: Clock, msFor: (clip: Clip) => number = readingMs): AudioSink {
  const clips = new Map<number, Clip>();
  const timers = new Map<number, TimerId>();
  return {
    load(clip) {
      clips.set(clip.id, clip);
    },
    play(clipId, ended) {
      const clip = clips.get(clipId);
      if (clip === undefined) throw new Error(`silent sink: play ${clipId}, which wasn't loaded`);
      timers.set(
        clipId,
        clock.setTimer(() => {
          timers.delete(clipId);
          ended();
        }, msFor(clip)),
      );
    },
    stop(clipId) {
      const timer = timers.get(clipId);
      if (timer === undefined) throw new Error(`silent sink: stop ${clipId}, which isn't playing`);
      clock.clearTimer(timer);
      timers.delete(clipId);
    },
    release(clipId) {
      clips.delete(clipId);
    },
  };
}
