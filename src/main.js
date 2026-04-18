import * as Tone from 'tone';
import { state, setState } from './state/store.js';
import { DEFAULT_ABC, parseAbc, renderNotation, generateMidiBytes, extractTempo, extractTitle, extractComposer } from './audio/abcBridge.js';
import { parseMidiBytes, buildNormalizedTracks, buildExportMidi, calcDuration, countNotes } from './audio/midiBridge.js';
import { playbackEngine } from './audio/playbackEngine.js';
import { fxChain } from './audio/fxChain.js';
import { soundfontManager } from './audio/soundfontManager.js';
import { renderMixerPanel } from './ui/mixerPanel.js';
import { renderDiagnostics, updateStatusBar } from './ui/diagnosticsPanel.js';
import { toast, log, setGlobalStatus } from './ui/toast.js';
import { printNotationAsPdf } from './ui/printNotation.js';
import { downloadBlob, readFileAsArrayBuffer, readFileAsText, sanitizeFilename } from './utils/fileUtils.js';
import { formatTime } from './utils/midiUtils.js';
import { renderOffline } from './audio/offlineRenderer.js';
import { encodeMP3 } from './audio/mp3Exporter.js';
import { exportWav } from './audio/wavExporter.js';

// ─── INIT ─────────────────────────────────────────────────────
async function init() {
  setLoadingMsg('Loading libraries…');

  // Tabs
  setupTabs();
  // FX controls
  setupFxControls();
  // Transport
  setupTransport();
  // Source panel
  setupSourcePanel();
  // Export panel
  setupExportPanel();
  // Soundfont panel
  setupSoundFontPanel();
  // File inputs
  setupFileInputs();
  // Drag-and-drop
  setupDragDrop();
  // Project save/load
  setupProjectIO();

  // Load default ABC
  const editor = document.getElementById('abc-editor');
  editor.value = DEFAULT_ABC;
  updateCharCount();

  setLoadingMsg('Initialising audio engine…');

  // Init audio (deferred until user interaction)
  // We wait for first parse/play click to actually start AudioContext

  // Diagnostics
  renderDiagnostics();

  // Update statusbar periodically
  setInterval(() => {
    updateStatusBar();
    updateTimeDisplay();
  }, 250);

  // Hide loading overlay
  hideLoading();

  setGlobalStatus('Ready — load example or type ABC, then click Parse & Render');
  toast('ABC Music Studio ready. Load an example or paste ABC notation.', 'info', 3000);

  // Auto-parse after short delay
  setTimeout(() => parseAndRender(), 500);
}

