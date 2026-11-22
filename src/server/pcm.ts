// Splits a byte stream into whole 16-bit samples, carrying an odd byte over to the next chunk.
// Ported from spikes/voice-loop/live/tts.ts (Aligner): network chunks split samples anywhere.

export class Aligner {
  private carry: Uint8Array | null = null;
  private readonly out: (pcm: Uint8Array) => void;

  constructor(out: (pcm: Uint8Array) => void) {
    this.out = out;
  }

  push(chunk: Uint8Array): void {
    let buf = chunk;
    if (this.carry) {
      buf = new Uint8Array(this.carry.length + chunk.length);
      buf.set(this.carry);
      buf.set(chunk, this.carry.length);
      this.carry = null;
    }
    if (buf.length % 2 === 1) {
      this.carry = buf.slice(buf.length - 1);
      buf = buf.subarray(0, buf.length - 1);
    }
    if (buf.length > 0) this.out(buf);
  }
}
