import { writable, derived, get } from 'svelte/store';

/** @type {any} */
const initialDocState = {
  status: 'idle',
  filePath: null,
  content: null,
  frontmatter: null,
  title: null,
  error: null
};

// ─── Theme ─────────────────────────────────────────────────────────

const THEME_KEY = 'mdreader_theme';

function loadTheme() {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(THEME_KEY) || 'light';
    } catch {
      return 'light';
    }
  }
  return 'light';
}

export const theme = writable(loadTheme());
theme.subscribe((val) => {
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(THEME_KEY, val); } catch {}
  }
});

// ─── Accent color ────────────────────────────────────────────────────

const ACCENT_KEY = 'mdreader_accent_color';
const DEFAULT_ACCENT = '#646cff';

function loadAccentColor() {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(ACCENT_KEY) || DEFAULT_ACCENT;
    } catch {
      return DEFAULT_ACCENT;
    }
  }
  return DEFAULT_ACCENT;
}

export const accentColor = writable(loadAccentColor());
accentColor.subscribe((val) => {
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(ACCENT_KEY, val); } catch {}
  }
  // Update CSS custom properties on :root
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--accent', val);
    root.style.setProperty('--accent-hover', shiftBrightness(val, -15));
    root.style.setProperty('--accent-light', shiftBrightness(val, 40));
    root.style.setProperty('--accent-dark', shiftBrightness(val, 20));
    root.style.setProperty('--accent-bg', hexToRgba(val, 0.1));
    root.style.setProperty('--accent-bg-strong', hexToRgba(val, 0.2));
  }
});

// UI scale
const UI_SCALE_KEY = 'mdreader_ui_scale';
export const UI_SCALE_MIN = 0.85;
export const UI_SCALE_MAX = 1.15;
export const UI_SCALE_STEP = 0.05;
export const DEFAULT_UI_SCALE = 1;

/**
 * @param {number|string|null|undefined} value
 * @returns {number}
 */
export function normalizeUiScale(value) {
  const num = typeof value === 'string' ? Number(value) : value;
  if (!Number.isFinite(num)) return DEFAULT_UI_SCALE;

  const rounded = Math.round(/** @type {number} */ (num) / UI_SCALE_STEP) * UI_SCALE_STEP;
  const clamped = Math.min(UI_SCALE_MAX, Math.max(UI_SCALE_MIN, rounded));
  return Number(clamped.toFixed(2));
}

function loadUiScale() {
  if (typeof localStorage !== 'undefined') {
    try {
      return normalizeUiScale(localStorage.getItem(UI_SCALE_KEY));
    } catch {
      return DEFAULT_UI_SCALE;
    }
  }
  return DEFAULT_UI_SCALE;
}

export const uiScale = writable(loadUiScale());
uiScale.subscribe((val) => {
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(UI_SCALE_KEY, String(normalizeUiScale(val))); } catch {}
  }
});

/**
 * Expand 3-digit hex (#abc) to 6-digit (#aabbcc)
 * @param {string} hex
 * @returns {string}
 */
function expandHex(hex) {
  const h = hex.replace('#', '');
  if (h.length === 3) {
    return `#${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`;
  }
  return `#${h}`;
}

/** @param {string} hex @param {number} amount */
function shiftBrightness(hex, amount) {
  const expanded = expandHex(hex);
  const num = parseInt(expanded.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/** @param {string} hex @param {number} alpha */
function hexToRgba(hex, alpha) {
  const expanded = expandHex(hex);
  const num = parseInt(expanded.replace('#', ''), 16);
  const r = (num >> 16) & 0xff;
  const g = (num >> 8) & 0xff;
  const b = num & 0xff;
  return `rgba(${r},${g},${b},${alpha})`;
}

// ─── SVG rendering toggle ────────────────────────────────────────────

const SVG_ENABLED_KEY = 'mdreader_svg_enabled';

function loadSvgEnabled() {
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(SVG_ENABLED_KEY) === 'true';
    } catch {
      return false;
    }
  }
  return false;
}

