import * as Tone from 'tone';
import { state, setState } from '../state/store.js';
import { soundfontManager } from './soundfontManager.js';
import { fxChain } from './fxChain.js';
import { log, toast } from '../ui/toast.js';
import { clamp } from '../utils/midiUtils.js';

export class PlaybackEngine {
  constructor() {
    this._parts = [];
    this._scheduledEvents = [];
    this._initialized = false;
    this._instrumentCache = new Map();
    this._totalDuration = 0;
    this._startOffset = 0;
  }

  async init() {
    if (this._initialized) return;
    try {
      await Tone.start();
      // Build FX chain and set soundfont destination
      const fxInput = fxChain.build();
      soundfontManager.setDestination(fxInput);
      Tone.getTransport().bpm.value = state.bpm;
      this._initialized = true;
      log('Audio engine initialized', 'info');
    } catch (e) {
      log(`Audio init error: ${e.message}`, 'error');
      throw e;
    }
  }

  async prepareInstruments(tracks) {
    const needed = new Set();
    for (const track of tracks) {
      const key = track.isDrum ? 'drums' : `p${track.program}`;
      needed.add({ key, program: track.program, isDrum: track.isDrum });
    }

    const promises = [];
    for (const { key, program, isDrum } of needed) {
      if (!this._instrumentCache.has(key)) {
        promises.push(
          soundfontManager.getInstrument(program, isDrum).then(inst => {
            this._instrumentCache.set(key, inst);
          })
        );
      }
    }
    if (promises.length) {
      await Promise.allSettled(promises);
    }
  }

  async load(tracks, bpm, totalDuration) {
    this._totalDuration = totalDuration;
    Tone.getTransport().bpm.value = bpm * state.speedMultiplier;
    await this.prepareInstruments(tracks);
    this._buildParts(tracks);
  }

  _buildParts(tracks) {
    // Clear previous
    this._clearParts();

    const transport = Tone.getTransport();
    const humanize = state.humanize;
    const globalTranspose = state.transpose;
    const masterVol = state.masterVolume;

    // Find solo tracks
    const hasSolo = tracks.some(t => t.solo);

    for (const track of tracks) {
      if (track.mute) continue;
      if (hasSolo && !track.solo) continue;

      const key = track.isDrum ? 'drums' : `p${track.program}`;
      const instrument = this._instrumentCache.get(key);
      if (!instrument) continue;

      const trackVol = track.volume * masterVol;
      const trackTranspose = (track.octaveShift * 12) + track.transpose + globalTranspose;

      for (const ev of track.events) {
        const noteNum = clamp(ev.noteNumber + trackTranspose, 0, 127);
        const vel = clamp(
          humanize.enabled
            ? ev.velocity + (Math.random() * 2 - 1) * humanize.velocity
            : ev.velocity,
          1, 127
        );
        const velScaled = Math.round(vel * trackVol);
        const timingJitter = humanize.enabled
          ? (Math.random() * 2 - 1) * (humanize.timingMs / 1000)
          : 0;
        const startTime = Math.max(0, ev.startTime + timingJitter);
        const duration = Math.max(0.01, ev.duration);

        const id = transport.schedule((time) => {
          instrument.play(noteNum, duration, velScaled, time);
        }, startTime);

        this._scheduledEvents.push(id);
      }
    }
  }

  _clearParts() {
    const transport = Tone.getTransport();
    for (const id of this._scheduledEvents) {
      try { transport.clear(id); } catch (e) { /* */ }
    }
    this._scheduledEvents = [];
    for (const part of this._parts) {
      try { part.dispose(); } catch (e) { /* */ }
    }
    this._parts = [];
  }

  async play() {
    if (!this._initialized) await this.init();
    const transport = Tone.getTransport();

    if (state.isPaused) {
      transport.start();
      setState({ isPlaying: true, isPaused: false });
      return;
    }

    transport.stop();
    transport.position = 0;
    transport.start();
    setState({ isPlaying: true, isPaused: false });

    // Schedule stop at end
    if (this._totalDuration > 0) {
      transport.schedule((time) => {
        if (!state.isLooping) {
          this.stop();
        } else {
          transport.stop();
          transport.start();
        }
      }, this._totalDuration + 0.5);
    }
  }

  pause() {
    const transport = Tone.getTransport();
    if (transport.state === 'started') {
      transport.pause();
      setState({ isPlaying: false, isPaused: true });
    }
  }

  stop() {
    const transport = Tone.getTransport();
    transport.stop();
    transport.position = 0;
    setState({ isPlaying: false, isPaused: false, currentTime: 0 });
  }

  seek(seconds) {
    const transport = Tone.getTransport();
    transport.seconds = Math.max(0, Math.min(seconds, this._totalDuration));
  }

  getCurrentTime() {
    return Tone.getTransport().seconds;
  }

  getTransportState() {
    return Tone.getTransport().state;
  }

  updateBPM(bpm) {
    Tone.getTransport().bpm.value = bpm * state.speedMultiplier;
  }

  updateMasterVolume(vol) {
    // Tone.getDestination().volume.value = Tone.gainToDb(vol);
  }

  dispose() {
    this._clearParts();
    this._instrumentCache.clear();
    try { Tone.getTransport().stop(); } catch (e) { /* */ }
  }
}

export const playbackEngine = new PlaybackEngine();