// ─── PARSE & RENDER PIPELINE ──────────────────────────────────
async function parseAndRender() {
  const editor = document.getElementById('abc-editor');
  const source = editor.value.trim();
  if (!source) {
    setParseStatus('error', 'No ABC source');
    return;
  }

  setGlobalStatus('Parsing ABC…');
  setParseStatus('warn', 'Parsing…');

  // Parse
  const { tune, errors, voices } = parseAbc(source);
  setState({ abcSource: source, parsedAbc: tune });

  // Show errors
  const errPanel = document.getElementById('parse-errors');
  const parseErrors = errors.filter(e => !e.startsWith('Warning'));
  const warnings = errors.filter(e => e.startsWith('Warning'));

  if (parseErrors.length) {
    errPanel.style.display = 'block';
    errPanel.innerHTML = parseErrors.map(e => `<div>⚠ ${e}</div>`).join('');
  } else {
    errPanel.style.display = 'none';
  }

  // Extract tempo from tune
  const bpm = extractTempo(tune) || state.bpm;
  const title = extractTitle(tune);
  setState({ bpm, projectTitle: title });
  document.getElementById('param-bpm').value = bpm;

  // Render notation
  const container = document.getElementById('notation-container');
  container.innerHTML = '';
  renderNotation(source, container);

  if (container.querySelector('svg')) {
    setParseStatus('ok', `Parsed OK — ${voices.length} voice(s) — "${title}"`);
  } else if (!parseErrors.length) {
    setParseStatus('warn', 'Parsed, notation render partial');
  }

  setGlobalStatus('Generating MIDI…');

  // Generate MIDI bytes (pass parsed tune directly to skip re-parse)
  const midiBytes = generateMidiBytes(tune || source, { bpm });
  if (!midiBytes) {
    setParseStatus('error', 'MIDI generation failed');
    setGlobalStatus('MIDI generation failed');
    toast('MIDI generation failed. Check ABC syntax.', 'error');
    return;
  }
  setState({ midiBlob: midiBytes });

  // Parse MIDI into normalized structure
  const midiData = parseMidiBytes(midiBytes);
  if (!midiData) {
    setParseStatus('error', 'MIDI parsing failed');
    return;
  }
  setState({ midiData });

  const tracks = buildNormalizedTracks(midiData);

  // If no tracks from MIDI, create one from voices
  if (tracks.length === 0 && voices.length > 0) {
    toast('No MIDI tracks generated — using voice-based fallback track', 'warning');
    // Add a placeholder track
    tracks.push({
      id: 0, name: voices[0].name, channel: 0, program: 0,
      isDrum: false, mute: false, solo: false, volume: 0.8, pan: 0,
      octaveShift: 0, transpose: 0, color: voices[0].color, events: [],
      layerOf: null,
    });
  }

  setState({ tracks });

  const duration = calcDuration(tracks);
  const noteCount = countNotes(tracks);
  setState({ totalDuration: duration });

  // Update UI
  renderMixerPanel(tracks);
  updateSeekBar(0, duration);

  document.getElementById('status-notes').textContent = `Notes: ${noteCount}`;
  document.getElementById('status-duration').textContent = `Duration: ${formatTime(duration)}`;
  document.getElementById('track-count-badge').textContent = `${tracks.length} track(s)`;

  document.getElementById('time-total').textContent = formatTime(duration);
  document.getElementById('midi-status').textContent = `Generated — ${noteCount} notes, ${duration.toFixed(1)}s`;

  setGlobalStatus(`Ready — ${tracks.length} tracks, ${noteCount} notes, ${formatTime(duration)}`);
  setParseStatus('ok', `Ready — ${tracks.length} track(s), ${noteCount} notes`);

  // Load instruments for current mode
  await loadInstrumentsForTracks(tracks);

  // Load into playback engine
  try {
    await playbackEngine.load(tracks, bpm, duration);
    toast(`Loaded: ${tracks.length} tracks, ${noteCount} notes, ${formatTime(duration)}`, 'success');
  } catch (e) {
    toast(`Playback engine error: ${e.message}`, 'error');
  }
}

async function loadInstrumentsForTracks(tracks) {
  const needed = new Set();
  for (const t of tracks) needed.add(t.isDrum ? 'drums' : `p${t.program}`);
  log(`Loading ${needed.size} instrument(s) in ${state.activeSoundFont} mode`, 'info');
  // Instruments are loaded lazily in playbackEngine.prepareInstruments
}