export const svgEnabled = writable(loadSvgEnabled());
svgEnabled.subscribe((val) => {
  if (typeof localStorage !== 'undefined') {
    try { localStorage.setItem(SVG_ENABLED_KEY, String(val)); } catch {}
  }
});

// ─── Document state ─────────────────────────────────────────────────

export const documentState = writable(initialDocState);

/** Recent lists share the same storage keys across all document windows.
 * @param {string} key
 */
function createRecentList(key) {
  /** @returns {string[] | null} */
  function read() {
    try {
      const entries = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(entries) ? entries.filter(entry => typeof entry === 'string') : [];
    } catch {
      return null;
    }
  }

  const store = writable(read() || [], set => {
    if (typeof window === 'undefined') return;
    function refresh() {
      const entries = read();
      if (entries !== null) set(entries);
    }
    /** @param {StorageEvent} event */
    function onStorage(event) {
      if (event.key === key || event.key === null) refresh();
    }
    window.addEventListener('storage', onStorage);
    refresh();
    return () => window.removeEventListener('storage', onStorage);
  });

  /** @param {(paths: string[]) => string[]} change */
  function update(change) {
    function commit() {
      const next = change(read() ?? get(store));
      try { localStorage.setItem(key, JSON.stringify(next)); } catch {}
      store.set(next);
    }
    // Serialize read/modify/write across WebView windows, including clear and remove.
    if (globalThis.navigator?.locks) return navigator.locks.request(key, commit);
    commit();
  }

  return {
    subscribe: store.subscribe,
    /** @param {string} path */
    add: path => update(paths => [path, ...paths.filter(entry => entry !== path)].slice(0, 10)),
    /** @param {string} path */
    remove: path => update(paths => paths.filter(entry => entry !== path)),
    clear: () => update(() => [])
  };
}

export const recentFiles = createRecentList('mdreader_recent_files');
export const recentVaults = createRecentList('mdreader_recent_vaults');

/**
 * @param {string} filePath
 * @param {string} content
 * @param {Record<string, any>|null} [frontmatter]
 */
export function setDocument(filePath, content, frontmatter = null) {
  documentState.set({
    status: 'ready',
    filePath,
    content,
    frontmatter,
    title: /** @type {any} */ (frontmatter)?.title || getFileName(filePath),
    error: null
  });
  addToRecentFiles(filePath);
}

/**
 * @param {string} filePath
 */
export function setLoading(filePath) {
  documentState.set({
    status: 'loading',
    filePath,
    content: null,
    frontmatter: null,
    title: null,
    error: null
  });
}

/**
 * @param {string} filePath
 * @param {any} error
 */
export function setError(filePath, error) {
  documentState.set({
    status: 'error',
    filePath,
    content: null,
    frontmatter: null,
    title: null,
    error
  });
}

export function clearDocument() {
  documentState.set({ ...initialDocState });
}

export const addToRecentFiles = recentFiles.add;
export const removeRecentFile = recentFiles.remove;
export const clearRecentFiles = recentFiles.clear;
export const addToRecentVaults = recentVaults.add;
export const clearRecentVaults = recentVaults.clear;

export function clearAllRecents() {
  return Promise.all([clearRecentFiles(), clearRecentVaults()]);
}

/**
 * @param {string} filePath
 * @returns {string|null}
 */
function getFileName(filePath) {
  if (!filePath) return null;
  const parts = filePath.replace(/\\/g, '/').split('/');
  const name = parts[parts.length - 1];
  return name.replace(/\.(md|markdown)$/i, '');
}

// Derived stores
export const isLoading = derived(documentState, /** @param {any} $doc */ $doc => $doc.status === 'loading');
export const isReady = derived(documentState, /** @param {any} $doc */ $doc => $doc.status === 'ready');
export const isError = derived(documentState, /** @param {any} $doc */ $doc => $doc.status === 'error');
