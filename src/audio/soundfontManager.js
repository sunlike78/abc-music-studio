import * as Tone from 'tone';
import { log } from '../ui/toast.js';

// Maps GM program to musyngkite soundfont name
const GM_TO_SOUNDFONT = {
  0: 'acoustic_grand_piano', 1: 'bright_acoustic_piano',
  2: 'electric_grand_piano', 4: 'electric_piano_1', 5: 'electric_piano_2',
  6: 'harpsichord', 7: 'clavinet', 9: 'glockenspiel',
  11: 'vibraphone', 12: 'marimba', 14: 'tubular_bells',
  16: 'drawbar_organ', 17: 'percussive_organ', 19: 'church_organ',
  21: 'accordion', 24: 'acoustic_guitar_nylon', 25: 'acoustic_guitar_steel',
  27: 'electric_guitar_clean', 29: 'electric_guitar_muted',
  30: 'overdriven_guitar', 31: 'distortion_guitar',
  32: 'acoustic_bass', 33: 'electric_bass_finger',
  34: 'electric_bass_pick', 38: 'synth_bass_1', 39: 'synth_bass_2',
  40: 'violin', 41: 'viola', 42: 'cello',
  43: 'contrabass', 44: 'tremolo_strings', 45: 'pizzicato_strings',
  46: 'orchestral_harp', 48: 'string_ensemble_1', 49: 'string_ensemble_2',
  50: 'synth_strings_1', 52: 'choir_aahs', 53: 'voice_oohs',
  54: 'synth_voice', 56: 'trumpet', 57: 'trombone', 58: 'tuba',
  60: 'french_horn', 61: 'brass_section', 62: 'synth_brass_1',
  64: 'soprano_sax', 65: 'alto_sax', 66: 'tenor_sax',
  68: 'oboe', 71: 'clarinet', 73: 'flute', 74: 'recorder',
  80: 'lead_1_square', 81: 'lead_2_sawtooth',
  88: 'pad_1_new_age', 89: 'pad_2_warm', 90: 'pad_3_polysynth',
  104: 'sitar', 105: 'banjo',
};

// Sample note mapping for Tone.js Sampler.
// Keys are the musical note names Tone.js uses; values must match the
// filenames on the MusyngKite CDN, which uses FLAT notation (Eb, Gb, Ab, Bb, Db).
const BASE_NOTES = [
  'C2', 'D#2', 'F#2', 'A2',
  'C3', 'D#3', 'F#3', 'A3',
  'C4', 'D#4', 'F#4', 'A4',
  'C5', 'D#5', 'F#5', 'A5',
  'C6', 'D#6', 'F#6', 'A6',
];

// Sharp → flat filename mapping for MusyngKite.
const SHARP_TO_FLAT_FILE = {
  'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb',
};