// ─── TRANSPORT ────────────────────────────────────────────────
function setupTransport() {
  const btnPlay = document.getElementById('btn-play');
  const btnStop = document.getElementById('btn-stop');
  const btnLoop = document.getElementById('btn-loop');
  const seekBar = document.getElementById('seek-bar');
  const masterVol = document.getElementById('master-volume');
  const bpmInput = document.getElementById('param-bpm');
  const speedInput = document.getElementById('param-speed');
  const transposeInput = document.getElementById('param-transpose');
  const qualitySelect = document.getElementById('param-quality');
  const volVal = document.getElementById('vol-val');

  btnPlay.addEventListener('click', async () => {
    if (!state.parsedAbc) {
      toast('Parse ABC first', 'warning');
      return;
    }
    try {
      if (state.isPlaying) {
        playbackEngine.pause();
        btnPlay.textContent = '▶';
        btnPlay.classList.remove('active');
      } else {
        // Ensure audio context started
        await Tone.start();
        if (!playbackEngine._initialized) {
          await playbackEngine.init();
          const fxInput = fxChain.build();
          soundfontManager.setDestination(fxInput);
          soundfontManager.setMode(state.activeSoundFont);
          await playbackEngine.load(state.tracks, state.bpm, state.totalDuration);
        }
        await playbackEngine.play();
        btnPlay.textContent = '⏸';
        btnPlay.classList.add('active');
      }
    } catch (e) {
      toast(`Playback error: ${e.message}`, 'error');
    }
  });

  btnStop.addEventListener('click', () => {
    playbackEngine.stop();
    btnPlay.textContent = '▶';
    btnPlay.classList.remove('active');
  });

  btnLoop.addEventListener('click', () => {
    const newLoop = !state.isLooping;
    setState({ isLooping: newLoop });
    btnLoop.classList.toggle('active', newLoop);
  });

  seekBar.addEventListener('input', () => {
    const val = parseInt(seekBar.value) / 1000;
    const targetTime = val * state.totalDuration;
    playbackEngine.seek(targetTime);
  });

  masterVol.addEventListener('input', () => {
    const vol = parseInt(masterVol.value) / 100;
    setState({ masterVolume: vol });
    volVal.textContent = masterVol.value;
    try { Tone.getDestination().volume.value = Tone.gainToDb(vol); } catch (e) {}
  });

  bpmInput.addEventListener('change', () => {
    const bpm = Math.max(20, Math.min(300, parseInt(bpmInput.value) || 118));
    setState({ bpm });
    playbackEngine.updateBPM(bpm);
  });

  speedInput.addEventListener('change', () => {
    const speed = Math.max(0.25, Math.min(4, parseFloat(speedInput.value) || 1));
    setState({ speedMultiplier: speed });
    playbackEngine.updateBPM(state.bpm);
  });

  transposeInput.addEventListener('change', () => {
    const t = Math.max(-24, Math.min(24, parseInt(transposeInput.value) || 0));
    setState({ transpose: t });
  });

  qualitySelect.addEventListener('change', () => {
    setState({ quality: qualitySelect.value });
    log(`Quality set to ${qualitySelect.value}`, 'info');
  });
}

function updateTimeDisplay() {
  if (!state.isPlaying && !state.isPaused) return;
  const current = playbackEngine.getCurrentTime();
  setState({ currentTime: current });

  const cur = document.getElementById('time-current');
  const bar = document.getElementById('seek-bar');
  if (cur) cur.textContent = formatTime(current);
  if (bar && state.totalDuration > 0) {
    bar.value = Math.round((current / state.totalDuration) * 1000);
  }

  // Auto-stop UI update
  const btnPlay = document.getElementById('btn-play');
  if (!state.isPlaying && btnPlay) {
    btnPlay.textContent = '▶';
    btnPlay.classList.remove('active');
  }
}

function updateSeekBar(current, total) {
  const bar = document.getElementById('seek-bar');
  if (bar) { bar.value = 0; }
  const tot = document.getElementById('time-total');
  if (tot) tot.textContent = formatTime(total);
}

// ─── SOURCE PANEL ─────────────────────────────────────────────
function setupSourcePanel() {
  const editor = document.getElementById('abc-editor');
  const btnParse = document.getElementById('btn-parse');
  const btnExample = document.getElementById('btn-example');
  const btnClear = document.getElementById('btn-clear');
  const btnPrint = document.getElementById('btn-print-pdf');

  btnParse.addEventListener('click', parseAndRender);

  if (btnPrint) {
    btnPrint.addEventListener('click', () => {
      const container = document.getElementById('notation-container');
      const pageSize = document.getElementById('print-page-size')?.value || 'A4';
      const orientation = document.getElementById('print-orientation')?.value || 'portrait';
      printNotationAsPdf({
        container,
        title: state.projectTitle || 'Untitled',
        composer: extractComposer(state.parsedAbc),
        pageSize,
        orientation,
      });
    });
  }

  btnExample.addEventListener('click', () => {
    editor.value = DEFAULT_ABC;
    updateCharCount();
    parseAndRender();
  });

  btnClear.addEventListener('click', () => {
    editor.value = '';
    updateCharCount();
    document.getElementById('notation-container').innerHTML = `
      <div id="notation-placeholder">
        <div class="notation-big-icon">🎼</div>
        <div>Paste ABC notation and click <strong>Parse & Render</strong></div>
      </div>`;
    setParseStatus('', 'Not parsed');
  });

  editor.addEventListener('input', () => {
    updateCharCount();
    debouncedParse();
  });

  // Keyboard shortcut: Ctrl+Enter to parse
  editor.addEventListener('keydown', e => {
    if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      parseAndRender();
    }
  });
}

