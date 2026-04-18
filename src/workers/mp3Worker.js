// Web Worker: MP3 encoding using lamejs

import lamejs from 'lamejs';

self.onmessage = async (e) => {
  const { leftChannel, rightChannel, sampleRate, bitrate, numSamples } = e.data;

  try {
    const mp3encoder = new lamejs.Mp3Encoder(2, sampleRate, bitrate);
    const sampleBlockSize = 1152;
    const mp3Data = [];

    // Convert Float32 to Int16
    function floatToInt16(floatArr) {
      const int16 = new Int16Array(floatArr.length);
      for (let i = 0; i < floatArr.length; i++) {
        const s = Math.max(-1, Math.min(1, floatArr[i]));
        int16[i] = s < 0 ? s * 32768 : s * 32767;
      }
      return int16;
    }

    const leftInt16 = floatToInt16(leftChannel);
    const rightInt16 = floatToInt16(rightChannel);

    let processed = 0;
    for (let i = 0; i < numSamples; i += sampleBlockSize) {
      const left = leftInt16.subarray(i, i + sampleBlockSize);
      const right = rightInt16.subarray(i, i + sampleBlockSize);
      const encoded = mp3encoder.encodeBuffer(left, right);
      if (encoded.length > 0) mp3Data.push(encoded);

      processed += sampleBlockSize;
      if (processed % (sampleBlockSize * 100) === 0) {
        self.postMessage({ type: 'progress', value: Math.min(0.95, processed / numSamples) });
      }
    }

    const finalBlock = mp3encoder.flush();
    if (finalBlock.length > 0) mp3Data.push(finalBlock);

    // Combine all blocks
    const totalLen = mp3Data.reduce((s, b) => s + b.length, 0);
    const result = new Uint8Array(totalLen);
    let offset = 0;
    for (const block of mp3Data) {
      result.set(block, offset);
      offset += block.length;
    }

    self.postMessage({ type: 'done', buffer: result.buffer }, [result.buffer]);
  } catch (err) {
    self.postMessage({ type: 'error', message: err.message });
  }
};
