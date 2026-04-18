import { encodeWav } from '../utils/fileUtils.js';

export async function exportWav(audioBuffer, bitDepth = 16, onProgress) {
  onProgress?.(0.1);
  const wavBytes = encodeWav(audioBuffer, bitDepth);
  onProgress?.(1.0);
  return new Blob([wavBytes], { type: 'audio/wav' });
}