function noteToMusyngFile(note) {
  // e.g. "D#4" → "Eb4", "C4" → "C4"
  const m = note.match(/^([A-G]#?)(\d+)$/);
  if (!m) return note;
  const [, pitch, oct] = m;
  return (SHARP_TO_FLAT_FILE[pitch] || pitch) + oct;
}

const SF_BASE_URL = 'https://gleitz.github.io/midi-js-soundfonts/MusyngKite/';

// Per-instrument Tone.js Sampler cache
const samplerCache = new Map();
const loadingPromises = new Map();

// Oscillator-based synth fallback cache per program
const synthCache = new Map();

export class SoundFontManager {
  constructor(mode = 'synth') {
    this.mode = mode; // 'synth' | 'soundfont'
    this.destination = null;
    this.loadedInstruments = new Set();
  }

  setDestination(node) {
    this.destination = node;
  }

  setMode(mode) {
    this.mode = mode;
  }

  // Get or build instrument. Returns { play(noteNumber, duration, velocity, time) }
  async getInstrument(program, isDrum = false) {
    const key = isDrum ? 'drums' : `p${program}`;

    if (this.mode === 'soundfont') {
      return this._getSampler(program, isDrum, key);
    }
    return this._getSynth(program, isDrum, key);
  }

  async _getSampler(program, isDrum, key) {
    if (samplerCache.has(key)) return samplerCache.get(key);
    if (loadingPromises.has(key)) return loadingPromises.get(key);

    const promise = this._buildSampler(program, isDrum, key);
    loadingPromises.set(key, promise);
    const result = await promise;
    loadingPromises.delete(key);
    return result;
  }

  async _buildSampler(program, isDrum, key) {
    const sfName = isDrum ? 'synth_drum' : (GM_TO_SOUNDFONT[program] || 'acoustic_grand_piano');
    const notes = isDrum
      ? ['C2','C3','D2','D3','E2','E3','F2','F3','G2','G3','A2','A3','B2','B3']
      : BASE_NOTES;

    // Build URL map. MusyngKite files use FLAT note names (Eb, Gb, Ab, Bb, Db)
    // and no instrument prefix in the filename (e.g. "Eb3.mp3", not
    // "bright_acoustic_piano-Ds3.mp3").
    const urls = {};
    for (const note of notes) {
      urls[note] = `${SF_BASE_URL}${sfName}-mp3/${noteToMusyngFile(note)}.mp3`;
    }

    try {
      const sampler = new Tone.Sampler({
        urls,
        // MusyngKite samples peak well below 0 dBFS; +9 dB lifts them to a
        // loudness comparable to the oscillator-based synth fallback.
        volume: 9,
        onload: () => {
          this.loadedInstruments.add(sfName);
          log(`Loaded: ${sfName}`, 'info');
        },
        onerror: (e) => {
          log(`Sampler load error for ${sfName}: ${e}`, 'warn');
        },
      });

      if (this.destination) sampler.connect(this.destination);
      else sampler.toDestination();

      samplerCache.set(key, this._wrapSampler(sampler));
      return samplerCache.get(key);
    } catch (e) {
      log(`Falling back to synth for program ${program}: ${e.message}`, 'warn');
      return this._getSynth(program, isDrum, key);
    }
  }

  _wrapSampler(sampler) {
    return {
      type: 'sampler',
      sampler,
      play(noteNumber, duration, velocity, time) {
        const freq = Tone.Frequency(noteNumber, 'midi').toNote();
        const vel = velocity / 127;
        try {
          sampler.triggerAttackRelease(freq, duration, time, vel);
        } catch (e) {
          // ignore note errors
        }
      },
      dispose() { sampler.dispose(); },
      connect(node) { sampler.connect(node); },
    };
  }

  _getSynth(program, isDrum, key) {
    if (synthCache.has(key)) return Promise.resolve(synthCache.get(key));

    const synth = isDrum
      ? this._buildDrumSynth()
      : this._buildMelodicSynth(program);

    synthCache.set(key, synth);
    return Promise.resolve(synth);
  }

  _buildMelodicSynth(program) {
    let synthInst;

    if (program >= 32 && program <= 39) {
      // Bass: fatter sound
      synthInst = new Tone.MonoSynth({
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.02, decay: 0.1, sustain: 0.8, release: 0.5 },
        filter: { type: 'lowpass', frequency: 800, rolloff: -24 },
        filterEnvelope: { attack: 0.01, decay: 0.2, sustain: 0.5, release: 0.5, baseFrequency: 200, octaves: 3 },
      });
    } else if (program >= 40 && program <= 51) {
      // Strings
      synthInst = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.3, decay: 0.2, sustain: 0.9, release: 1.5 },
      });
    } else if (program >= 52 && program <= 55) {
      // Choir / vocal
      synthInst = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sine' },
        envelope: { attack: 0.4, decay: 0.1, sustain: 0.95, release: 1.2 },
      });
    } else if (program >= 80 && program <= 95) {
      // Synth pads/leads
      synthInst = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.1, decay: 0.3, sustain: 0.7, release: 0.8 },
      });
    } else if (program >= 24 && program <= 31) {
      // Guitar
      synthInst = new Tone.PluckSynth({ attackNoise: 1, dampening: 4000, resonance: 0.98 });
    } else if (program >= 56 && program <= 67) {
      // Brass/reed
      synthInst = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'sawtooth' },
        envelope: { attack: 0.05, decay: 0.1, sustain: 0.8, release: 0.3 },
      });
    } else {
      // Default: piano-like
      synthInst = new Tone.PolySynth(Tone.Synth, {
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.005, decay: 0.3, sustain: 0.4, release: 0.8 },
      });
    }

    if (this.destination) synthInst.connect(this.destination);
    else synthInst.toDestination();

    const isPluck = synthInst instanceof Tone.PluckSynth;
    const isMono = synthInst instanceof Tone.MonoSynth;

    return {
      type: 'synth',
      synth: synthInst,
      play(noteNumber, duration, velocity, time) {
        const freq = Tone.Frequency(noteNumber, 'midi').toNote();
        const vel = velocity / 127;
        try {
          if (isPluck) {
            synthInst.triggerAttack(freq, time);
          } else if (isMono) {
            synthInst.triggerAttackRelease(freq, duration, time);
          } else {
            synthInst.triggerAttackRelease(freq, duration, time, vel);
          }
        } catch (e) { /* ignore */ }
      },
      dispose() { synthInst.dispose(); },
      connect(node) { synthInst.connect(node); },
    };
  }

  _buildDrumSynth() {
    // Simple drum kit using noise + membrane synths
    const kick = new Tone.MembraneSynth({ pitchDecay: 0.05, octaves: 6,
      envelope: { attack: 0.001, decay: 0.4, sustain: 0, release: 0.1 } });
    const snare = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.001, decay: 0.15, sustain: 0, release: 0.05 },
    });
    const hihat = new Tone.MetalSynth({
      frequency: 400, envelope: { attack: 0.001, decay: 0.1, release: 0.01 },
      harmonicity: 5.1, modulationIndex: 32, resonance: 4000, octaves: 1.5,
    });

    const dest = this.destination;
    if (dest) {
      kick.connect(dest); snare.connect(dest); hihat.connect(dest);
    } else {
      kick.toDestination(); snare.toDestination(); hihat.toDestination();
    }

    return {
      type: 'drumsynth',
      play(noteNumber, duration, velocity, time) {
        const vel = velocity / 127;
        try {
          if (noteNumber === 35 || noteNumber === 36) {
            kick.triggerAttackRelease('C1', '8n', time, vel);
          } else if (noteNumber === 38 || noteNumber === 40) {
            snare.triggerAttackRelease('16n', time, vel);
          } else if (noteNumber >= 42 && noteNumber <= 46) {
            hihat.triggerAttackRelease(noteNumber === 46 ? '8n' : '32n', time, vel);
          } else {
            // generic: use kick for others
            kick.triggerAttackRelease('C2', '16n', time, vel * 0.5);
          }
        } catch (e) { /* ignore */ }
      },
      dispose() { kick.dispose(); snare.dispose(); hihat.dispose(); },
      connect() {},
    };
  }

  getLoadedList() {
    return [...this.loadedInstruments];
  }

  disposeAll() {
    for (const inst of samplerCache.values()) inst.dispose();
    for (const inst of synthCache.values()) inst.dispose();
    samplerCache.clear();
    synthCache.clear();
    this.loadedInstruments.clear();
  }
}

export const soundfontManager = new SoundFontManager('synth');