let parseDebounceTimer = null;
function debouncedParse() {
  clearTimeout(parseDebounceTimer);
  parseDebounceTimer = setTimeout(parseAndRender, 1500);
}

function updateCharCount() {
  const editor = document.getElementById('abc-editor');
  const el = document.getElementById('abc-chars');
  if (el && editor) el.textContent = `${editor.value.length} chars`;
}

function setParseStatus(dotClass, text) {
  const dot = document.getElementById('parse-dot');
  const status = document.getElementById('parse-status');
  if (dot) dot.className = `status-dot ${dotClass}`;
  if (status) status.textContent = text;
}

// ─── EXPORT PANEL ─────────────────────────────────────────────
function setupExportPanel() {
  document.getElementById('btn-export-midi').addEventListener('click', exportMidi);
  document.getElementById('btn-export-wav').addEventListener('click', exportWavHandler);
  document.getElementById('btn-export-mp3').addEventListener('click', exportMp3Handler);
  document.getElementById('btn-export-json').addEventListener('click', exportProjectJson);
}

function exportMidi() {
  if (!state.tracks || state.tracks.length === 0) {
    toast('No tracks to export. Parse ABC first.', 'warning');
    return;
  }
  try {
    const bytes = buildExportMidi(state.tracks, state.bpm, state.projectTitle);
    const blob = new Blob([bytes], { type: 'audio/midi' });
    const filename = `${sanitizeFilename(state.projectTitle)}.mid`;
    downloadBlob(blob, filename);
    toast(`MIDI exported: ${filename}`, 'success');
  } catch (e) {
    toast(`MIDI export error: ${e.message}`, 'error');
  }
}

async function exportWavHandler() {
  if (!state.tracks || state.tracks.length === 0) {
    toast('No tracks. Parse ABC first.', 'warning');
    return;
  }
  const wrap = document.getElementById('wav-progress-wrap');
  const fill = document.getElementById('wav-progress-fill');
  const status = document.getElementById('wav-status');
  const btn = document.getElementById('btn-export-wav');
  const bitDepth = parseInt(document.getElementById('wav-bitdepth').value);

  btn.disabled = true;
  wrap.style.display = 'block';
  status.textContent = 'Rendering offline…';
  setGlobalStatus('Rendering WAV offline…');

  try {
    const audioBuffer = await renderOffline(
      state.tracks, state.totalDuration, state.bpm,
      p => { fill.style.width = `${Math.round(p * 100)}%`; }
    );

    status.textContent = 'Encoding WAV…';
    const blob = await exportWav(audioBuffer, bitDepth, p => {
      fill.style.width = `${Math.round(p * 100)}%`;
    });

    const filename = `${sanitizeFilename(state.projectTitle)}.wav`;
    downloadBlob(blob, filename);
    status.textContent = `Exported: ${filename} (${(blob.size / 1024 / 1024).toFixed(1)}MB)`;
    toast(`WAV exported: ${filename}`, 'success');
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
    toast(`WAV export error: ${e.message}`, 'error');
  } finally {
    btn.disabled = false;
    setTimeout(() => { wrap.style.display = 'none'; fill.style.width = '0%'; }, 2000);
    setGlobalStatus('Ready');
  }
}

async function exportMp3Handler() {
  if (!state.tracks || state.tracks.length === 0) {
    toast('No tracks. Parse ABC first.', 'warning');
    return;
  }
  const wrap = document.getElementById('mp3-progress-wrap');
  const fill = document.getElementById('mp3-progress-fill');
  const status = document.getElementById('mp3-status');
  const btn = document.getElementById('btn-export-mp3');
  const bitrate = parseInt(document.getElementById('mp3-bitrate').value);

  btn.disabled = true;
  wrap.style.display = 'block';
  status.textContent = 'Rendering audio offline…';
  setGlobalStatus('Rendering MP3…');

  try {
    // Step 1: Offline render to AudioBuffer
    status.textContent = 'Step 1/2: Offline audio render…';
    const audioBuffer = await renderOffline(
      state.tracks, state.totalDuration, state.bpm,
      p => { fill.style.width = `${Math.round(p * 50)}%`; }
    );

    // Step 2: MP3 encode
    status.textContent = `Step 2/2: Encoding MP3 @ ${bitrate}kbps…`;
    const mp3Blob = await encodeMP3(audioBuffer, bitrate, p => {
      fill.style.width = `${Math.round(50 + p * 50)}%`;
    });

    const filename = `${sanitizeFilename(state.projectTitle)}.mp3`;
    downloadBlob(mp3Blob, filename);
    status.textContent = `Exported: ${filename} (${(mp3Blob.size / 1024).toFixed(0)}KB @ ${bitrate}kbps)`;
    toast(`MP3 exported: ${filename}`, 'success');
  } catch (e) {
    status.textContent = `Error: ${e.message}`;
    toast(`MP3 export error: ${e.message}`, 'error');
    log(`MP3 export failed: ${e.stack}`, 'error');
  } finally {
    btn.disabled = false;
    setTimeout(() => { wrap.style.display = 'none'; fill.style.width = '0%'; }, 2000);
    setGlobalStatus('Ready');
  }
}

