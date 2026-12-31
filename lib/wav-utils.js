/**
 * Pure-JS WAV encoding, parsing, and linear resampling helpers.
 * Keeps audio processing 100% dependency-free across local dev and Cloud Run.
 */

/**
 * Wrap raw 16-bit signed little-endian mono PCM bytes in a RIFF/WAVE header.
 * @param {Buffer} pcmBuffer
 * @param {number} sampleRate
 * @param {number} [numChannels=1]
 * @returns {Buffer}
 */
export function pcmToWav(pcmBuffer, sampleRate = 24000, numChannels = 1) {
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * Parse a PCM RIFF/WAVE buffer into metadata + raw PCM data slice.
 * Supports 16-bit PCM WAV files (handles non-standard chunks before 'data').
 * @param {Buffer} wavBuffer
 * @returns {{ sampleRate: number, numChannels: number, bitsPerSample: number, pcm: Buffer, durationSec: number }}
 */
export function parseWav(wavBuffer) {
  if (!Buffer.isBuffer(wavBuffer) || wavBuffer.length < 44) {
    throw new Error('Invalid WAV buffer: too short.');
  }
  if (wavBuffer.toString('ascii', 0, 4) !== 'RIFF' || wavBuffer.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Unsupported audio container: expected RIFF/WAVE PCM.');
  }

  let offset = 12;
  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 16000;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= wavBuffer.length) {
    const chunkId = wavBuffer.toString('ascii', offset, offset + 4);
    const chunkSize = wavBuffer.readUInt32LE(offset + 4);
    const bodyStart = offset + 8;

    if (chunkId === 'fmt ') {
      audioFormat = wavBuffer.readUInt16LE(bodyStart);
      numChannels = wavBuffer.readUInt16LE(bodyStart + 2);
      sampleRate = wavBuffer.readUInt32LE(bodyStart + 4);
      bitsPerSample = wavBuffer.readUInt16LE(bodyStart + 14);
    } else if (chunkId === 'data') {
      dataStart = bodyStart;
      dataSize = Math.min(chunkSize, wavBuffer.length - bodyStart);
      break;
    }

    offset = bodyStart + chunkSize + (chunkSize % 2);
  }

  if (dataStart < 0 || dataSize <= 0) {
    throw new Error('Invalid WAV file: missing audio data chunk.');
  }
  if (audioFormat !== 1 || bitsPerSample !== 16) {
    throw new Error(`Unsupported WAV encoding (format=${audioFormat}, bits=${bitsPerSample}). Please use 16-bit PCM WAV.`);
  }

  const pcm = wavBuffer.subarray(dataStart, dataStart + dataSize);
  const bytesPerSecond = sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = bytesPerSecond > 0 ? pcm.length / bytesPerSecond : 0;

  return { sampleRate, numChannels, bitsPerSample, pcm, durationSec };
}

/**
 * Downmix to mono and linearly resample 16-bit PCM to targetSampleRate (e.g. 16000 Hz for Live Translate).
 * @param {Buffer} wavBuffer
 * @param {number} [targetRate=16000]
 * @returns {{ pcm16k: Buffer, durationSec: number }}
 */
export function wavToMonoPcm(wavBuffer, targetRate = 16000) {
  const { sampleRate, numChannels, pcm, durationSec } = parseWav(wavBuffer);
  const frameCount = Math.floor(pcm.length / (2 * numChannels));

  // Downmix to Float32 mono
  const mono = new Float32Array(frameCount);
  for (let i = 0; i < frameCount; i++) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      sum += pcm.readInt16LE((i * numChannels + ch) * 2) / 32768;
    }
    mono[i] = sum / numChannels;
  }

  if (sampleRate === targetRate) {
    const out = Buffer.alloc(frameCount * 2);
    for (let i = 0; i < frameCount; i++) {
      const clamped = Math.max(-1, Math.min(1, mono[i]));
      out.writeInt16LE(Math.round(clamped * 32767), i * 2);
    }
    return { pcm16k: out, durationSec };
  }

  const outLength = Math.max(1, Math.round((frameCount * targetRate) / sampleRate));
  const out = Buffer.alloc(outLength * 2);
  const ratio = sampleRate / targetRate;

  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = mono[Math.min(idx, frameCount - 1)] ?? 0;
    const s1 = mono[Math.min(idx + 1, frameCount - 1)] ?? s0;
    const sample = s0 + (s1 - s0) * frac;
    const clamped = Math.max(-1, Math.min(1, sample));
    out.writeInt16LE(Math.round(clamped * 32767), i * 2);
  }

  return { pcm16k: out, durationSec };
}

/**
 * Strip leading tiny/all-zero PCM chunks before saving TTS or Live Translate audio.
 * @param {Buffer[]} chunks
 * @returns {Buffer}
 */
export function concatNonEmptyPcm(chunks) {
  const filtered = [];
  let seenSignal = false;
  for (const chunk of chunks) {
    if (!chunk || chunk.length === 0) continue;
    if (!seenSignal) {
      let hasNonZero = false;
      for (let i = 0; i < chunk.length; i++) {
        if (chunk[i] !== 0) {
          hasNonZero = true;
          break;
        }
      }
      if (!hasNonZero && chunk.length <= 64) continue;
      seenSignal = hasNonZero;
    }
    filtered.push(chunk);
  }
  return Buffer.concat(filtered);
}
