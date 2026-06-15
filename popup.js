// Helper to get element by ID
const el = (id) => document.getElementById(id);

// UI Element References
const toggleBorders = el('toggle-borders');
const toggleFont = el('toggle-font');
const fontSelect = el('font-select');
const fontSection = el('fontSection');
const borderShapeStatus = el('borderShapeStatus');
const borderShapeStatusText = el('borderShapeStatusText');
const borderShapeGlyph = el('borderShapeGlyph');

const FONT_VALUES = new Set(Array.from(fontSelect.options).map((o) => o.value));

// CSS border-shape support checks
const supportsShapeBorder = CSS.supports(
  'border-shape',
  'shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close)',
);
const supportsPolygonBorder = CSS.supports('border-shape', 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)');

// Default configuration
const DEFAULTS = {
  squigglesEnabled: false,
  fontOverrideEnabled: false,
  fontOverrideChoice: 'comic',
  fontOverrideCustom: '',
};

const STATUS_BY_TIER = {
  shape: { text: 'border-shape shape() is available' },
  polygon: { text: 'border-shape polygon() only — less wobble' },
  none: { text: 'No border-shape — ink fallback only' },
};

// SVG icons matching the support level
const STATUS_SVG = {
  shape:
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><path d="M7.2 12.4l2.6 2.6 4.8-4.8" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  polygon:
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none"><path d="M5 7h14v5H5zm0 7h9v5H5zm10 0h4v5h-4z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  none:
    '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8" opacity=".4"/><path d="M12 7v7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="17.5" r="1.2" fill="currentColor"/></svg>',
};

// UI State Sync Helpers
const mountSvgString = (host, svgString) => {
  host.textContent = '';
  const doc = new DOMParser().parseFromString(svgString, 'image/svg+xml');
  host.appendChild(document.importNode(doc.documentElement, true));
};

const syncFontSection = () => {
  const on = toggleFont.checked;
  fontSection.hidden = !on;
  fontSelect.disabled = !on;
};

const persist = (patch) => {
  chrome.storage.local.set(patch);
};

const paintBorderShapeStatus = () => {
  const tier = supportsShapeBorder ? 'shape' : supportsPolygonBorder ? 'polygon' : 'none';
  const { text } = STATUS_BY_TIER[tier];
  borderShapeStatus.className = `card status-card status-card--${tier}`;
  borderShapeStatusText.textContent = text;
  mountSvgString(borderShapeGlyph, STATUS_SVG[tier]);
  borderShapeStatus.setAttribute('aria-label', text);
};

// Load saved settings on popup launch
chrome.storage.local.get(DEFAULTS, (r) => {
  toggleBorders.checked = r.squigglesEnabled;
  toggleFont.checked = r.fontOverrideEnabled;
  fontSelect.value = FONT_VALUES.has(r.fontOverrideChoice) ? r.fontOverrideChoice : DEFAULTS.fontOverrideChoice;
  syncFontSection();
});

// Settings Changes Handlers
toggleBorders.addEventListener('change', () => {
  persist({ squigglesEnabled: toggleBorders.checked });
});

toggleFont.addEventListener('change', () => {
  syncFontSection();
  persist({ fontOverrideEnabled: toggleFont.checked });
});

fontSelect.addEventListener('change', () => {
  persist({ fontOverrideChoice: fontSelect.value });
});

// Run Initial Check
paintBorderShapeStatus();
