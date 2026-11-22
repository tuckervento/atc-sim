// The microphone's AudioWorklet (Phase 2 PLAN, 2.6), ported from the spike's
// spikes/voice-loop/live/capture-worklet.js without its level meter. It runs in a 16 kHz
// AudioContext, so Chrome resamples the microphone to 16 kHz before it gets here. While on, it
// packs samples into PCM16 frames of 320 samples (20 ms) and posts each to the page, which
// sends it to the voice server. On "stop" it pads the last partial frame with silence to a full
// 20 ms, posts it, then posts "stopped".
//
// JavaScript, not TypeScript: it runs in the AudioWorkletGlobalScope, whose globals
// (AudioWorkletProcessor, registerProcessor) aren't in TypeScript's DOM lib. voice-setup.ts loads
// it with `new URL(..., import.meta.url)`, so it's left out of the build with voice.

const FRAME = 320; // 20 ms at 16 kHz

class Capture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = false;
    this.buf = new Int16Array(FRAME);
    this.n = 0;
    this.port.onmessage = (e) => {
      if (e.data === 'start') {
        this.on = true;
        this.n = 0;
      } else if (e.data === 'stop') {
        if (this.on && this.n > 0) {
          this.buf.fill(0, this.n);
          this.flush();
        }
        this.on = false;
        this.port.postMessage({ type: 'stopped' });
      }
    };
  }

  flush() {
    const out = this.buf.slice(0);
    this.port.postMessage({ type: 'chunk', pcm: out.buffer }, [out.buffer]);
    this.n = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch && this.on) {
      for (let i = 0; i < ch.length; i++) {
        const s = Math.max(-1, Math.min(1, ch[i]));
        this.buf[this.n++] = s < 0 ? s * 0x8000 : s * 0x7fff;
        if (this.n === FRAME) this.flush();
      }
    }
    return true;
  }
}

registerProcessor('capture', Capture);
