// The pacing probe's analysis (3D.2; src/server/pacing-probe.ts): pure, so it's tested here, and
// the probe's recorded traces can be analysed again for free.
//
// - playTrace: the browser sink's scheduling (src/web/game/radio-audio.ts) run on a recorded
//   arrival trace, as for a readback on a clear frequency: the radio plays the line at once, before
//   any audio has come (time 0, the request). Each chunk starts where the last ends, or on arrival
//   if that's later: the difference is a gap, silence mid-line. With a prebuffer, nothing is
//   scheduled until that much audio is in hand, or the stream has ended.
// - silences: pauses inside the audio itself (the voice put them there), found by loudness.

/** A chunk of PCM: when it arrived, ms after the request, and how many samples. */
export interface Arrival {
  atMs: number;
  samples: number;
}

export interface TraceOptions {
  rate: number;
  /** The sink's margin for the first chunk (LEAD_S). */
  leadMs: number;
  /** Audio to have in hand before playing; 0 is today's sink. */
  prebufferMs: number;
}

export interface Played {
  /** The first sample's start, ms after the request. */
  firstAudioMs: number;
  gaps: number;
  gapMs: number;
  /** Each chunk's start, ms after the request: to write the line as it would have sounded. */
  starts: number[];
}

/** `endMs`: when the stream ended (the speak-end). Throws for an empty or unordered trace. */
export function playTrace(arrivals: readonly Arrival[], endMs: number, o: TraceOptions): Played {
  if (arrivals.length === 0) throw new Error('playTrace: a trace with no audio');
  arrivals.forEach((a, i) => {
    if (i > 0 && a.atMs < (arrivals[i - 1] as Arrival).atMs) throw new Error(`playTrace: chunk ${i} arrived out of order`);
  });
  const ms = (a: Arrival) => (a.samples / o.rate) * 1000;
  /** `nextAt`: where the next chunk is due; null while still buffering. */
  const st: { nextAt: number | null; firstAudioMs: number | null; gaps: number; gapMs: number } = { nextAt: o.prebufferMs <= 0 ? o.leadMs : null, firstAudioMs: null, gaps: 0, gapMs: 0 };
  const starts: number[] = [];
  const schedule = (a: Arrival, now: number, due: number) => {
    const at = Math.max(now, due);
    starts.push(at);
    if (st.firstAudioMs === null) st.firstAudioMs = at;
    else if (at > due) {
      st.gaps++;
      st.gapMs += at - due;
    }
    st.nextAt = at + ms(a);
  };
  const held: Arrival[] = [];
  let heldMs = 0;
  /** Starts playing at `now`: everything held, back to back. */
  const start = (now: number) => {
    st.nextAt = now + o.leadMs;
    for (const h of held) schedule(h, now, st.nextAt);
  };
  for (const a of arrivals) {
    if (st.nextAt !== null) {
      schedule(a, a.atMs, st.nextAt);
      continue;
    }
    held.push(a);
    heldMs += ms(a);
    if (heldMs >= o.prebufferMs) start(a.atMs);
  }
  if (st.nextAt === null) start(endMs);
  if (st.firstAudioMs === null) throw new Error('playTrace: nothing was scheduled');
  return { firstAudioMs: st.firstAudioMs, gaps: st.gaps, gapMs: st.gapMs, starts };
}

export interface Silence {
  startMs: number;
  endMs: number;
}

/**
 * Runs of quiet `minMs` or longer between sounds, by 10 ms windows: quiet is 35 dB or more under
 * the loudest window. The lead-in and the tail aren't counted.
 */
export function silences(pcm: Int16Array, rate: number, o: { minMs: number }): Silence[] {
  const win = Math.round(rate / 100);
  const rms: number[] = [];
  for (let off = 0; off + win <= pcm.length; off += win) {
    let sum = 0;
    for (let i = off; i < off + win; i++) sum += (pcm[i] as number) ** 2;
    rms.push(Math.sqrt(sum / win));
  }
  const floor = Math.max(...rms, 1) * 10 ** (-35 / 20);
  const loud = rms.map((r) => r >= floor);
  const first = loud.indexOf(true);
  const last = loud.lastIndexOf(true);
  const out: Silence[] = [];
  if (first < 0) return out;
  for (let i = first; i <= last; ) {
    if (loud[i]) {
      i++;
      continue;
    }
    const start = i;
    while (!loud[i]) i++;
    if ((i - start) * 10 >= o.minMs) out.push({ startMs: start * 10, endMs: i * 10 });
  }
  return out;
}
