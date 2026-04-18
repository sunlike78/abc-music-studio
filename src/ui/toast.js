const container = document.getElementById('toast-container');
const diagLog = () => document.getElementById('diag-log');

// Log to diagnostics panel
export function log(msg, level = 'info') {
  const dl = diagLog();
  if (dl) {
    const ts = new Date().toTimeString().slice(0, 8);
    const color = level === 'error' ? '#e05252' : level === 'warn' ? '#f5a623' : '#4a5168';
    dl.insertAdjacentHTML('afterbegin',
      `<div style="color:${color}">[${ts}] ${msg}</div>`
    );
    // Keep max 200 lines
    while (dl.children.length > 200) dl.removeChild(dl.lastChild);
  }
}

export function toast(message, type = 'info', durationMs = 4000) {
  if (!container) { console.log(`[${type}] ${message}`); return; }

  const icons = { info: 'ℹ️', success: '✅', warning: '⚠️', error: '❌' };
  const div = document.createElement('div');
  div.className = `toast ${type === 'warning' ? 'warning' : type}`;
  div.innerHTML = `
    <span class="toast-icon">${icons[type] || 'ℹ️'}</span>
    <span>${message}</span>
    <span class="toast-close">×</span>
  `;
  div.querySelector('.toast-close').addEventListener('click', () => removeToast(div));
  container.appendChild(div);
  log(message, type === 'warning' ? 'warn' : type);

  if (durationMs > 0) setTimeout(() => removeToast(div), durationMs);
  return div;
}

function removeToast(el) {
  el.classList.add('hiding');
  setTimeout(() => el.remove(), 250);
}

export function setGlobalStatus(text) {
  const el = document.getElementById('statusbar-global');
  if (el) el.textContent = text;
}
