import * as Tone from 'tone';
import { state } from '../state/store.js';

// Master FX chain: input → compressor → reverb → EQ → output
export class FxChain {
  constructor() {
    this.reverb = null;
    this.compressor = null;
    this.loCut = null;
    this.hiShelf = null;
    this.input = null;
    this.output = null;
    this._built = false;
  }

  build() {
    if (this._built) this.dispose();

    const fx = state.fx;

    // Compressor
    this.compressor = new Tone.Compressor({
      threshold: fx.compressor.threshold,
      ratio: fx.compressor.ratio,
      attack: 0.003,
      release: 0.25,
      knee: 6,
    });

    // Reverb
    this.reverb = new Tone.Reverb({
      decay: fx.reverb.decay,
      wet: fx.reverb.enabled ? fx.reverb.mix : 0,
    });

    // Lo-cut filter (high-pass)
    this.loCut = new Tone.Filter({
      type: 'highpass',
      frequency: fx.loCut.enabled ? fx.loCut.freq : 20,
      rolloff: -24,
    });

    // Hi-shelf EQ
    this.hiShelf = new Tone.Filter({
      type: 'highshelf',
      frequency: 8000,
      gain: fx.hiShelf.enabled ? fx.hiShelf.gain : 0,
    });

    // Master volume/limiter
    this.masterVolume = new Tone.Volume(0);
    this.limiter = new Tone.Limiter(-1);

    // Chain: input → compressor → loCut → hiShelf → reverb → limiter → destination
    this.compressor.chain(this.loCut, this.hiShelf, this.reverb, this.limiter, Tone.getDestination());

    this.input = this.compressor;
    this.output = Tone.getDestination();
    this._built = true;

    return this.input;
  }

  getInput() {
    return this._built ? this.input : Tone.getDestination();
  }

  updateReverb({ enabled, mix, decay }) {
    if (!this.reverb) return;
    this.reverb.wet.value = enabled ? mix : 0;
    if (Math.abs(this.reverb.decay - decay) > 0.1) {
      this.reverb.decay = decay;
    }
  }

  updateCompressor({ enabled, threshold, ratio }) {
    if (!this.compressor) return;
    if (enabled) {
      this.compressor.threshold.value = threshold;
      this.compressor.ratio.value = ratio;
    } else {
      this.compressor.threshold.value = 0;
      this.compressor.ratio.value = 1;
    }
  }

  updateLoCut({ enabled, freq }) {
    if (!this.loCut) return;
    this.loCut.frequency.value = enabled ? freq : 20;
  }

  updateHiShelf({ enabled, gain }) {
    if (!this.hiShelf) return;
    this.hiShelf.gain.value = enabled ? gain : 0;
  }

  dispose() {
    try {
      this.reverb?.dispose();
      this.compressor?.dispose();
      this.loCut?.dispose();
      this.hiShelf?.dispose();
      this.limiter?.dispose();
      this.masterVolume?.dispose();
    } catch (e) { /* ignore */ }
    this._built = false;
  }
}

export const fxChain = new FxChain();
