(() => {
  // Storage keys matching settings
  const STORAGE_ENABLED = 'squigglesEnabled';
  const STORAGE_FONT_ENABLED = 'fontOverrideEnabled';
  const STORAGE_FONT_CHOICE = 'fontOverrideChoice';
  const STORAGE_CUSTOM_FONT = 'fontOverrideCustom';

  // Custom data attribute tags
  const ATTR = 'data-x-squiggle-border';
  const SHAPE_ATTR = 'data-x-squiggle-shape';
  const ROOT_ATTR = 'data-x-squiggles-root';
  const FONT_ATTR = 'data-x-squiggles-font';

  const STYLE_ID = 'x-squiggles-border-shape-style';
  const SHAPE_VAR = '--x-squiggles-border-shape';

  // border-shape feature checks
  const MIN_POLYGON = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
  const MIN_SHAPE = 'shape(from 0% 0%, line to 100% 0%, line to 100% 100%, line to 0% 100%, close)';
  const supportsShapeBorder = CSS.supports('border-shape', MIN_SHAPE);
  const supportsPolygonBorder = CSS.supports('border-shape', MIN_POLYGON);
  const supportsBorderShape = supportsShapeBorder || supportsPolygonBorder;

  // Element reference coordinates generator utilities
  const seeds = new WeakMap();
  let seedCounter = 0;
  let warnedUnsupported;
  const SHAPE_CACHE = new Map();
  const SHAPE_CACHE_MAX = 400;

  const FONT_STACKS = {
    comic: '"Comic Sans MS", "Comic Sans", "Comic Neue", cursive',
    caveat: '"Comic Sans MS", cursive',
    chalkboard: '"Chalkboard SE", "Comic Sans MS", "Comic Sans", cursive',
    marker: '"Marker Felt", "Comic Sans MS", "Comic Sans", cursive',
    bradley: '"Bradley Hand", "Comic Sans MS", "Comic Sans", cursive',
    noteworthy: 'Noteworthy, "Comic Sans MS", "Comic Sans", cursive',
  };

  const DEFAULT_SETTINGS = {
    [STORAGE_ENABLED]: false,
    [STORAGE_FONT_ENABLED]: false,
    [STORAGE_FONT_CHOICE]: 'comic',
    [STORAGE_CUSTOM_FONT]: '',
  };

  // Build the dynamic CSS style block to inject
  function buildInjectedCSS(settings) {
    const sel = `html[${ROOT_ATTR}="on"] [${ATTR}="1"]`;
    const parts = [];

    // Inject Caveat webfont from local fallback if configured
    if (settings[STORAGE_FONT_ENABLED] && settings[STORAGE_FONT_CHOICE] === 'caveat') {
      parts.push(
        '@font-face{font-family:font-style:normal;font-weight:600;src:local("Caveat Bold"),local("Caveat");font-display:swap}',
      );
      parts.push(
        '@font-face{font-family:font-style:normal;font-weight:700;src:local("Caveat Bold"),local("Caveat");font-display:swap}',
      );
    }

    // Dynamic borders stylesheet rules
    if (settings[STORAGE_ENABLED]) {
      parts.push(`${sel} {
        border-top-width: var(--x-sq-bw-top) !important;
        border-right-width: var(--x-sq-bw-right) !important;
        border-bottom-width: var(--x-sq-bw-bottom) !important;
        border-left-width: var(--x-sq-bw-left) !important;
        border-top-color: var(--x-sq-bc-top) !important;
        border-right-color: var(--x-sq-bc-right) !important;
        border-bottom-color: var(--x-sq-bc-bottom) !important;
        border-left-color: var(--x-sq-bc-left) !important;
        border-image: none !important;
      }`);
      if (supportsBorderShape) {
        const shapeSel = `html[${ROOT_ATTR}="on"] [${SHAPE_ATTR}="1"]`;
        parts.push(`${shapeSel} {
          border-shape: var(${SHAPE_VAR}, ${supportsShapeBorder ? MIN_SHAPE : MIN_POLYGON}) !important;
        }`);
      }

    }

    // Dynamic font overrides
    if (settings[STORAGE_FONT_ENABLED]) {
      parts.push(`
        html[${FONT_ATTR}="on"],
        html[${FONT_ATTR}="on"] body,
        html[${FONT_ATTR}="on"] body *:not(svg):not(path) {
          font-family: ${fontStackFor(settings)} !important;
        }
      `);
    }

    return parts.join('\n');
  }

  function syncStyle(settings) {
    let el = document.getElementById(STYLE_ID);
    if (!el) {
      el = document.createElement('style');
      el.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(el);
    }
    el.textContent = buildInjectedCSS(settings);
  }

  function removeStyle() {
    document.getElementById(STYLE_ID)?.remove();
  }

  function customFontStack(value) {
    const families = String(value)
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean)
      .filter((part) => /^[\w -]+$/.test(part))
      .slice(0, 3)
      .map((part) => (part.includes(' ') ? `"${part}"` : part));

    if (!families.length) return FONT_STACKS.comic;
    return `${families.join(', ')}, "Comic Sans MS", cursive`;
  }

  function fontStackFor(settings) {
    if (settings[STORAGE_FONT_CHOICE] === 'custom') return customFontStack(settings[STORAGE_CUSTOM_FONT]);
    return FONT_STACKS[settings[STORAGE_FONT_CHOICE]] || FONT_STACKS.comic;
  }


  // Element Filtering and Visibility Checks
  function skipElement(el) {
    if (!(el instanceof HTMLElement)) return true;
    const t = el.tagName;
    if (t === 'SCRIPT' || t === 'STYLE' || t === 'LINK' || t === 'META' || t === 'NOSCRIPT') return true;
    if (el.closest('svg')) return true;
    return false;
  }

  function shouldSkipHeavyWork(el) {
    if (!(el instanceof HTMLElement)) return true;
    if (!el.getClientRects().length) return true;
    const r = el.getBoundingClientRect();
    if (r.width < 0.5 || r.height < 0.5) return true;
    return false;
  }

  function hasBorderRadius(cs) {
    const corners = [
      cs.borderTopLeftRadius,
      cs.borderTopRightRadius,
      cs.borderBottomRightRadius,
      cs.borderBottomLeftRadius,
    ];
    for (const r of corners) {
      if (r && r !== '0px' && r !== '0') return true;
    }
    return false;
  }

  function visibleBorderSidesCount(cs) {
    const sides = ['Top', 'Right', 'Bottom', 'Left'];
    let count = 0;
    for (const side of sides) {
      const w = cs[`border${side}Width`];
      const st = cs[`border${side}Style`];
      if (st !== 'none' && st !== 'hidden' && parseFloat(w) >= 0.5) {
        count++;
      }
    }
    return count;
  }

  function analyzeVisualElement(el, cs) {
    const t = el.tagName;
    const isFormElement = t === 'IMG' || t === 'BUTTON' || t === 'INPUT' || t === 'TEXTAREA' || t === 'SELECT' || t === 'CANVAS' || t === 'VIDEO';
    const sidesCount = visibleBorderSidesCount(cs);
    const hasRadius = hasBorderRadius(cs);
    const bgImage = cs.backgroundImage;
    const bgColor = cs.backgroundColor;
    const hasBg = (bgImage && bgImage !== 'none') || (bgColor && !isTransparent(bgColor));
    const shadow = cs.boxShadow;
    const hasShadow = shadow && shadow !== 'none';
    const isVisual = isFormElement || sidesCount > 0 || hasRadius || hasBg || hasShadow;

    return { isVisual, sidesCount, hasRadius, hasBg };
  }

  // Read the actual border color for a single side.
  // If the side has a visible border (width >= 0.5 and style is not none/hidden),
  // return its computed color. Otherwise return 'transparent' to avoid the
  // browser's default of currentColor (which would leak the text color).
  function readSideBorderColor(cs, side) {
    const w = cs[`border${side}Width`];
    const st = cs[`border${side}Style`];
    const color = cs[`border${side}Color`];
    if (st !== 'none' && st !== 'hidden' && parseFloat(w) >= 0.5 && !isTransparent(color)) {
      return color;
    }
    return 'transparent';
  }

  // Read original per-side border properties for faithful preservation.
  // Each side is read individually so that mixed borders (e.g., only top
  // and bottom) retain their exact colors and widths.
  function readBorderProps(cs) {
    return {
      topWidth: cs.borderTopWidth,
      rightWidth: cs.borderRightWidth,
      bottomWidth: cs.borderBottomWidth,
      leftWidth: cs.borderLeftWidth,
      topColor: readSideBorderColor(cs, 'Top'),
      rightColor: readSideBorderColor(cs, 'Right'),
      bottomColor: readSideBorderColor(cs, 'Bottom'),
      leftColor: readSideBorderColor(cs, 'Left'),
    };
  }

  function isTransparent(color) {
    const compact = color.replace(/\s+/g, '').toLowerCase();
    return compact === 'transparent' || /^rgba\([^)]*,0(?:\.0+)?\)$/.test(compact) || /\/0(?:\.0+)?\)$/.test(compact);
  }

  function fmt(n) {
    return `${Math.round(n * 1000) / 1000}%`;
  }

  function pointsToShape(points) {
    const [first, ...rest] = points;
    return `shape(from ${fmt(first[0])} ${fmt(first[1])}, ${rest
      .map(([x, y]) => `line to ${fmt(x)} ${fmt(y)}`)
      .join(', ')}, close)`;
  }

  function pointsToPolygon(points) {
    return `polygon(${points.map(([x, y]) => `${fmt(x)} ${fmt(y)}`).join(', ')})`;
  }

  function noise(seed, channel, index) {
    const h = Math.sin(seed * 12.9898 + channel * 78.233 + index * 37.719) * 43758.5453;
    return (h - Math.floor(h)) * 2 - 1;
  }

  function seedFor(el) {
    let seed = seeds.get(el);
    if (!seed) {
      seedCounter += 1;
      seed = seedCounter;
      seeds.set(el, seed);
    }
    return seed;
  }

  function parseRadiusPart(value, axisSize) {
    const n = parseFloat(value);
    if (!Number.isFinite(n)) return 0;
    if (value.trim().endsWith('%')) return (n / 100) * axisSize;
    return n;
  }

  function cornerRadiusPx(value, width, height) {
    const parts = value.trim().split(/\s+/);
    const x = parseRadiusPart(parts[0] || '0', width);
    const y = parseRadiusPart(parts[1] || parts[0] || '0', height);
    return Math.min(x, y);
  }

  function maxCornerRadiusPx(cs, width, height) {
    const corners = [
      cs.borderTopLeftRadius,
      cs.borderTopRightRadius,
      cs.borderBottomRightRadius,
      cs.borderBottomLeftRadius,
    ];
    const max = Math.max(...corners.map((radius) => cornerRadiusPx(radius, width, height)));
    return Math.min(max, width / 2, height / 2);
  }

  function maxBorderWidthPx(cs) {
    return Math.max(
      parseFloat(cs.borderTopWidth) || 0,
      parseFloat(cs.borderRightWidth) || 0,
      parseFloat(cs.borderBottomWidth) || 0,
      parseFloat(cs.borderLeftWidth) || 0,
    );
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function linePointCount(lengthPx, minCount) {
    return clamp(Math.round(lengthPx / 38), minCount, 96);
  }

  // Draw wobbly line points with pseudo-random offsets
  function addLinePoints(points, seed, channel, fromX, fromY, toX, toY, count, jitterX, jitterY) {
    if (Math.abs(toX - fromX) < 0.001 && Math.abs(toY - fromY) < 0.001) {
      points.push([fromX, fromY]);
      return;
    }
    for (let i = 0; i <= count; i++) {
      const t = i / count;
      const x = fromX + (toX - fromX) * t;
      const y = fromY + (toY - fromY) * t;
      const nx = toX === fromX ? noise(seed, channel, i) * jitterX : 0;
      const ny = toY === fromY ? noise(seed, channel, i) * jitterY : 0;
      points.push([x + nx, y + ny]);
    }
  }

  function addArcPoints(points, seed, channel, cx, cy, rx, ry, startDeg, endDeg, count, jitterX, jitterY) {
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const angle = ((startDeg + (endDeg - startDeg) * t) * Math.PI) / 180;
      const x = cx + Math.cos(angle) * rx + noise(seed, channel, i) * jitterX * 0.95;
      const y = cy + Math.sin(angle) * ry + noise(seed, channel + 0.5, i) * jitterY * 0.95;
      points.push([x, y]);
    }
  }

  // Build the CSS wobbly border path (coordinates)
  function buildBorderShape(el, cs) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return supportsShapeBorder ? MIN_SHAPE : MIN_POLYGON;

    const width = rect.width;
    const height = rect.height;
    const seed = seedFor(el);
    const stroke = maxBorderWidthPx(cs) || 1;
    const jitterScale = 1.0;
    const jitterPx = Math.min(4.0, Math.max(1.5, stroke * jitterScale));
    const verticalBoost = height > width * 1.35 ? clamp(height / width, 1.25, 2.15) : 1;
    const jitterX = Math.min(((jitterPx * verticalBoost) / width) * 100, 2.5);
    const jitterY = Math.min((jitterPx / height) * 100, 2.5);
    const radiusPx = maxCornerRadiusPx(cs, width, height);
    const rx = (radiusPx / width) * 100;
    const ry = (radiusPx / height) * 100;
    const rounded = radiusPx >= 3 && rx > 0.35 && ry > 0.35;
    const horizontalEdgePoints = linePointCount(Math.max(1, width - radiusPx * 2), rounded ? 6 : 9);
    const verticalEdgePoints = linePointCount(Math.max(1, height - radiusPx * 2), rounded ? 8 : 12);
    const cornerPoints = radiusPx > 18 ? 10 : 7;
    const strokeQ = Math.round(stroke * 10);
    const cacheKey = [
      seed,
      Math.round(width),
      Math.round(height),
      Math.round(radiusPx * 4) / 4,
      rounded ? 1 : 0,
      horizontalEdgePoints,
      verticalEdgePoints,
      cornerPoints,
      strokeQ,
      supportsShapeBorder ? 1 : 0,
    ].join('|');
    const cached = SHAPE_CACHE.get(cacheKey);
    if (cached) return cached;

    const points = [];

    if (!rounded) {
      addLinePoints(points, seed, 0, 0, 0, 100, 0, horizontalEdgePoints, jitterX, jitterY);
      addLinePoints(points, seed, 1, 100, 0, 100, 100, verticalEdgePoints, jitterX, jitterY);
      addLinePoints(points, seed, 2, 100, 100, 0, 100, horizontalEdgePoints, jitterX, jitterY);
      addLinePoints(points, seed, 3, 0, 100, 0, 0, verticalEdgePoints, jitterX, jitterY);
    } else {
      addLinePoints(points, seed, 0, rx, 0, 100 - rx, 0, horizontalEdgePoints, jitterX, jitterY);
      addArcPoints(points, seed, 1, 100 - rx, ry, rx, ry, -90, 0, cornerPoints, jitterX, jitterY);
      addLinePoints(points, seed, 2, 100, ry, 100, 100 - ry, verticalEdgePoints, jitterX, jitterY);
      addArcPoints(points, seed, 3, 100 - rx, 100 - ry, rx, ry, 0, 90, cornerPoints, jitterX, jitterY);
      addLinePoints(points, seed, 4, 100 - rx, 100, rx, 100, horizontalEdgePoints, jitterX, jitterY);
      addArcPoints(points, seed, 5, rx, 100 - ry, rx, ry, 90, 180, cornerPoints, jitterX, jitterY);
      addLinePoints(points, seed, 6, 0, 100 - ry, 0, ry, verticalEdgePoints, jitterX, jitterY);
      addArcPoints(points, seed, 7, rx, ry, rx, ry, 180, 270, cornerPoints, jitterX, jitterY);
    }

    const out = supportsShapeBorder ? pointsToShape(points) : pointsToPolygon(points);
    if (SHAPE_CACHE.size >= SHAPE_CACHE_MAX) SHAPE_CACHE.delete(SHAPE_CACHE.keys().next().value);
    SHAPE_CACHE.set(cacheKey, out);
    return out;
  }

  const BORDER_VARS = [
    '--x-sq-bw-top', '--x-sq-bw-right', '--x-sq-bw-bottom', '--x-sq-bw-left',
    '--x-sq-bc-top', '--x-sq-bc-right', '--x-sq-bc-bottom', '--x-sq-bc-left',
  ];

  function clearBorderVars(el) {
    el.removeAttribute(ATTR);
    el.removeAttribute(SHAPE_ATTR);
    el.style.removeProperty(SHAPE_VAR);
    for (const v of BORDER_VARS) el.style.removeProperty(v);
  }

  // Scans individual elements and dynamically measures properties
  function processElement(el, enabled) {
    if (skipElement(el)) return;
    if (!enabled) {
      clearBorderVars(el);
      return;
    }
    if (shouldSkipHeavyWork(el)) {
      clearBorderVars(el);
      return;
    }

    // Temporarily remove our attributes AND inline CSS variable overrides
    // so getComputedStyle reads the true original style of the element.
    // This is critical because `cs` (getComputedStyle) is a LIVE object —
    // if we set ATTR before reading, the CSS rule using var(--x-sq-bw-*)
    // kicks in and pollutes the readings.
    const hadAttr = el.hasAttribute(ATTR);
    const hadShapeAttr = el.hasAttribute(SHAPE_ATTR);
    if (hadAttr) el.removeAttribute(ATTR);
    if (hadShapeAttr) el.removeAttribute(SHAPE_ATTR);
    // Also clear stale inline CSS variable values from any previous run,
    // so they cannot bleed into the computed style via other rules.
    for (const v of BORDER_VARS) el.style.removeProperty(v);

    const cs = getComputedStyle(el);
    const { isVisual, sidesCount, hasRadius, hasBg } = analyzeVisualElement(el, cs);

    if (isVisual) {
      // ── Read ALL original border properties BEFORE setting ATTR ──
      // Once ATTR is set, the CSS rule `border-*-width: var(--x-sq-bw-*) !important`
      // activates, which would contaminate any further reads from the live `cs` object.
      const bp = readBorderProps(cs);
      const isFlatDivider = (sidesCount === 1 || sidesCount === 2) && !hasBg && !hasRadius;
      const shouldWobble = !isFlatDivider;

      // ── Now apply the attribute and set CSS variables from the captured values ──
      el.setAttribute(ATTR, '1');
      el.style.setProperty('--x-sq-bc-top', bp.topColor);
      el.style.setProperty('--x-sq-bc-right', bp.rightColor);
      el.style.setProperty('--x-sq-bc-bottom', bp.bottomColor);
      el.style.setProperty('--x-sq-bc-left', bp.leftColor);
      el.style.setProperty('--x-sq-bw-top', bp.topWidth);
      el.style.setProperty('--x-sq-bw-right', bp.rightWidth);
      el.style.setProperty('--x-sq-bw-bottom', bp.bottomWidth);
      el.style.setProperty('--x-sq-bw-left', bp.leftWidth);

      if (supportsBorderShape && shouldWobble) {
        el.setAttribute(SHAPE_ATTR, '1');
        el.style.setProperty(SHAPE_VAR, buildBorderShape(el, cs));
      } else {
        el.removeAttribute(SHAPE_ATTR);
        el.style.removeProperty(SHAPE_VAR);
      }
    } else {
      clearBorderVars(el);
    }
  }

  function walkAndProcess(root, enabled) {
    if (!root || skipElement(root)) return;
    processElement(root, enabled);
    const tree = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        return skipElement(node) ? NodeFilter.FILTER_SKIP : NodeFilter.FILTER_ACCEPT;
      },
    });
    while (tree.nextNode()) processElement(tree.currentNode, enabled);
  }

  let mo;
  let debounceTimer;
  let rescanHandler;
  let resizeHandler;
  let resizeTimer;
  let applyRun = 0;
  const STORAGE_KEYS = Object.keys(DEFAULT_SETTINGS);

  function queueIdle(fn) {
    if ('requestIdleCallback' in window) requestIdleCallback(fn, { timeout: 4000 });
    else setTimeout(fn, 250);
  }

  // Process DOM in chunk segments to prevent UI blockages
  function queueWalkChunked(roots, enabled, runId) {
    const list = [];
    for (const n of roots) {
      if (n instanceof HTMLElement && !skipElement(n)) list.push(n);
    }
    if (!list.length) return;
    let i = 0;
    const CHUNK = 72;
    function step() {
      if (runId !== applyRun) return;
      const end = Math.min(i + CHUNK, list.length);
      for (; i < end; i++) walkAndProcess(list[i], enabled);
      if (i < list.length) queueIdle(step);
    }
    queueIdle(step);
  }

  function removeRescanListeners() {
    if (rescanHandler) {
      window.removeEventListener('load', rescanHandler);
      rescanHandler = null;
    }
    if (resizeHandler) {
      window.removeEventListener('resize', resizeHandler);
      resizeHandler = null;
    }
    clearTimeout(resizeTimer);
  }

  function hasAnyVisualSetting(settings) {
    return settings[STORAGE_ENABLED] || settings[STORAGE_FONT_ENABLED];
  }

  function setRootState(settings) {
    document.documentElement.setAttribute(ROOT_ATTR, settings[STORAGE_ENABLED] ? 'on' : 'off');
    document.documentElement.setAttribute(FONT_ATTR, settings[STORAGE_FONT_ENABLED] ? 'on' : 'off');

    if (hasAnyVisualSetting(settings)) {
      syncStyle(settings);
    } else {
      removeStyle();
    }
  }

  function apply(settings) {
    applyRun += 1;
    const run = applyRun;
    if (mo) {
      mo.disconnect();
      mo = null;
    }
    clearTimeout(debounceTimer);
    removeRescanListeners();
    setRootState(settings);

    if (!settings[STORAGE_ENABLED] && document.body) {
      walkAndProcess(document.body, false);
    }

    if (settings[STORAGE_ENABLED] && !supportsBorderShape && !warnedUnsupported) {
      warnedUnsupported = true;
      console.warn(
        '[Sketchy Web] border-shape is not supported in this browser. Borders will get sketch color and weight, but not the wobbly shape.',
      );
    }

    const needsDomWatch = settings[STORAGE_ENABLED];
    if (!needsDomWatch) return;

    if (!document.body) {
      setTimeout(() => {
        if (run === applyRun) apply(settings);
      }, 250);
      return;
    }

    walkAndProcess(document.body, true);

    rescanHandler = () => {
      if (run !== applyRun) return;
      walkAndProcess(document.body, true);
    };
    queueIdle(rescanHandler);
    window.addEventListener('load', rescanHandler, { once: true });

    resizeHandler = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (run !== applyRun) return;
        walkAndProcess(document.body, true);
      }, 400);
    };
    window.addEventListener('resize', resizeHandler);

    const pendingRoots = new Set();
    const pendingElements = new Set();
    let updateScheduled = false;

    function processPending() {
      if (run !== applyRun) return;
      
      for (const el of pendingElements) {
        processElement(el, true);
      }
      pendingElements.clear();

      if (pendingRoots.size) {
        const rootsArray = Array.from(pendingRoots);
        pendingRoots.clear();
        queueWalkChunked(rootsArray, true, run);
      }

      updateScheduled = false;
    }

    mo = new MutationObserver((mutations) => {
      if (!settings[STORAGE_ENABLED]) return;

      for (const m of mutations) {
        if (m.type === 'attributes' && m.target.nodeType === Node.ELEMENT_NODE) {
          pendingElements.add(m.target);
        } else if (m.type === 'childList') {
          for (const n of m.addedNodes) {
            if (n.nodeType === Node.ELEMENT_NODE) {
              pendingRoots.add(n);
            }
          }
        }
      }

      if (!updateScheduled) {
        updateScheduled = true;
        setTimeout(processPending, 60);
      }
    });

    mo.observe(document.body, { attributeFilter: ['class'], attributes: true, childList: true, subtree: true });
  }

  function readStorageAndApply() {
    chrome.storage.local.get(DEFAULT_SETTINGS, (r) => {
      apply({ ...DEFAULT_SETTINGS, ...r });
    });
  }

  // Load and subscribe to storage settings
  readStorageAndApply();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (!STORAGE_KEYS.some((key) => Object.prototype.hasOwnProperty.call(changes, key))) return;
    readStorageAndApply();
  });
})();
