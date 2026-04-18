import * as Tone from 'tone';
import { soundfontManager } from '../audio/soundfontManager.js';
import { state } from '../state/store.js';

const checks = [
  {
    id: 'webaudio', label: 'Web Audio API',
    test: () => !!window.AudioContext || !!window.webkitAudioContext,
  },
  {
    id: 'offline', label: 'Offline Audio',
    test: () => !!window.OfflineAudioContext,
  },
  {
    id: 'worker', label: 'Web Workers',
    test: () => !!window.Worker,
  },
  {
    id: 'wasm', label: 'WebAssembly',
    test: () => !!window.WebAssembly,
  },
  {
    id: 'idb', label: 'IndexedDB',
    test: () => !!window.indexedDB,
  },
  {
    id: 'fileapi', label: 'File API',
    test: () => !!window.File && !!window.FileReader,
  },
];

export function renderDiagnostics() {
  const grid = document.getElementById('diag-grid');
  if (!grid) return;

  grid.innerHTML = checks.map(c => {
    const ok = (() => { try { return c.test(); } catch (e) { return false; } })();
    return `
      <div class="diag-item">
        <span class="diag-icon">${ok ? '✅' : '❌'}</span>
        <span style="flex:1;font-size:11px">${c.label}</span>
        <span style="font-size:10px;color:${ok ? 'var(--success)' : 'var(--danger)'}">${ok ? 'OK' : 'N/A'}</span>
      </div>
    `;
  }).join('');

  // Memory estimate
  updateStatusBar();
}

export function updateStatusBar() {
  const mem = performance?.memory;
  const memStr = mem
    ? `${Math.round(mem.usedJSHeapSize / 1024 / 1024)}MB / ${Math.round(mem.jsHeapSizeLimit / 1024 / 1024)}MB`
    : 'N/A';

  const sfEl = document.getElementById('status-sf');
  if (sfEl) sfEl.textContent = `SF: ${state.activeSoundFont}`;

  const memEl = document.getElementById('status-mem');
  if (memEl) memEl.textContent = `Mem: ${memStr}`;

  const acEl = document.getElementById('audio-context-status');
  if (acEl) {
    try {
      const ctx = Tone.getContext().rawContext;
      acEl.textContent = `Audio: ${ctx.state} @ ${ctx.sampleRate}Hz`;
    } catch (e) {
      acEl.textContent = 'Audio: not started';
    }
  }

  // Loaded instruments
  const sfList = document.getElementById('sf-loaded-list');
  if (sfList) {
    const loaded = soundfontManager.getLoadedList();
    if (loaded.length) {
      sfList.innerHTML = loaded.map(name =>
        `<span class="sf-pill">${name.replace(/_/g, ' ')}</span>`
      ).join(' ');
    } else {
      sfList.innerHTML = '<span class="sf-pill sf-pill-empty">None loaded yet</span>';
    }
  }
}
