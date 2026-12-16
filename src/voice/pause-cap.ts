// Pauses inside a line, shortened (3D.2). The voices put pauses of 250–600 ms in their own audio,
// some where the text has no comma ("three … one left"): the pacing probe, 2026-12-13
// (spikes/voice-loop/results/pacing/summary.txt). This cuts every run of quiet to at most the cap,
// as the audio streams: no look-ahead, so no delay. The quiet past the cap is dropped, near-silent
// samples, so the joins don't click.
//
// Quiet is a 10 ms window under QUIET_DBFS. Measured on the probe's 60 lines: 95% of the quiet
// windows are under -44 to -50 dBFS by voice, 95% of the speech above -34 to -44. A soft sound
// within a word can dip under it, but only a run longer than the cap is cut.

export const QUIET_DBFS = -45;
const QUIET_RMS = 10 ** (QUIET_DBFS / 20);
const WINDOW_MS = 10;

/** A cap for one line's audio: call it with each chunk in order; it returns the chunk, cut. */
export function pauseCap(capMs: number, rate: number): (chunk: Float32Array) => Float32Array<ArrayBuffer> {
  if (!(capMs > 0)) throw new Error(`pauseCap: a cap of ${capMs} ms; it must be more than 0`);
  const capSamples = Math.round((capMs * rate) / 1000);
  const win = Math.round((WINDOW_MS * rate) / 1000);
  /** Samples of quiet so far in the current run. */
  let quiet = 0;
  return (chunk) => {
    const keep: Array<[number, number]> = [];
    for (let off = 0; off < chunk.length; off += win) {
      const end = Math.min(off + win, chunk.length);
      let sum = 0;
      for (let i = off; i < end; i++) sum += (chunk[i] as number) ** 2;
      const isQuiet = Math.sqrt(sum / (end - off)) < QUIET_RMS;
      if (!isQuiet) {
        quiet = 0;
        keep.push([off, end]);
        continue;
      }
      const room = Math.max(0, capSamples - quiet);
      quiet += end - off;
      if (room > 0) keep.push([off, Math.min(end, off + room)]);
    }
    const out = new Float32Array(keep.reduce((n, [a, b]) => n + b - a, 0));
    let at = 0;
    for (const [a, b] of keep) {
      out.set(chunk.subarray(a, b), at);
      at += b - a;
    }
    return out;
  };
}
