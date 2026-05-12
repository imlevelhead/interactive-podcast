export function encodeWav(buffer: AudioBuffer, startSec: number, endSec: number): Blob {
  const sampleRate = buffer.sampleRate;
  const channels = Math.min(buffer.numberOfChannels, 1);
  const startFrame = Math.floor(startSec * sampleRate);
  const endFrame = Math.min(buffer.length, Math.floor(endSec * sampleRate));
  const length = endFrame - startFrame;
  if (length <= 0) throw new Error("empty selection");

  const data = buffer.getChannelData(0).subarray(startFrame, endFrame);

  const out = new ArrayBuffer(44 + length * 2);
  const view = new DataView(out);

  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, length * 2, true);

  let off = 44;
  for (let i = 0; i < length; i++) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    off += 2;
  }

  return new Blob([out], { type: "audio/wav" });
}

export function computePeaks(buffer: AudioBuffer, bins: number): number[] {
  const data = buffer.getChannelData(0);
  const size = Math.floor(data.length / bins);
  const peaks = new Array<number>(bins).fill(0);
  for (let i = 0; i < bins; i++) {
    let max = 0;
    const start = i * size;
    const end = Math.min(data.length, start + size);
    for (let j = start; j < end; j++) {
      const v = Math.abs(data[j]);
      if (v > max) max = v;
    }
    peaks[i] = max;
  }
  return peaks;
}
