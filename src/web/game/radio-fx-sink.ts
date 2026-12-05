// The radio chain keyed by the radio's lines (radio-fx PLAN, R.4): wraps the audio sink so a
// line going on the air keys the chain up (hiss opens, key click) and its end keys it down with a
// squelch tail. A line cut by pause, or dropped while on the air, keys down with no tail.
//
// The Radio's timing doesn't change (Q, 2026-12-05): `ended` is passed on in the same call
// stack as the inner sink's, never held for the tail, which plays over the gap.

import type { AudioSink } from '../../voice/radio.ts';
import type { RadioFx } from './radio-fx.ts';

/** `now`: the audio context's current time, for the key events. */
export function withRadioFx(sink: AudioSink, fx: Pick<RadioFx, 'keyUp' | 'keyDown'>, now: () => number): AudioSink {
  /** The clip on the air, keying the chain. */
  let keyed: number | null = null;

  const unkey = () => {
    keyed = null;
    fx.keyDown(now(), { tail: false });
  };

  return {
    load(clip) {
      sink.load(clip);
    },
    play(clipId, ended) {
      if (keyed !== null) throw new Error(`radio fx: clip ${clipId} played while clip ${keyed} is on the air`);
      keyed = clipId;
      fx.keyUp(now());
      sink.play(clipId, () => {
        if (keyed === clipId) {
          keyed = null;
          fx.keyDown(now(), { tail: true });
        }
        ended();
      });
    },
    stop(clipId) {
      if (keyed === clipId) unkey();
      sink.stop(clipId);
    },
    release(clipId) {
      if (keyed === clipId) unkey();
      sink.release(clipId);
    },
  };
}
