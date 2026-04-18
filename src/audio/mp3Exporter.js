import lamejs from 'lamejs';
import { log } from '../ui/toast.js';

// Encode AudioBuffer → MP3 Blob
// Uses lamejs directly (no worker needed for moderate lengths)
export async function encodeMP3(audioBuffer, bitrate = 192, onProgress) {
  const sampleRate = audioBuffer.sampleRate;
  const numChannels = audioBuffer.numberOfChannels;
  const numSamples = audioBuffer.length;

  const leftChannel = audioBuffer.getChannelData(0);
  const rightChannel = numChannels > 1 ? audioBuffer.getChannelData(1) : leftChannel;

  onProgress?.(0.05);

  return new Promise((resolve, reject) => {
    try {
      const mp3encoder = new lamejs.Mp3Encoder(2, sampleRate, bitrate);
      const sampleBlockSize = 1152;
      const mp3Data = [];

      function floatToInt16(floatArr) {
        const out = new Int16Array(floatArr.length);
        for (let i = 0; i < floatArr.length; i++) {
          const s = Math.max(-1, Math.min(1, floatArr[i]));
          out[i] = s < 0 ? s * 32768 : s * 32767;
        }
        return out;
      }

      const leftInt16 = floatToInt16(leftChannel);
      const rightInt16 = floatToInt16(rightChannel);

      let processed = 0;
      const CHUNK = 50; // blocks per tick
      let blockStart = 0;

      function processChunk() {
        for (let c = 0; c < CHUNK; c++) {
          if (blockStart >= numSamples) {
            // Done encoding
            const finalBlock = mp3encoder.flush();
            if (finalBlock.length > 0) mp3Data.push(new Uint8Array(finalBlock));

            const totalLen = mp3Data.reduce((s, b) => s + b.length, 0);
            const result = new Uint8Array(totalLen);
            let offset = 0;
            for (const block of mp3Data) {
              result.set(block, offset);
              offset += block.length;
            }

            onProgress?.(1.0);
            resolve(new Blob([result], { type: 'audio/mpeg' }));
            return;
          }

          const left = leftInt16.subarray(blockStart, blockStart + sampleBlockSize);
          const right = rightInt16.subarray(blockStart, blockStart + sampleBlockSize);
          const encoded = mp3encoder.encodeBuffer(left, right);
          if (encoded.length > 0) mp3Data.push(new Uint8Array(encoded));
          blockStart += sampleBlockSize;
          processed += sampleBlockSize;
        }

        onProgress?.(Math.min(0.95, processed / numSamples));
        setTimeout(processChunk, 0); // yield to UI
      }

      processChunk();
    } catch (err) {
      log(`MP3 encoding error: ${err.message}`, 'error');
      reject(err);
    }
  });
}
