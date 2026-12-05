// The bench's WAV reader (radio-fx PLAN, R.2): the clips in spikes/voice-loop/samples are the
// voices' own audio as the game gets it, PCM16LE mono at 24 kHz, wrapped in a RIFF header.
// Anything else is refused with the reason, rather than played wrong.

export interface Wav {
  sampleRate: number;
  /** In [-1, 1). */
  samples: Float32Array<ArrayBuffer>;
}

const tag = (view: DataView, at: number) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

export function parseWav(bytes: Uint8Array): Wav {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 12 || tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') throw new Error('wav: not a RIFF/WAVE file');
  let sampleRate: number | null = null;
  let at = 12;
  while (at + 8 <= bytes.byteLength) {
    const id = tag(view, at);
    const size = view.getUint32(at + 4, true);
    const body = at + 8;
    if (body + size > bytes.byteLength) throw new Error(`wav: the ${JSON.stringify(id)} chunk runs past the end of the file`);
    if (id === 'fmt ') {
      const format = view.getUint16(body, true);
      const channels = view.getUint16(body + 2, true);
      const bits = view.getUint16(body + 14, true);
      if (format !== 1) throw new Error(`wav: format ${format} isn't PCM (1)`);
      if (channels !== 1) throw new Error(`wav: ${channels} channels; the bench plays mono only`);
      if (bits !== 16) throw new Error(`wav: ${bits}-bit samples; the bench plays 16-bit only`);
      sampleRate = view.getUint32(body + 4, true);
    } else if (id === 'data') {
      if (sampleRate === null) throw new Error('wav: data before fmt');
      if (size % 2 !== 0) throw new Error(`wav: ${size} data bytes aren't whole 16-bit samples`);
      const samples = new Float32Array(size / 2);
      for (let i = 0; i < samples.length; i++) samples[i] = view.getInt16(body + i * 2, true) / 0x8000;
      return { sampleRate, samples };
    }
    at = body + size + (size % 2); // chunks are padded to even lengths
  }
  throw new Error('wav: no data chunk');
}
