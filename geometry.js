// geometry.js - Exact SVG shapes & area-accurate volume-to-height mapping
// for "Đo bằng mắt" (5 Big flasks, 10 Small flasks, 1 Sample flask)

(function (global) {
  'use strict';

  /**
   * Build a high-resolution lookup table from a half-width profile function.
   * For a body spanning y in [yBottom, yTop] (SVG coords: yTop < yBottom),
   * height parameter h in [0, 1] maps to y = yBottom - h * (yBottom - yTop).
   *
   * Returns { sampleCount, cdf, totalArea, halfWidthAtH(h), hFromFrac(f), yFromFrac(f), fracFromY(y) }
   */
  function buildProfileTable(yBottom, yTop, halfWidthFn, sampleCount = 240) {
    const height = yBottom - yTop;
    const widths = new Float64Array(sampleCount + 1);
    const cdf = new Float64Array(sampleCount + 1);

    for (let i = 0; i <= sampleCount; i++) {
      const h = i / sampleCount;
      widths[i] = Math.max(0, halfWidthFn(h));
    }

    let acc = 0;
    cdf[0] = 0;
    for (let i = 1; i <= sampleCount; i++) {
      acc += (widths[i - 1] + widths[i]) * 0.5 * (height / sampleCount);
      cdf[i] = acc;
    }

    const totalArea = acc || 1;

    function halfWidthAtH(h) {
      const clamped = Math.max(0, Math.min(1, h));
      return Math.max(0, halfWidthFn(clamped));
    }

    function fracFromH(h) {
      const clamped = Math.max(0, Math.min(1, h));
      const idx = clamped * sampleCount;
      const i0 = Math.floor(idx);
      const i1 = Math.min(sampleCount, i0 + 1);
      const t = idx - i0;
      const area = cdf[i0] + (cdf[i1] - cdf[i0]) * t;
      return area / totalArea;
    }

    function hFromFrac(f) {
      const clamped = Math.max(0, Math.min(1, f));
      const target = clamped * totalArea;
      let lo = 0;
      let hi = sampleCount;
      while (lo < hi - 1) {
        const mid = (lo + hi) >> 1;
        if (cdf[mid] < target) lo = mid;
        else hi = mid;
      }
      const a0 = cdf[lo];
      const a1 = cdf[hi];
      const t = a1 > a0 ? (target - a0) / (a1 - a0) : 0;
      return (lo + t) / sampleCount;
    }

    function yFromFrac(f) {
      const h = hFromFrac(f);
      return yBottom - h * height;
    }

    function fracFromY(y) {
      const h = (yBottom - y) / height;
      return fracFromH(h);
    }

    function wallBoundsAtY(cx, y) {
      const h = Math.max(0, Math.min(1, (yBottom - y) / height));
      const hw = halfWidthAtH(h);
      return { left: cx - hw, right: cx + hw, width: hw * 2 };
    }

    return {
      yBottom,
      yTop,
      height,
      totalArea,
      halfWidthAtH,
      fracFromH,
      hFromFrac,
      yFromFrac,
      fracFromY,
      wallBoundsAtY,
    };
  }

  /**
   * Build a smooth SVG path for a symmetric flask body (plus optional neck)
   * from a half-width function.
   */
  function buildSymmetricBodyPath(cx, yBottom, yTop, halfWidthFn, steps = 72) {
    const height = yBottom - yTop;
    const ptsRight = [];
    const ptsLeft = [];
    for (let i = 0; i <= steps; i++) {
      const h = i / steps;
      const y = yBottom - h * height;
      const hw = Math.max(0.5, halfWidthFn(h));
      ptsRight.push([cx + hw, y]);
      ptsLeft.push([cx - hw, y]);
    }
    let d = `M ${ptsLeft[steps][0].toFixed(2)} ${ptsLeft[steps][1].toFixed(2)} `;
    for (let i = steps - 1; i >= 0; i--) {
      d += `L ${ptsLeft[i][0].toFixed(2)} ${ptsLeft[i][1].toFixed(2)} `;
    }
    for (let i = 0; i <= steps; i++) {
      d += `L ${ptsRight[i][0].toFixed(2)} ${ptsRight[i][1].toFixed(2)} `;
    }
    d += 'Z';
    return d;
  }

  /**
   * Full closed outline path of neck + body for crisp glass stroke.
   */
  function buildFlaskOutlinePath(cx, neckTop, neckBottom, neckHalfW, bodyBottom, bodyHalfWidthFn, steps = 72) {
    const height = bodyBottom - neckBottom;
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i <= steps; i++) {
      const h = i / steps;
      const y = bodyBottom - h * height;
      const hw = Math.max(0.5, bodyHalfWidthFn(h));
      leftPts.push([cx - hw, y]);
      rightPts.push([cx + hw, y]);
    }

    // Start top-left of neck, go down neck, along left body wall, across bottom, up right body wall, up right neck wall
    let d = `M ${(cx - neckHalfW).toFixed(2)} ${neckTop.toFixed(2)} `;
    d += `L ${(cx - neckHalfW).toFixed(2)} ${neckBottom.toFixed(2)} `;
    for (let i = steps; i >= 0; i--) {
      d += `L ${leftPts[i][0].toFixed(2)} ${leftPts[i][1].toFixed(2)} `;
    }
    for (let i = 0; i <= steps; i++) {
      d += `L ${rightPts[i][0].toFixed(2)} ${rightPts[i][1].toFixed(2)} `;
    }
    d += `L ${(cx + neckHalfW).toFixed(2)} ${neckBottom.toFixed(2)} `;
    d += `L ${(cx + neckHalfW).toFixed(2)} ${neckTop.toFixed(2)} `;
    return d;
  }

  // Linearly interpolate between polygon vertices (in h space [0,1])
  function polyHalfWidth(vertices) {
    // vertices: array of [h, hw] sorted by h ascending
    return function (h) {
      if (h <= vertices[0][0]) return vertices[0][1];
      const last = vertices[vertices.length - 1];
      if (h >= last[0]) return last[1];
      for (let i = 0; i < vertices.length - 1; i++) {
        const [h0, w0] = vertices[i];
        const [h1, w1] = vertices[i + 1];
        if (h >= h0 && h <= h1) {
          const t = h1 > h0 ? (h - h0) / (h1 - h0) : 0;
          return w0 + (w1 - w0) * t;
        }
      }
      return last[1];
    };
  }

  // ==========================================================
  // 5 BIG FLASKS (13000 - 17000 ml), square neck
  // ViewBox: 0 0 220 190
  // ==========================================================
  const BIG_VIEW = { w: 220, h: 190, cx: 110, neckTop: 12, neckBottom: 44, neckHalfW: 22, bodyBottom: 176 };

  const BIG_PROFILES = [
    {
      id: 'big-circle',
      name: 'Tròn',
      capacity: 13000,
      color: '#38bdf8',
      hw: (h) => {
        const r = 64;
        const dy = (h - 0.5) * 2 * r;
        const raw = Math.sqrt(Math.max(0, r * r - dy * dy));
        // Blend smoothly near neck attachment at very top
        if (h > 0.94) {
          const t = (h - 0.94) / 0.06;
          return raw * (1 - t) + BIG_VIEW.neckHalfW * t;
        }
        if (h < 0.06) {
          // slightly flattened stable base
          return Math.max(22, raw);
        }
        return raw;
      },
    },
    {
      id: 'big-square',
      name: 'Vuông',
      capacity: 14000,
      color: '#22d3ee',
      hw: (h) => {
        if (h > 0.985) return 58;
        return 58;
      },
    },
    {
      id: 'big-rect',
      name: 'Chữ nhật',
      capacity: 15000,
      color: '#0ea5e9',
      hw: () => 74,
    },
    {
      id: 'big-pentagon',
      name: 'Ngũ giác',
      capacity: 16000,
      color: '#2dd4bf',
      // Flat bottom pentagon widening to shoulder at h=0.62, tapering to neck
      hw: polyHalfWidth([
        [0.0, 44],
        [0.62, 72],
        [1.0, BIG_VIEW.neckHalfW],
      ]),
    },
    {
      id: 'big-hexagon',
      name: 'Lục giác',
      capacity: 17000,
      color: '#60a5fa',
      // Flat bottom/top hexagon widest at mid-height
      hw: polyHalfWidth([
        [0.0, 40],
        [0.5, 74],
        [1.0, 40],
      ]),
    },
  ];

  const BIG_FLASKS = BIG_PROFILES.map((p) => {
    const profile = buildProfileTable(BIG_VIEW.bodyBottom, BIG_VIEW.neckBottom, p.hw, 260);
    return {
      ...p,
      view: BIG_VIEW,
      profile,
      bodyPath: buildSymmetricBodyPath(BIG_VIEW.cx, BIG_VIEW.bodyBottom, BIG_VIEW.neckBottom, p.hw, 72),
      outlinePath: buildFlaskOutlinePath(
        BIG_VIEW.cx,
        BIG_VIEW.neckTop,
        BIG_VIEW.neckBottom,
        BIG_VIEW.neckHalfW,
        BIG_VIEW.bodyBottom,
        p.hw,
        72
      ),
    };
  });

  // ==========================================================
  // 10 SMALL FLASKS (910 - 1000 ml), tall rectangular neck (10%)
  // ViewBox: 0 0 120 175
  // Body holds 0%..90%, Neck holds 90%..100%
  // ==========================================================
  const SMALL_VIEW = {
    w: 120,
    h: 175,
    cx: 60,
    neckTop: 10,
    neckBottom: 62, // 52px tall slim neck for easy dragging!
    neckHalfW: 11,
    bodyBottom: 162, // 100px tall body
  };

  const SMALL_PROFILES = [
    {
      id: 'small-triangle',
      name: 'Tam giác',
      capacity: 910,
      hw: polyHalfWidth([
        [0.0, 44],
        [1.0, SMALL_VIEW.neckHalfW],
      ]),
    },
    {
      id: 'small-square',
      name: 'Vuông',
      capacity: 920,
      hw: () => 36,
    },
    {
      id: 'small-rect',
      name: 'Chữ nhật',
      capacity: 930,
      hw: () => 45,
    },
    {
      id: 'small-pentagon',
      name: 'Ngũ giác',
      capacity: 940,
      hw: polyHalfWidth([
        [0.0, 28],
        [0.58, 46],
        [1.0, SMALL_VIEW.neckHalfW],
      ]),
    },
    {
      id: 'small-hexagon',
      name: 'Lục giác',
      capacity: 950,
      hw: polyHalfWidth([
        [0.0, 26],
        [0.5, 46],
        [1.0, 26],
      ]),
    },
    {
      id: 'small-trapezoid',
      name: 'Hình thang',
      capacity: 960,
      hw: polyHalfWidth([
        [0.0, 46],
        [1.0, 24],
      ]),
    },
    {
      id: 'small-semicircle',
      name: 'Bán nguyệt',
      capacity: 970,
      // Flat top dome (semicircle hanging down)
      hw: (h) => {
        const r = 46;
        const t = Math.max(0, Math.min(1, h));
        // Semi-ellipse curving inward towards bottom
        const raw = r * Math.sqrt(Math.max(0.06, 1 - Math.pow(1 - t, 2)));
        return raw;
      },
    },
    {
      id: 'small-circle',
      name: 'Tròn',
      capacity: 980,
      hw: (h) => {
        const r = 44;
        const dy = (h - 0.5) * 2 * r;
        const raw = Math.sqrt(Math.max(0, r * r - dy * dy));
        if (h < 0.08) return Math.max(18, raw);
        if (h > 0.92) {
          const t = (h - 0.92) / 0.08;
          return raw * (1 - t) + SMALL_VIEW.neckHalfW * t;
        }
        return raw;
      },
    },
    {
      id: 'small-double-circle',
      name: 'Tròn 2 tầng',
      capacity: 990,
      hw: (h) => {
        // Bottom bulb centered at h=0.28, top bulb centered at h=0.72
        if (h <= 0.5) {
          const local = (h - 0.25) / 0.25; // -1..1
          const r = 44;
          const raw = r * Math.sqrt(Math.max(0, 1 - local * local * 0.92));
          if (h < 0.06) return Math.max(18, raw);
          return Math.max(17, raw);
        } else {
          const local = (h - 0.75) / 0.25; // -1..1
          const r = 34;
          const raw = r * Math.sqrt(Math.max(0, 1 - local * local * 0.92));
          if (h > 0.93) {
            const t = (h - 0.93) / 0.07;
            return Math.max(SMALL_VIEW.neckHalfW, raw * (1 - t) + SMALL_VIEW.neckHalfW * t);
          }
          return Math.max(17, raw);
        }
      },
    },
    {
      id: 'small-oval',
      name: 'Oval',
      capacity: 1000,
      hw: (h) => {
        const local = (h - 0.5) * 2; // -1..1
        const rx = 38;
        const raw = rx * Math.sqrt(Math.max(0, 1 - local * local * 0.96));
        if (h < 0.07) return Math.max(16, raw);
        if (h > 0.93) {
          const t = (h - 0.93) / 0.07;
          return raw * (1 - t) + SMALL_VIEW.neckHalfW * t;
        }
        return raw;
      },
    },
  ];

  const SMALL_FLASKS = SMALL_PROFILES.map((p) => {
    const profile = buildProfileTable(SMALL_VIEW.bodyBottom, SMALL_VIEW.neckBottom, p.hw, 240);
    return {
      ...p,
      view: SMALL_VIEW,
      profile,
      bodyPath: buildSymmetricBodyPath(SMALL_VIEW.cx, SMALL_VIEW.bodyBottom, SMALL_VIEW.neckBottom, p.hw, 72),
      outlinePath: buildFlaskOutlinePath(
        SMALL_VIEW.cx,
        SMALL_VIEW.neckTop,
        SMALL_VIEW.neckBottom,
        SMALL_VIEW.neckHalfW,
        SMALL_VIEW.bodyBottom,
        p.hw,
        72
      ),
    };
  });

  /**
   * Convert a small flask capacity fraction [0..1] to SVG y coordinate.
   * 0%..90% maps to body using exact area profile; 90%..100% maps linearly to neck.
   */
  function smallYFromPct(flask, pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    const v = flask.view;
    if (clamped >= 90) {
      const neckFrac = (clamped - 90) / 10; // 0..1
      return v.neckBottom - neckFrac * (v.neckBottom - v.neckTop);
    }
    const bodyFrac = clamped / 90;
    return flask.profile.yFromFrac(bodyFrac);
  }

  /**
   * Convert an SVG y coordinate on a small flask to capacity fraction [0..100].
   */
  function smallPctFromY(flask, y) {
    const v = flask.view;
    if (y <= v.neckBottom) {
      const neckFrac = (v.neckBottom - y) / (v.neckBottom - v.neckTop);
      return Math.max(90, Math.min(100, 90 + neckFrac * 10));
    }
    const bodyFrac = flask.profile.fracFromY(y);
    return Math.max(0, Math.min(90, bodyFrac * 90));
  }

  /**
   * Wall bounds [left, right] at y for a small flask (either in neck or body).
   */
  function smallBoundsAtY(flask, y) {
    const v = flask.view;
    if (y <= v.neckBottom + 0.5) {
      return { left: v.cx - v.neckHalfW, right: v.cx + v.neckHalfW, width: v.neckHalfW * 2 };
    }
    return flask.profile.wallBoundsAtY(v.cx, y);
  }

  /**
   * Convert a big flask capacity fraction [0..100] to SVG y coordinate.
   * The body holds 0..100% of the big flask's rated capacity up to the neck divider.
   */
  function bigYFromPct(flask, pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    return flask.profile.yFromFrac(clamped / 100);
  }

  function bigPctFromY(flask, y) {
    return Math.max(0, Math.min(100, flask.profile.fracFromY(y) * 100));
  }

  function bigBoundsAtY(flask, y) {
    return flask.profile.wallBoundsAtY(flask.view.cx, y);
  }

  // ==========================================================
  // LEVEL / COMBINATION SYSTEM: 2^10 - 1 = 1023 Stages
  // ==========================================================
  const LEVEL_STARTS = [];
  const LEVEL_COUNTS = [];
  function nCk(n, k) {
    if (k < 0 || k > n) return 0;
    let res = 1;
    for (let i = 1; i <= k; i++) {
      res = (res * (n - i + 1)) / i;
    }
    return Math.round(res);
  }

  let running = 1;
  for (let lv = 1; lv <= 10; lv++) {
    const count = nCk(10, lv);
    LEVEL_STARTS[lv] = running;
    LEVEL_COUNTS[lv] = count;
    running += count;
  }

  function getStageInfo(stageNumber) {
    const stage = Math.max(1, Math.min(1023, stageNumber));
    let level = 1;
    for (let lv = 1; lv <= 10; lv++) {
      if (stage >= LEVEL_STARTS[lv] && stage < LEVEL_STARTS[lv] + LEVEL_COUNTS[lv]) {
        level = lv;
        break;
      }
    }
    const offset = stage - LEVEL_STARTS[level]; // 0-based within level
    const indices = unrankCombination(10, level, offset);
    const smallSafePct = 90 + level; // Level 1 -> 91%, ..., Level 10 -> 100%
    const sampleSafePct = 110 - level * 10; // Level 1 -> 100%, ..., Level 10 -> 10%
    return {
      stage,
      level,
      offset,
      levelCount: LEVEL_COUNTS[level],
      indices,
      smallSafePct,
      sampleSafePct,
    };
  }

  // Deterministic lexicographical unranking of k-combinations from [0..n-1]
  function unrankCombination(n, k, rank) {
    const result = [];
    let x = 0;
    let r = rank;
    for (let i = 0; i < k; i++) {
      const remaining = k - i - 1;
      while (x < n) {
        const count = nCk(n - x - 1, remaining);
        if (r < count) {
          result.push(x);
          x++;
          break;
        }
        r -= count;
        x++;
      }
    }
    return result;
  }

  global.Geometry = {
    BIG_VIEW,
    BIG_FLASKS,
    SMALL_VIEW,
    SMALL_FLASKS,
    smallYFromPct,
    smallPctFromY,
    smallBoundsAtY,
    bigYFromPct,
    bigPctFromY,
    bigBoundsAtY,
    getStageInfo,
    LEVEL_STARTS,
    LEVEL_COUNTS,
    TOTAL_STAGES: 1023,
  };
})(window);