function exportProjectJson() {
  const project = {
    version: '1.0',
    title: state.projectTitle,
    abcSource: state.abcSource,
    bpm: state.bpm,
    speedMultiplier: state.speedMultiplier,
    transpose: state.transpose,
    masterVolume: state.masterVolume,
    quality: state.quality,
    activeSoundFont: state.activeSoundFont,
    fx: state.fx,
    humanize: state.humanize,
    tracks: state.tracks.map(t => ({
      id: t.id, name: t.name, program: t.program, isDrum: t.isDrum,
      mute: t.mute, solo: t.solo, volume: t.volume, pan: t.pan,
      octaveShift: t.octaveShift, transpose: t.transpose, color: t.color,
      layerOf: t.layerOf,
    })),
    exportedAt: new Date().toISOString(),
  };
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${sanitizeFilename(state.projectTitle)}.json`);
  toast('Project JSON exported', 'success');
}

// ─── FX CONTROLS ──────────────────────────────────────────────
function setupFxControls() {
  function bindFxToggle(id, stateKey, subKey) {
    const el = document.getElementById(id);
    if (!el) return;
    const updateFx = () => {
      el.classList.toggle('on', state.fx[stateKey][subKey]);
    };
    updateFx();
    el.addEventListener('click', () => {
      state.fx[stateKey][subKey] = !state.fx[stateKey][subKey];
      el.classList.toggle('on', state.fx[stateKey][subKey]);
      applyFxUpdates();
    });
  }

  function bindFxSlider(id, displayId, stateKey, subKey, transform, displayFn) {
    const el = document.getElementById(id);
    const display = document.getElementById(displayId);
    if (!el) return;
    el.addEventListener('input', () => {
      const val = transform(parseFloat(el.value));
      state.fx[stateKey][subKey] = val;
      if (display) display.textContent = displayFn(val);
      applyFxUpdates();
    });
    if (display) display.textContent = displayFn(state.fx[stateKey][subKey]);
  }

  bindFxToggle('fx-reverb-toggle', 'reverb', 'enabled');
  bindFxToggle('fx-comp-toggle', 'compressor', 'enabled');
  bindFxToggle('fx-locut-toggle', 'loCut', 'enabled');
  bindFxToggle('fx-hishelf-toggle', 'hiShelf', 'enabled');
  bindFxToggle('fx-width-toggle', 'stereoWidth', 'enabled');

  bindFxSlider('fx-reverb-mix', 'fx-reverb-val', 'reverb', 'mix',
    v => v / 100, v => `${Math.round(v * 100)}%`);
  bindFxSlider('fx-reverb-decay', 'fx-reverb-decay-val', 'reverb', 'decay',
    v => v / 10, v => `${v.toFixed(1)}s`);
  bindFxSlider('fx-comp-thresh', 'fx-comp-thresh-val', 'compressor', 'threshold',
    v => v, v => `${v}dB`);
  bindFxSlider('fx-comp-ratio', 'fx-comp-ratio-val', 'compressor', 'ratio',
    v => v, v => `${v}:1`);
  bindFxSlider('fx-locut-freq', 'fx-locut-freq-val', 'loCut', 'freq',
    v => v, v => `${v}Hz`);
  bindFxSlider('fx-hishelf-gain', 'fx-hishelf-gain-val', 'hiShelf', 'gain',
    v => v, v => `${v > 0 ? '+' : ''}${v}dB`);

  // Humanization
  const humToggle = document.getElementById('hum-toggle');
  humToggle?.addEventListener('click', () => {
    state.humanize.enabled = !state.humanize.enabled;
    humToggle.classList.toggle('on', state.humanize.enabled);
  });

  const humTiming = document.getElementById('hum-timing');
  humTiming?.addEventListener('input', () => {
    state.humanize.timingMs = parseInt(humTiming.value);
    document.getElementById('hum-timing-val').textContent = `${humTiming.value}ms`;
  });

  const humVel = document.getElementById('hum-velocity');
  humVel?.addEventListener('input', () => {
    state.humanize.velocity = parseInt(humVel.value);
    document.getElementById('hum-vel-val').textContent = humVel.value;
  });

  document.getElementById('hum-vel-curve')?.addEventListener('change', e => {
    state.humanize.velCurve = e.target.value;
  });

  const humAccent = document.getElementById('hum-accent-toggle');
  humAccent?.addEventListener('click', () => {
    state.humanize.beatAccent = !state.humanize.beatAccent;
    humAccent.classList.toggle('on', state.humanize.beatAccent);
  });
}

function applyFxUpdates() {
  try {
    fxChain.updateReverb(state.fx.reverb);
    fxChain.updateCompressor(state.fx.compressor);
    fxChain.updateLoCut(state.fx.loCut);
    fxChain.updateHiShelf(state.fx.hiShelf);
  } catch (e) {
    // FX chain may not be built yet
  }
}

// ─── SOUNDFONT PANEL ──────────────────────────────────────────
function setupSoundFontPanel() {
  document.querySelectorAll('.sf-option').forEach(el => {
    el.addEventListener('click', () => {
      const sf = el.dataset.sf;
      document.querySelectorAll('.sf-option').forEach(o => o.classList.remove('selected'));
      el.classList.add('selected');
      setState({ activeSoundFont: sf });
      soundfontManager.setMode(sf);
      document.getElementById('status-sf').textContent = `SF: ${sf}`;
      toast(`Switched to: ${el.querySelector('.sf-name').textContent}`, 'info');
      // Reload instruments if tracks exist
      if (state.tracks?.length) {
        playbackEngine._instrumentCache.clear();
        playbackEngine.load(state.tracks, state.bpm, state.totalDuration)
          .then(() => toast('Instruments reloaded', 'success'))
          .catch(e => toast(`Reload error: ${e.message}`, 'error'));
      }
    });
  });
}

// ─── TABS ─────────────────────────────────────────────────────
function setupTabs() {
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(`tab-${tab}`)?.classList.add('active');
      if (tab === 'diagnostics') { renderDiagnostics(); }
    });
  });
}

// ─── FILE INPUTS ──────────────────────────────────────────────
function setupFileInputs() {
  const abcInput = document.getElementById('file-abc');
  const midInput = document.getElementById('file-mid');
  const projInput = document.getElementById('file-project');

  document.getElementById('btn-import-abc').addEventListener('click', () => abcInput.click());
  document.getElementById('btn-import-mid').addEventListener('click', () => midInput.click());
  document.getElementById('btn-load-project').addEventListener('click', () => projInput.click());

  abcInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    const text = await readFileAsText(file);
    document.getElementById('abc-editor').value = text;
    updateCharCount();
    await parseAndRender();
    abcInput.value = '';
  });

  midInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    await importMidiFile(file);
    midInput.value = '';
  });

  projInput.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const project = JSON.parse(text);
      await loadProject(project);
    } catch (err) {
      toast(`Project load error: ${err.message}`, 'error');
    }
    projInput.value = '';
  });
}

async function importMidiFile(file) {
  try {
    const buf = await readFileAsArrayBuffer(file);
    const bytes = new Uint8Array(buf);
    const midiData = parseMidiBytes(bytes);
    if (!midiData) throw new Error('Failed to parse MIDI file');
    setState({ midiData, midiBlob: bytes });

    const tracks = buildNormalizedTracks(midiData);
    const duration = calcDuration(tracks);
    const noteCount = countNotes(tracks);
    setState({ tracks, totalDuration: duration, projectTitle: file.name.replace('.mid', '').replace('.midi', '') });

    renderMixerPanel(tracks);
    updateSeekBar(0, duration);
    document.getElementById('status-notes').textContent = `Notes: ${noteCount}`;
    document.getElementById('status-duration').textContent = `Duration: ${formatTime(duration)}`;

    await playbackEngine.load(tracks, state.bpm, duration);
    toast(`MIDI imported: ${tracks.length} tracks, ${noteCount} notes`, 'success');
    setParseStatus('ok', `MIDI imported — ${tracks.length} track(s)`);
  } catch (e) {
    toast(`MIDI import error: ${e.message}`, 'error');
  }
}

async function loadProject(project) {
  if (project.abcSource) {
    document.getElementById('abc-editor').value = project.abcSource;
    updateCharCount();
  }
  if (project.bpm) document.getElementById('param-bpm').value = project.bpm;

  setState({
    bpm: project.bpm || 118,
    speedMultiplier: project.speedMultiplier || 1,
    transpose: project.transpose || 0,
    masterVolume: project.masterVolume || 0.8,
    quality: project.quality || 'balanced',
    activeSoundFont: project.activeSoundFont || 'synth',
    fx: project.fx || state.fx,
    humanize: project.humanize || state.humanize,
    projectTitle: project.title || 'Untitled',
  });

  await parseAndRender();
  toast(`Project loaded: ${project.title}`, 'success');
}

// ─── DRAG AND DROP ────────────────────────────────────────────
function setupDragDrop() {
  const zone = document.getElementById('drop-zone');

  zone.addEventListener('click', () => document.getElementById('file-abc').click());

  ['dragenter', 'dragover'].forEach(ev =>
    zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.add('drag-over'); })
  );
  ['dragleave', 'drop'].forEach(ev =>
    zone.addEventListener(ev, e => { e.preventDefault(); zone.classList.remove('drag-over'); })
  );

  zone.addEventListener('drop', async e => {
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (file.name.match(/\.(abc|txt)$/i)) {
      const text = await readFileAsText(file);
      document.getElementById('abc-editor').value = text;
      updateCharCount();
      await parseAndRender();
    } else if (file.name.match(/\.(mid|midi)$/i)) {
      await importMidiFile(file);
    } else {
      toast('Unsupported file type. Drop .abc, .txt, or .mid files.', 'warning');
    }
  });

  // Also handle drop on whole body
  document.body.addEventListener('dragover', e => e.preventDefault());
  document.body.addEventListener('drop', e => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.name.match(/\.(abc|txt)$/i)) {
      readFileAsText(file).then(text => {
        document.getElementById('abc-editor').value = text;
        updateCharCount();
        parseAndRender();
      });
    } else if (file?.name.match(/\.(mid|midi)$/i)) {
      importMidiFile(file);
    }
  });
}

// ─── PROJECT SAVE ─────────────────────────────────────────────
function setupProjectIO() {
  document.getElementById('btn-save-project').addEventListener('click', exportProjectJson);
  document.getElementById('btn-new-project').addEventListener('click', () => {
    if (!confirm('Start a new project? Current work will be cleared.')) return;
    document.getElementById('abc-editor').value = '';
    setState({
      abcSource: '', parsedAbc: null, midiData: null, tracks: [],
      totalDuration: 0, projectTitle: 'Untitled Project',
    });
    renderMixerPanel([]);
    document.getElementById('notation-container').innerHTML = `
      <div id="notation-placeholder">
        <div class="notation-big-icon">🎼</div>
        <div>Paste ABC notation and click <strong>Parse & Render</strong></div>
      </div>`;
    setParseStatus('', 'Not parsed');
    playbackEngine.stop();
    updateCharCount();
  });
}

// ─── LOADING OVERLAY ──────────────────────────────────────────
function setLoadingMsg(msg) {
  const el = document.getElementById('loading-msg');
  if (el) el.textContent = msg;
}

function hideLoading() {
  const overlay = document.getElementById('loading-overlay');
  if (overlay) overlay.classList.add('hidden');
}

// ─── START ────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  init().catch(e => {
    console.error('Init error:', e);
    hideLoading();
    toast(`Init error: ${e.message}`, 'error');
  });
});
