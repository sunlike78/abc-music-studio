import * as Tone from 'tone';
import { state } from '../state/store.js';
import { soundfontManager, SoundFontManager } from './soundfontManager.js';
import { clamp } from '../utils/midiUtils.js';
import { log } from '../ui/toast.js';

// Render all tracks to an AudioBuffer offline
export async function renderOffline(tracks, totalDuration, bpm, onProgress) {
  if (!tracks || tracks.length === 0) throw new Error('No tracks to render');
  if (totalDuration <= 0) throw new Error('Invalid duration');

  const sampleRate = 44100;
  const numChannels = 2;
  const durationWithTail = totalDuration + 3.0; // reverb tail

  onProgress?.(0.02);

  // Build a fresh offline context
  const offlineCtx = new OfflineAudioContext(numChannels, Math.ceil(sampleRate * durationWithTail), sampleRate);

  // Build FX chain in offline context
  const compressor = offlineCtx.createDynamicsCompressor();
  compressor.threshold.value = state.fx.compressor.enabled ? state.fx.compressor.threshold : 0;
  compressor.ratio.value = state.fx.compressor.enabled ? state.fx.compressor.ratio : 1;
  compressor.attack.value = 0.003;
  compressor.release.value = 0.25;

  // Reverb via convolver
  let convolver = null;
  if (state.fx.reverb.enabled) {
    convolver = offlineCtx.createConvolver();
    const reverbBuffer = await buildReverbIR(offlineCtx, state.fx.reverb.decay);
    convolver.buffer = reverbBuffer;
  }

  const hiShelf = offlineCtx.createBiquadFilter();
  hiShelf.type = 'highshelf';
  hiShelf.frequency.value = 8000;
  hiShelf.gain.value = state.fx.hiShelf.enabled ? state.fx.hiShelf.gain : 0;

  const loCut = offlineCtx.createBiquadFilter();
  loCut.type = 'highpass';
  loCut.frequency.value = state.fx.loCut.enabled ? state.fx.loCut.freq : 20;
  loCut.Q.value = 0.707;

  const masterGain = offlineCtx.createGain();
  masterGain.gain.value = state.masterVolume;

  // Connect chain
  if (convolver) {
    const dryGain = offlineCtx.createGain();
    const wetGain = offlineCtx.createGain();
    dryGain.gain.value = 1 - state.fx.reverb.mix;
    wetGain.gain.value = state.fx.reverb.mix;

    compressor.connect(dryGain);
    compressor.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(loCut);
    wetGain.connect(loCut);
  } else {
    compressor.connect(loCut);
  }
  loCut.connect(hiShelf);
  hiShelf.connect(masterGain);
  masterGain.connect(offlineCtx.destination);

  onProgress?.(0.1);

  // Build a local SoundFontManager for offline (always synth mode for reliability)
  const offlineSFM = new SoundFontManager('synth');
  offlineSFM.setDestination(null); // will connect manually

  const hasSolo = tracks.some(t => t.solo);
  const globalTranspose = state.transpose;
  const humanize = state.humanize;

  let eventsScheduled = 0;

  for (const track of tracks) {
    if (track.mute) continue;
    if (hasSolo && !track.solo) continue;

    const inst = await offlineSFM.getInstrument(track.program, track.isDrum);
    const trackTranspose = (track.octaveShift * 12) + track.transpose + globalTranspose;
    const trackVol = track.volume;

    for (const ev of track.events) {
      const noteNum = clamp(ev.noteNumber + trackTranspose, 0, 127);
      const vel = clamp(
        humanize.enabled
          ? ev.velocity + (Math.random() * 2 - 1) * humanize.velocity
          : ev.velocity,
        1, 127
      );
      const timingJitter = humanize.enabled
        ? (Math.random() * 2 - 1) * (humanize.timingMs / 1000)
        : 0;
      const startTime = Math.max(0, ev.startTime + timingJitter);
      const duration = Math.max(0.01, ev.duration);
      const freq = 440 * Math.pow(2, (noteNum - 69) / 12);
      const velGain = (vel / 127) * trackVol;

      scheduleOfflineNote(offlineCtx, compressor, freq, startTime, duration, velGain, track.program, track.isDrum);
      eventsScheduled++;
    }
  }

  onProgress?.(0.3);
  log(`Offline render: scheduling ${eventsScheduled} events`, 'info');

  // Render
  const renderedBuffer = await offlineCtx.startRendering();
  onProgress?.(1.0);

  return renderedBuffer;
}

function scheduleOfflineNote(ctx, destination, freq, startTime, duration, gain, program, isDrum) {
  const g = ctx.createGain();
  g.gain.value = gain * 0.4;

  let source;

  if (isDrum) {
    // White noise burst for drums
    const bufLen = Math.ceil(ctx.sampleRate * Math.min(duration, 0.5));
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1);
    }
    source = ctx.createBufferSource();
    source.buffer = buf;

    // Filter for drum character
    const filt = ctx.createBiquadFilter();
    const isKick = freq < 80;
    filt.type = isKick ? 'lowpass' : 'bandpass';
    filt.frequency.value = isKick ? 200 : 2000;
    filt.Q.value = isKick ? 1 : 5;
    source.connect(filt);
    filt.connect(g);
  } else {
    // Oscillator-based note
    source = ctx.createOscillator();
    source.frequency.value = freq;

    // Waveform by program
    if (program >= 32 && program <= 39) source.type = 'sawtooth';
    else if (program >= 40 && program <= 55) source.type = 'triangle';
    else if (program >= 80 && program <= 95) source.type = 'sawtooth';
    else source.type = 'triangle';

    // Add slight detuned oscillator for richness
    const osc2 = ctx.createOscillator();
    osc2.frequency.value = freq * 1.002;
    osc2.type = source.type;
    const g2 = ctx.createGain();
    g2.gain.value = 0.3;
    osc2.connect(g2);
    g2.connect(g);
    osc2.start(startTime);
    osc2.stop(startTime + duration + 0.3);

    source.connect(g);
  }

  // Envelope
  const attack = isDrum ? 0.001 : (program >= 40 && program <= 55 ? 0.05 : 0.005);
  const release = isDrum ? 0.1 : 0.15;

  g.gain.setValueAtTime(0.001, startTime);
  g.gain.linearRampToValueAtTime(gain * 0.4, startTime + attack);
  g.gain.setValueAtTime(gain * 0.4, startTime + duration - release);
  g.gain.linearRampToValueAtTime(0.001, startTime + duration + (isDrum ? 0.05 : release));

  g.connect(destination);
  source.start(startTime);
  source.stop(startTime + duration + (isDrum ? 0.1 : 0.3));
}

// Build a simple synthetic reverb IR
async function buildReverbIR(ctx, decaySeconds) {
  const len = Math.ceil(ctx.sampleRate * decaySeconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    }
  }
  return ir;
}
