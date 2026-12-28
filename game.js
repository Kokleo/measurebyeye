// game.js - Main controller for "Measure by Eye" (English edition)

(function () {
  'use strict';

  const G = window.Geometry;
  const S = window.Sound;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STAGE_TIME_SEC = 60;
  const MAX_HEARTS = 5;
  const FREE_MIN_PCT = 2; // Strictly > 1% of small flask capacity
  const SAVE_KEY = 'measureByEye_save_v2';
  const SETTINGS_KEY = 'measureByEye_settings_v2';

  // Crisp monochrome vector speaker icons matching the Home icon style
  const ICON_VOL_ON = `
    <svg viewBox="0 0 24 24" class="hud-svg-icon" aria-hidden="true">
      <path d="M4.5 9.5H8l4.5-4v13l-4.5-4H4.5z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
      <path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.4a7.8 7.8 0 0 1 0 11.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    </svg>`;
  const ICON_VOL_OFF = `
    <svg viewBox="0 0 24 24" class="hud-svg-icon" aria-hidden="true">
      <path d="M4.5 9.5H8l4.5-4v13l-4.5-4H4.5z" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linejoin="round"/>
      <path d="M16.2 9.2l4.6 5.6M20.8 9.2l-4.6 5.6" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/>
    </svg>`;

  // Cache for loaded JSON level packs (data/level{k}.json)
  const levelPackCache = {};

  // ==========================================================
  // STATE
  // ==========================================================
  const state = {
    mode: 'normal', // 'normal' | 'free'
    stage: 1,
    level: 1,
    score: 0,
    hearts: MAX_HEARTS,
    timeLeft: STAGE_TIME_SEC,
    timerId: null,
    // 'menu' | 'ready' (START button shown, locked) | 'playing' (GO shown, active) | 'pouring' | 'modal'
    phase: 'menu',

    bigFlask: null,
    bigPct: 99,
    bigWaterPct: 99,
    bigRefs: null,

    smallEntries: [],
    sampleSafePct: 100,
    sampleRefs: null,

    countdownToken: 0,
    pourToken: 0,
    activeTweens: new Set(),
    lastDragTickTime: 0,
    adIntervalId: null,
    confettiParticles: [],
    confettiAnimId: null,
    confettiTimeoutId: null,
    hasUnsavedGame: false,
  };

  // ==========================================================
  // DOM REFERENCES
  // ==========================================================
  const el = {
    menuScreen: document.getElementById('menu-screen'),
    gameScreen: document.getElementById('game-screen'),
    btnModeNormal: document.getElementById('btn-mode-normal'),
    btnModeFree: document.getElementById('btn-mode-free'),
    btnPlay: document.getElementById('btn-play'),
    btnGuide: document.getElementById('btn-guide'),
    btnMenuVolume: document.getElementById('btn-menu-volume'),
    menuVolIcon: document.getElementById('menu-vol-icon'),

    btnHome: document.getElementById('btn-home'),
    btnGameVolume: document.getElementById('btn-game-volume'),
    gameVolIcon: document.getElementById('game-vol-icon'),
    hudScore: document.getElementById('hud-score'),
    hudTimer: document.getElementById('hud-timer'),
    hudTimerCell: document.querySelector('.hud-timer-cell'),
    hudLevel: document.getElementById('hud-level'),
    hudStage: document.getElementById('hud-stage'),
    hudHearts: document.getElementById('hud-hearts'),

    modeBadge: document.getElementById('mode-badge'),
    countdownBanner: document.getElementById('countdown-banner'),
    bigFlaskHost: document.getElementById('big-flask-host'),
    samplePanel: document.getElementById('sample-flask-panel'),
    sampleHost: document.getElementById('sample-flask-host'),
    noteSmallSafe: document.getElementById('note-small-safe'),
    noteSampleSafe: document.getElementById('note-sample-safe'),
    btnGo: document.getElementById('btn-go'),
    funnelLabel: document.getElementById('funnel-label'),
    pourOverlay: document.getElementById('pour-overlay'),
    smallRows: document.getElementById('small-rows'),
    playfield: document.getElementById('playfield'),

    fxCanvas: document.getElementById('fx-canvas'),

    // Modals
    modalPlayChoice: document.getElementById('modal-play-choice'),
    saveSummary: document.getElementById('save-summary'),
    btnContinueGame: document.getElementById('btn-continue-game'),
    btnNewGame: document.getElementById('btn-new-game'),

    modalSave: document.getElementById('modal-save'),
    btnSaveYes: document.getElementById('btn-save-yes'),
    btnSaveNo: document.getElementById('btn-save-no'),

    modalVolume: document.getElementById('modal-volume'),
    sliderBgm: document.getElementById('slider-bgm'),
    sliderSfx: document.getElementById('slider-sfx'),
    valBgm: document.getElementById('val-bgm'),
    valSfx: document.getElementById('val-sfx'),
    btnToggleMute: document.getElementById('btn-toggle-mute'),

    modalGuide: document.getElementById('modal-guide'),

    modalFail: document.getElementById('modal-fail'),
    failReason: document.getElementById('fail-reason'),
    failHearts: document.getElementById('fail-hearts'),
    btnRetryStage: document.getElementById('btn-retry-stage'),
    btnFailMenu: document.getElementById('btn-fail-menu'),

    modalSuccess: document.getElementById('modal-success'),
    successIcon: document.getElementById('success-icon'),
    successTierText: document.getElementById('success-tier-text'),
    successMult: document.getElementById('success-mult'),
    sbTime: document.getElementById('sb-time'),
    sbMult: document.getElementById('sb-mult'),
    sbTotal: document.getElementById('sb-total'),
    successDetail: document.getElementById('success-detail'),
    btnNextStage: document.getElementById('btn-next-stage'),

    modalGameOver: document.getElementById('modal-gameover'),
    btnWatchAd: document.getElementById('btn-watch-ad'),
    btnGameOverHome: document.getElementById('btn-gameover-home'),

    modalAd: document.getElementById('modal-ad'),
    adCountdown: document.getElementById('ad-countdown'),
    adProgressBar: document.getElementById('ad-progress-bar'),
    btnAdClaim: document.getElementById('btn-ad-claim'),
  };

  function svgEl(tag, attrs = {}) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    return node;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function maybePlayDragTick() {
    const now = performance.now();
    if (now - state.lastDragTickTime > 75) {
      state.lastDragTickTime = now;
      S.playDragTick();
    }
  }

  // ==========================================================
  // JSON LEVEL PACK LOADER (with offline file:// fallback)
  // ==========================================================
  async function getStageData(stageNum) {
    const fallback = G.getStageInfo(stageNum);
    const lv = fallback.level;
    try {
      if (!levelPackCache[lv] && location.protocol.startsWith('http')) {
        const res = await fetch(`data/level${lv}.json`);
        if (res.ok) levelPackCache[lv] = await res.json();
      }
      const pack = levelPackCache[lv];
      if (pack && Array.isArray(pack.stages)) {
        const found = pack.stages.find((s) => s.stage === fallback.stage);
        if (found) {
          return {
            stage: found.stage,
            level: found.level,
            indices: found.smallFlaskIndices,
            smallSafePct: found.smallSafePct,
            sampleSafePct: found.sampleSafePct,
          };
        }
      }
    } catch (_) {
      // Offline / file:// fallback to built-in combinadics
    }
    return fallback;
  }

  // ==========================================================
  // SAVE / SETTINGS
  // ==========================================================
  function saveSettings() {
    try {
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          mode: state.mode,
          bgm: Math.round(S.bgmVolume * 100),
          sfx: Math.round(S.sfxVolume * 100),
        })
      );
    } catch (_) {}
  }

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (raw.mode === 'free' || raw.mode === 'normal') setMode(raw.mode, false);
      if (typeof raw.bgm === 'number') {
        el.sliderBgm.value = String(raw.bgm);
        S.setBgmVolume(raw.bgm / 100);
        el.valBgm.textContent = `${raw.bgm}%`;
      }
      if (typeof raw.sfx === 'number') {
        el.sliderSfx.value = String(raw.sfx);
        S.setSfxVolume(raw.sfx / 100);
        el.valSfx.textContent = `${raw.sfx}%`;
      }
    } catch (_) {}
  }

  function saveGameState() {
    try {
      localStorage.setItem(
        SAVE_KEY,
        JSON.stringify({
          mode: state.mode,
          stage: state.stage,
          level: state.level,
          score: state.score,
          hearts: state.hearts > 0 ? state.hearts : MAX_HEARTS,
          savedAt: Date.now(),
        })
      );
      state.hasUnsavedGame = false;
    } catch (_) {}
  }

  function loadSavedGame() {
    try {
      const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
      if (!raw || !raw.stage) return null;
      return raw;
    } catch (_) {
      return null;
    }
  }

  // ==========================================================
  // SCREEN & MODAL HELPERS
  // ==========================================================
  function showScreen(name) {
    el.menuScreen.classList.toggle('active', name === 'menu');
    el.gameScreen.classList.toggle('active', name === 'game');
  }

  function openModal(modal) { modal.classList.remove('hidden'); }
  function closeModal(modal) { modal.classList.add('hidden'); }
  function closeAllModals() {
    [
      el.modalPlayChoice,
      el.modalSave,
      el.modalVolume,
      el.modalGuide,
      el.modalFail,
      el.modalSuccess,
      el.modalGameOver,
      el.modalAd,
    ].forEach(closeModal);
  }

  function setMode(mode, persist = true) {
    state.mode = mode;
    el.btnModeNormal.classList.toggle('active', mode === 'normal');
    el.btnModeFree.classList.toggle('active', mode === 'free');
    if (persist) saveSettings();
  }

  function updateVolumeIcons() {
    const isOff = S.muted || (S.bgmVolume === 0 && S.sfxVolume === 0);
    const svg = isOff ? ICON_VOL_OFF : ICON_VOL_ON;
    el.menuVolIcon.innerHTML = svg;
    el.gameVolIcon.innerHTML = svg;
    el.btnToggleMute.textContent = S.muted ? 'Unmute All' : 'Mute All';
  }

  // ==========================================================
  // HUD & TIMER
  // ==========================================================
  function updateHud() {
    el.hudScore.textContent = String(state.score);
    el.hudLevel.textContent = String(state.level);
    el.hudStage.textContent = String(state.stage);
    el.hudTimer.textContent = formatTime(state.timeLeft);
    el.hudTimerCell.classList.toggle('danger', state.timeLeft <= 10 && state.phase === 'playing');

    el.modeBadge.textContent = state.mode === 'free' ? 'Free' : 'Normal';
    el.modeBadge.classList.toggle('free', state.mode === 'free');

    const heartNodes = el.hudHearts.querySelectorAll('.heart');
    heartNodes.forEach((h, i) => {
      const alive = i < state.hearts;
      h.classList.toggle('active', alive);
      h.classList.toggle('lost', !alive);
    });
  }

  function setFunnelMode() {
    el.btnGo.classList.remove('state-start');
    el.btnGo.classList.add('state-go');
    el.funnelLabel.textContent = 'GO';
    el.btnGo.setAttribute('aria-label', 'Pour Water');
  }

  function cancelCountdown() {
    state.countdownToken += 1;
    el.countdownBanner.classList.add('hidden');
    el.countdownBanner.classList.remove('go-red');
  }

  function stopAdTimer() {
    if (state.adIntervalId) {
      clearInterval(state.adIntervalId);
      state.adIntervalId = null;
    }
  }

  function stopConfetti() {
    if (state.confettiTimeoutId) {
      clearTimeout(state.confettiTimeoutId);
      state.confettiTimeoutId = null;
    }
    if (state.confettiAnimId) {
      cancelAnimationFrame(state.confettiAnimId);
      state.confettiAnimId = null;
    }
    state.confettiParticles.length = 0;
    const ctx = el.fxCanvas.getContext('2d');
    if (ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, el.fxCanvas.width, el.fxCanvas.height);
    }
  }

  function cancelActiveAnimations() {
    state.pourToken += 1;
    state.activeTweens.forEach((id) => cancelAnimationFrame(id));
    state.activeTweens.clear();
  }

  async function runStartCountdown() {
    const token = ++state.countdownToken;
    state.phase = 'countdown';
    el.btnGo.disabled = true;
    updateBigFlaskVisuals();
    state.smallEntries.forEach(updateSmallFlaskVisual);

    const banner = el.countdownBanner;
    banner.classList.remove('hidden', 'go-red');

    for (let s = 3; s >= 1; s--) {
      if (state.countdownToken !== token) return;
      S.playCountdownTick(false);
      banner.innerHTML = `Starting in: <span class="countdown-num">${s}</span> s`;
      await sleep(900);
    }

    if (state.countdownToken !== token) return;
    // Completely hide & clear "Starting in..." first so "Start!" never morphs or jumps
    banner.classList.add('hidden');
    banner.textContent = '';
    await sleep(240);

    if (state.countdownToken !== token) return;
    banner.classList.add('go-red');
    banner.innerHTML = '<span class="start-pop">Start!</span>';
    // Force layout before revealing so Start! paints dead-center on its very first frame
    void banner.offsetWidth;
    S.playCountdownTick(true);
    banner.classList.remove('hidden');
    await sleep(950);

    if (state.countdownToken !== token) return;
    banner.classList.add('hidden');
    banner.classList.remove('go-red');
    state.phase = 'playing';
    el.btnGo.disabled = false;
    updateBigFlaskVisuals();
    state.smallEntries.forEach(updateSmallFlaskVisual);
    startTimer();
  }

  function stopTimer() {
    if (state.timerId) {
      clearInterval(state.timerId);
      state.timerId = null;
    }
  }

  function startTimer() {
    stopTimer();
    updateHud();
    state.timerId = setInterval(() => {
      if (state.phase !== 'playing') return;
      state.timeLeft -= 1;
      updateHud();
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        stopTimer();
        handleFail("Time's up!");
      }
    }, 1000);
  }

  // ==========================================================
  // BIG FLASK RENDERING (2x thicker border, no shape label)
  // ==========================================================
  function renderBigFlask() {
    const f = state.bigFlask;
    const v = f.view;
    el.bigFlaskHost.innerHTML = '';

    const clipId = `clip-big-${f.id}`;
    const gradId = `grad-big-${f.id}`;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${v.w} ${v.h}`,
      role: 'img',
      'aria-label': `Big flask ${f.capacity} ml`,
    });

    const defs = svgEl('defs');
    const clip = svgEl('clipPath', { id: clipId });
    clip.appendChild(svgEl('path', { d: f.bodyPath }));
    defs.appendChild(clip);

    const grad = svgEl('linearGradient', { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0369a1' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    svg.appendChild(svgEl('path', { d: f.bodyPath, fill: 'rgba(224,242,254,0.12)' }));
    svg.appendChild(
      svgEl('rect', {
        x: v.cx - v.neckHalfW,
        y: v.neckTop,
        width: v.neckHalfW * 2,
        height: v.neckBottom - v.neckTop,
        fill: 'rgba(224,242,254,0.10)',
      })
    );

    const waterGroup = svgEl('g', { 'clip-path': `url(#${clipId})` });
    const waterRect = svgEl('rect', {
      x: 0,
      y: v.bodyBottom,
      width: v.w,
      height: v.h,
      fill: `url(#${gradId})`,
      opacity: '0.92',
    });
    const waterSurface = svgEl('line', {
      x1: 0,
      y1: v.bodyBottom,
      x2: v.w,
      y2: v.bodyBottom,
      stroke: '#bae6fd',
      'stroke-width': 3,
      opacity: '0.95',
    });
    waterGroup.appendChild(waterRect);
    waterGroup.appendChild(waterSurface);
    svg.appendChild(waterGroup);

    const capText = svgEl('text', {
      x: v.cx,
      y: (v.neckBottom + v.bodyBottom) * 0.56,
      class: 'flask-cap-label',
      'font-size': '21',
    });
    capText.textContent = `${f.capacity}`;
    svg.appendChild(capText);

    const topBounds = G.bigBoundsAtY(f, v.neckBottom);
    svg.appendChild(
      svgEl('line', {
        x1: Math.min(v.cx - v.neckHalfW, topBounds.left + 2),
        y1: v.neckBottom,
        x2: Math.max(v.cx + v.neckHalfW, topBounds.right - 2),
        y2: v.neckBottom,
        stroke: 'rgba(255,255,255,0.6)',
        'stroke-width': 2,
        'stroke-dasharray': '4 3',
      })
    );

    // Big Flask border set to 4px
    svg.appendChild(
      svgEl('path', {
        d: f.outlinePath,
        fill: 'none',
        stroke: '#e0f2fe',
        'stroke-width': 4,
        'stroke-linejoin': 'round',
        'stroke-linecap': 'round',
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: v.cx - v.neckHalfW - 5,
        y1: v.neckTop,
        x2: v.cx + v.neckHalfW + 5,
        y2: v.neckTop,
        stroke: '#ffffff',
        'stroke-width': 4.5,
        'stroke-linecap': 'round',
      })
    );

    const ctrlGroup = svgEl('g', { class: 'drag-line-hit' });
    const levelLine = svgEl('line', {
      stroke: '#facc15',
      'stroke-width': 3.5,
      'stroke-linecap': 'round',
    });
    const hitRect = svgEl('rect', { fill: 'transparent', height: 32 });
    const arrowUp = svgEl('path', { fill: '#fef08a', stroke: '#713f12', 'stroke-width': 1 });
    const arrowDown = svgEl('path', { fill: '#fef08a', stroke: '#713f12', 'stroke-width': 1 });
    ctrlGroup.appendChild(hitRect);
    ctrlGroup.appendChild(levelLine);
    ctrlGroup.appendChild(arrowUp);
    ctrlGroup.appendChild(arrowDown);
    svg.appendChild(ctrlGroup);

    el.bigFlaskHost.appendChild(svg);
    state.bigRefs = { svg, waterRect, waterSurface, ctrlGroup, levelLine, hitRect, arrowUp, arrowDown };
    updateBigFlaskVisuals();

    let dragging = false;
    let dragRect = null;
    function setFromClientY(clientY) {
      const rect = dragRect || svg.getBoundingClientRect();
      if (!rect.height) return;
      const svgY = ((clientY - rect.top) / rect.height) * v.h;
      const pct = Math.max(0, Math.min(100, G.bigPctFromY(f, svgY)));
      if (Math.abs(pct - state.bigPct) > 0.25) {
        state.bigPct = pct;
        state.bigWaterPct = pct;
        updateBigFlaskVisuals();
        maybePlayDragTick();
      }
    }

    svg.addEventListener('pointerdown', (e) => {
      if (state.phase !== 'playing') return;
      dragging = true;
      dragRect = svg.getBoundingClientRect();
      svg.setPointerCapture(e.pointerId);
      setFromClientY(e.clientY);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!dragging || state.phase !== 'playing') return;
      setFromClientY(e.clientY);
    });
    const endDrag = () => { dragging = false; dragRect = null; };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
  }

  function updateBigFlaskVisuals() {
    const f = state.bigFlask;
    const v = f.view;
    const r = state.bigRefs;
    if (!r) return;

    const yWater = G.bigYFromPct(f, state.bigWaterPct);
    r.waterRect.setAttribute('y', yWater.toFixed(2));
    r.waterRect.setAttribute('height', Math.max(0, v.bodyBottom - yWater + 4).toFixed(2));
    r.waterSurface.setAttribute('y1', yWater.toFixed(2));
    r.waterSurface.setAttribute('y2', yWater.toFixed(2));
    r.waterSurface.style.opacity = state.bigWaterPct <= 0.3 ? '0' : '0.95';

    const yLine = G.bigYFromPct(f, state.bigPct);
    const bounds = G.bigBoundsAtY(f, yLine);
    r.levelLine.setAttribute('x1', (bounds.left + 2).toFixed(2));
    r.levelLine.setAttribute('x2', (bounds.right - 2).toFixed(2));
    r.levelLine.setAttribute('y1', yLine.toFixed(2));
    r.levelLine.setAttribute('y2', yLine.toFixed(2));

    r.hitRect.setAttribute('x', (v.cx - 80).toFixed(2));
    r.hitRect.setAttribute('y', (yLine - 16).toFixed(2));
    r.hitRect.setAttribute('width', '160');

    const cx = v.cx;
    r.arrowUp.setAttribute(
      'd',
      `M ${cx} ${(yLine - 16).toFixed(1)} L ${cx - 8} ${(yLine - 5).toFixed(1)} L ${cx + 8} ${(yLine - 5).toFixed(1)} Z`
    );
    r.arrowDown.setAttribute(
      'd',
      `M ${cx} ${(yLine + 16).toFixed(1)} L ${cx - 8} ${(yLine + 5).toFixed(1)} L ${cx + 8} ${(yLine + 5).toFixed(1)} Z`
    );

    r.arrowDown.style.display = state.bigPct <= 0.5 ? 'none' : 'block';
    r.arrowUp.style.display = state.bigPct >= 99.5 ? 'none' : 'block';
    r.ctrlGroup.style.opacity = state.phase === 'playing' ? '1' : '0.45';
  }

  // ==========================================================
  // SMALL FLASKS RENDERING (Uniform 5-per-row, centered rows)
  // ==========================================================
  function renderSmallFlasks() {
    el.smallRows.innerHTML = '';
    const count = state.smallEntries.length;

    const row1 = document.createElement('div');
    row1.className = 'small-row';
    const row2 = count > 5 ? document.createElement('div') : null;
    if (row2) row2.className = 'small-row';

    state.smallEntries.forEach((entry, idx) => {
      const f = entry.flask;
      const v = f.view;
      const slot = document.createElement('div');
      slot.className = 'small-flask-slot';

      const clipId = `clip-sm-${idx}-${f.id}`;
      const gradId = `grad-sm-${idx}-${f.id}`;

      const svg = svgEl('svg', {
        viewBox: `0 0 ${v.w} ${v.h}`,
        role: 'img',
        'aria-label': `Small flask ${f.capacity}`,
      });

      const defs = svgEl('defs');
      const clip = svgEl('clipPath', { id: clipId });
      clip.appendChild(
        svgEl('rect', {
          x: v.cx - v.neckHalfW,
          y: v.neckTop,
          width: v.neckHalfW * 2,
          height: v.neckBottom - v.neckTop + 2,
        })
      );
      clip.appendChild(svgEl('path', { d: f.bodyPath }));
      defs.appendChild(clip);

      const grad = svgEl('linearGradient', { id: gradId, x1: 0, y1: 0, x2: 0, y2: 1 });
      grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }));
      grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0284c7' }));
      defs.appendChild(grad);
      svg.appendChild(defs);

      svg.appendChild(
        svgEl('rect', {
          x: v.cx - v.neckHalfW,
          y: v.neckTop,
          width: v.neckHalfW * 2,
          height: v.neckBottom - v.neckTop + 1,
          fill: 'rgba(224,242,254,0.12)',
        })
      );
      svg.appendChild(svgEl('path', { d: f.bodyPath, fill: 'rgba(224,242,254,0.12)' }));

      const waterGroup = svgEl('g', { 'clip-path': `url(#${clipId})` });
      const waterRect = svgEl('rect', {
        x: 0,
        y: v.bodyBottom,
        width: v.w,
        height: v.h,
        fill: `url(#${gradId})`,
        opacity: '0.94',
      });
      const waterSurface = svgEl('line', {
        x1: 0,
        y1: v.bodyBottom,
        x2: v.w,
        y2: v.bodyBottom,
        stroke: '#e0f2fe',
        'stroke-width': 2.5,
      });
      waterGroup.appendChild(waterRect);
      waterGroup.appendChild(waterSurface);
      svg.appendChild(waterGroup);

      // Capacity number ONLY (no unit!) — increased +20% (18 -> 22)
      const capText = svgEl('text', {
        x: v.cx,
        y: (v.neckBottom + v.bodyBottom) * 0.54,
        class: 'flask-cap-label',
        'font-size': '22',
      });
      capText.textContent = `${f.capacity}`;
      svg.appendChild(capText);

      // Body/neck divider (90%)
      svg.appendChild(
        svgEl('line', {
          x1: v.cx - v.neckHalfW,
          y1: v.neckBottom,
          x2: v.cx + v.neckHalfW,
          y2: v.neckBottom,
          stroke: 'rgba(255,255,255,0.48)',
          'stroke-width': 1.8,
          'stroke-dasharray': '2.5 2',
        })
      );

      // Crisp border (>= 2px visually on small phones -> 4 in SVG units)
      svg.appendChild(
        svgEl('path', {
          d: f.outlinePath,
          fill: 'none',
          stroke: '#e0f2fe',
          'stroke-width': 4,
          'stroke-linejoin': 'round',
          'stroke-linecap': 'round',
        })
      );
      svg.appendChild(
        svgEl('line', {
          x1: v.cx - v.neckHalfW - 4,
          y1: v.neckTop,
          x2: v.cx + v.neckHalfW + 4,
          y2: v.neckTop,
          stroke: '#ffffff',
          'stroke-width': 4.4,
          'stroke-linecap': 'round',
        })
      );

      // Safe marker line
      const ySafe = G.smallYFromPct(f, entry.safePct);
      svg.appendChild(
        svgEl('line', {
          x1: v.cx - v.neckHalfW - 4,
          y1: ySafe.toFixed(2),
          x2: v.cx + v.neckHalfW + 4,
          y2: ySafe.toFixed(2),
          stroke: '#fb7185',
          'stroke-width': 2.6,
          'stroke-dasharray': '3 1.5',
        })
      );

      // Draggable yellow line (>= 2px visually -> 4.2 in SVG units) + 2x arrows on the right
      const ctrlGroup = svgEl('g', { class: 'drag-line-hit' });
      const targetLine = svgEl('line', {
        stroke: '#facc15',
        'stroke-width': 4.2,
        'stroke-linecap': 'round',
      });
      const arrowUp = svgEl('path', { fill: '#fef08a', stroke: '#713f12', 'stroke-width': 1 });
      const arrowDown = svgEl('path', { fill: '#fef08a', stroke: '#713f12', 'stroke-width': 1 });
      ctrlGroup.appendChild(targetLine);
      ctrlGroup.appendChild(arrowUp);
      ctrlGroup.appendChild(arrowDown);
      svg.appendChild(ctrlGroup);

      slot.appendChild(svg);
      if (idx < 5) row1.appendChild(slot);
      else if (row2) row2.appendChild(slot);

      entry.slotEl = slot;
      entry.svgRefs = { svg, waterRect, waterSurface, ctrlGroup, targetLine, arrowUp, arrowDown };
      updateSmallFlaskVisual(entry);

      let dragging = false;
      let dragRect = null;
      const minPct = state.mode === 'free' ? FREE_MIN_PCT : entry.safePct;

      function setFromClientY(clientY) {
        const rect = dragRect || svg.getBoundingClientRect();
        if (!rect.height) return;
        const svgY = ((clientY - rect.top) / rect.height) * v.h;
        const pct = Math.max(minPct, Math.min(100, G.smallPctFromY(f, svgY)));
        if (Math.abs(pct - entry.targetPct) > 0.15) {
          entry.targetPct = pct;
          updateSmallFlaskVisual(entry);
          maybePlayDragTick();
        }
      }

      svg.addEventListener('pointerdown', (e) => {
        if (state.phase !== 'playing') return;
        dragging = true;
        dragRect = svg.getBoundingClientRect();
        slot.classList.add('dragging');
        svg.setPointerCapture(e.pointerId);
        setFromClientY(e.clientY);
      });
      svg.addEventListener('pointermove', (e) => {
        if (!dragging || state.phase !== 'playing') return;
        setFromClientY(e.clientY);
      });
      const endDrag = () => {
        dragging = false;
        dragRect = null;
        slot.classList.remove('dragging');
      };
      svg.addEventListener('pointerup', endDrag);
      svg.addEventListener('pointercancel', endDrag);
    });

    el.smallRows.appendChild(row1);
    if (row2) el.smallRows.appendChild(row2);
  }

  function updateSmallFlaskVisual(entry) {
    const f = entry.flask;
    const v = f.view;
    const r = entry.svgRefs;
    if (!r) return;

    const minPct = state.mode === 'free' ? FREE_MIN_PCT : entry.safePct;

    const yWater = G.smallYFromPct(f, entry.waterPct);
    r.waterRect.setAttribute('y', yWater.toFixed(2));
    r.waterRect.setAttribute('height', Math.max(0, v.bodyBottom - yWater + 4).toFixed(2));
    r.waterSurface.setAttribute('y1', yWater.toFixed(2));
    r.waterSurface.setAttribute('y2', yWater.toFixed(2));
    r.waterSurface.style.opacity = entry.waterPct <= 0.4 ? '0' : '0.95';

    const yLine = G.smallYFromPct(f, entry.targetPct);
    const bounds = G.smallBoundsAtY(f, yLine);
    r.targetLine.setAttribute('x1', (bounds.left + 1).toFixed(2));
    r.targetLine.setAttribute('x2', (bounds.right - 1).toFixed(2));
    r.targetLine.setAttribute('y1', yLine.toFixed(2));
    r.targetLine.setAttribute('y2', yLine.toFixed(2));

    // Double-sized yellow arrows on the right side of the neck
    const ax = bounds.right + 16;
    r.arrowUp.setAttribute(
      'd',
      `M ${ax} ${(yLine - 22).toFixed(1)} L ${ax - 11} ${(yLine - 5).toFixed(1)} L ${ax + 11} ${(yLine - 5).toFixed(1)} Z`
    );
    r.arrowDown.setAttribute(
      'd',
      `M ${ax} ${(yLine + 22).toFixed(1)} L ${ax - 11} ${(yLine + 5).toFixed(1)} L ${ax + 11} ${(yLine + 5).toFixed(1)} Z`
    );

    r.arrowDown.style.display = entry.targetPct <= minPct + 0.15 ? 'none' : 'block';
    r.arrowUp.style.display = entry.targetPct >= 99.85 ? 'none' : 'block';
    r.ctrlGroup.style.opacity = state.phase === 'playing' ? '1' : '0.45';
  }

  // ==========================================================
  // TEST FLASK (100 ml) with progressive overflow animation
  // ==========================================================
  function renderSampleFlask() {
    el.sampleHost.innerHTML = '';
    const w = 72;
    const h = 152;
    const rx = 20;
    const rw = 32;
    const topY = 12;
    const botY = 138;

    const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}` });
    const defs = svgEl('defs');
    const clip = svgEl('clipPath', { id: 'clip-sample' });
    clip.appendChild(svgEl('rect', { x: rx, y: topY, width: rw, height: botY - topY }));
    defs.appendChild(clip);

    const grad = svgEl('linearGradient', { id: 'grad-sample', x1: 0, y1: 0, x2: 0, y2: 1 });
    grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#38bdf8' }));
    grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#0284c7' }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    svg.appendChild(svgEl('rect', { x: rx, y: topY, width: rw, height: botY - topY, fill: 'rgba(224,242,254,0.12)' }));

    const waterGroup = svgEl('g', { 'clip-path': 'url(#clip-sample)' });
    const waterRect = svgEl('rect', { x: rx, y: botY, width: rw, height: 0, fill: 'url(#grad-sample)' });
    waterGroup.appendChild(waterRect);
    svg.appendChild(waterGroup);

    for (let p = 20; p <= 80; p += 20) {
      const ty = botY - (p / 100) * (botY - topY);
      svg.appendChild(
        svgEl('line', {
          x1: rx,
          y1: ty,
          x2: rx + 7,
          y2: ty,
          stroke: 'rgba(255,255,255,0.42)',
          'stroke-width': 1.2,
        })
      );
    }

    // Animated outer overflow paths (drawn progressively down to bottom using stroke-dashoffset)
    const wallLen = botY - topY + 12;
    const overflowLeft = svgEl('path', {
      d: `M ${rx} ${topY + 1} Q ${rx - 7} ${topY + 6} ${rx - 6} ${botY + 6}`,
      fill: 'none',
      stroke: '#38bdf8',
      'stroke-width': 4.5,
      'stroke-linecap': 'round',
      'stroke-dasharray': String(wallLen),
      'stroke-dashoffset': String(wallLen),
      opacity: '0',
    });
    const overflowRight = svgEl('path', {
      d: `M ${rx + rw} ${topY + 1} Q ${rx + rw + 7} ${topY + 6} ${rx + rw + 6} ${botY + 6}`,
      fill: 'none',
      stroke: '#38bdf8',
      'stroke-width': 4.5,
      'stroke-linecap': 'round',
      'stroke-dasharray': String(wallLen),
      'stroke-dashoffset': String(wallLen),
      opacity: '0',
    });
    const puddle = svgEl('ellipse', {
      cx: rx + rw / 2,
      cy: botY + 7,
      rx: 0,
      ry: 4.5,
      fill: '#38bdf8',
      opacity: '0',
    });
    svg.appendChild(puddle);
    svg.appendChild(overflowLeft);
    svg.appendChild(overflowRight);

    svg.appendChild(
      svgEl('path', {
        d: `M ${rx} ${topY} L ${rx} ${botY} L ${rx + rw} ${botY} L ${rx + rw} ${topY}`,
        fill: 'none',
        stroke: '#e0f2fe',
        'stroke-width': 3,
        'stroke-linejoin': 'round',
      })
    );
    svg.appendChild(
      svgEl('line', {
        x1: rx - 4,
        y1: topY,
        x2: rx + rw + 4,
        y2: topY,
        stroke: '#ffffff',
        'stroke-width': 3.5,
        'stroke-linecap': 'round',
      })
    );

    const ySafe = botY - (state.sampleSafePct / 100) * (botY - topY);
    svg.appendChild(
      svgEl('line', {
        x1: rx - 6,
        y1: ySafe,
        x2: rx + rw + 6,
        y2: ySafe,
        stroke: '#fb7185',
        'stroke-width': 2.5,
        'stroke-dasharray': '4 2',
      })
    );

    // Place "100" centered between the 1st (20%) and 2nd (40%) tick marks from bottom -> 30%
    const capLbl = svgEl('text', {
      x: rx + rw / 2,
      y: botY - 0.3 * (botY - topY),
      class: 'flask-cap-label',
      'font-size': '11',
    });
    capLbl.textContent = '100';
    svg.appendChild(capLbl);

    el.sampleHost.appendChild(svg);
    state.sampleRefs = { waterRect, overflowLeft, overflowRight, puddle, topY, botY, wallLen };
  }

  function updateSampleFlaskVisual(pct, overflowProgress = 0) {
    const r = state.sampleRefs;
    if (!r) return;
    const clamped = Math.max(0, Math.min(100, pct));
    const h = (clamped / 100) * (r.botY - r.topY);
    r.waterRect.setAttribute('y', (r.botY - h).toFixed(2));
    r.waterRect.setAttribute('height', h.toFixed(2));

    if (overflowProgress > 0) {
      const p = Math.max(0, Math.min(1, overflowProgress));
      const offset = r.wallLen * (1 - p);
      r.overflowLeft.setAttribute('opacity', '0.94');
      r.overflowRight.setAttribute('opacity', '0.94');
      r.overflowLeft.setAttribute('stroke-dashoffset', offset.toFixed(2));
      r.overflowRight.setAttribute('stroke-dashoffset', offset.toFixed(2));
      const puddleRx = p > 0.85 ? ((p - 0.85) / 0.15) * 30 : 0;
      r.puddle.setAttribute('rx', puddleRx.toFixed(2));
      r.puddle.setAttribute('opacity', puddleRx > 1 ? '0.72' : '0');
    } else {
      r.overflowLeft.setAttribute('opacity', '0');
      r.overflowRight.setAttribute('opacity', '0');
      r.overflowLeft.setAttribute('stroke-dashoffset', String(r.wallLen));
      r.overflowRight.setAttribute('stroke-dashoffset', String(r.wallLen));
      r.puddle.setAttribute('opacity', '0');
    }
  }

  // ==========================================================
  // STAGE SETUP (starts in 'ready' phase with START button)
  // ==========================================================
  async function loadStage(stageNum, resetHearts = true) {
    closeAllModals();
    stopTimer();
    cancelCountdown();
    cancelActiveAnimations();
    stopAdTimer();
    stopConfetti();
    const info = await getStageData(stageNum);
    state.stage = info.stage;
    state.level = info.level;
    state.sampleSafePct = info.sampleSafePct;
    if (resetHearts) state.hearts = MAX_HEARTS;
    state.timeLeft = STAGE_TIME_SEC;
    state.phase = 'ready'; // Locked until player clicks START!
    state.hasUnsavedGame = true;

    const bigIdx = Math.floor(Math.random() * G.BIG_FLASKS.length);
    state.bigFlask = G.BIG_FLASKS[bigIdx];
    state.bigPct = 99;
    state.bigWaterPct = 99;

    state.smallEntries = info.indices.map((idx) => {
      const f = G.SMALL_FLASKS[idx];
      return {
        flask: f,
        safePct: info.smallSafePct,
        targetPct: info.smallSafePct,
        waterPct: 0,
        slotEl: null,
        svgRefs: null,
      };
    });

    el.noteSmallSafe.textContent = `Small ≥ ${info.smallSafePct}%`;
    el.noteSampleSafe.textContent = `Safe ≤ ${info.sampleSafePct}%`;

    el.samplePanel.classList.add('hidden');
    el.pourOverlay.innerHTML = '';
    setFunnelMode('go');

    renderBigFlask();
    renderSmallFlasks();
    renderSampleFlask();
    updateHud();
    runStartCountdown();
  }

  // ==========================================================
  // POUR STREAM SVG HELPERS
  // ==========================================================
  function getSvgCenterTop(element, pfRect, yOffset = 10) {
    const r = element.getBoundingClientRect();
    return {
      x: r.left + r.width / 2 - pfRect.left,
      y: r.top - pfRect.top + yOffset,
    };
  }

  function drawSingleSmallStream(entry) {
    const pfRect = el.playfield.getBoundingClientRect();
    const funnelRect = el.btnGo.getBoundingClientRect();
    const bigRect = el.bigFlaskHost.getBoundingClientRect();
    el.pourOverlay.innerHTML = '';
    el.pourOverlay.setAttribute('viewBox', `0 0 ${pfRect.width} ${pfRect.height}`);

    const bigMouth = { x: bigRect.left + bigRect.width / 2 - pfRect.left, y: bigRect.top - pfRect.top + 14 };
    const funnelTop = { x: funnelRect.left + funnelRect.width / 2 - pfRect.left, y: funnelRect.top - pfRect.top + 8 };
    const funnelBot = { x: funnelRect.left + funnelRect.width / 2 - pfRect.left, y: funnelRect.bottom - pfRect.top - 4 };
    const targetMouth = getSvgCenterTop(entry.slotEl, pfRect, 8);

    // Gentle arc from Big Flask mouth down into Funnel mouth
    el.pourOverlay.appendChild(
      svgEl('path', {
        d: `M ${bigMouth.x} ${bigMouth.y} Q ${bigMouth.x + 28} ${(bigMouth.y + funnelTop.y) * 0.45} ${funnelTop.x} ${funnelTop.y}`,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 6,
        'stroke-linecap': 'round',
        opacity: '0.86',
      })
    );

    // Stream from funnel bottom to this single Small Flask mouth
    el.pourOverlay.appendChild(
      svgEl('path', {
        d: `M ${funnelBot.x} ${funnelBot.y} Q ${(funnelBot.x + targetMouth.x) / 2} ${(funnelBot.y + targetMouth.y) / 2 - 14} ${targetMouth.x} ${targetMouth.y}`,
        fill: 'none',
        stroke: '#38bdf8',
        'stroke-width': 4.5,
        'stroke-linecap': 'round',
        opacity: '0.88',
      })
    );
  }

  // Single-pass comet-like water jet arc from slightly ABOVE Big Flask mouth to Measure Flask mouth
  async function animateCometJetArc(durationMs) {
    const pfRect = el.playfield.getBoundingClientRect();
    const bigRect = el.bigFlaskHost.getBoundingClientRect();
    const sampleSvg = el.sampleHost.querySelector('svg');
    if (!sampleSvg) return;
    const sRect = sampleSvg.getBoundingClientRect();

    el.pourOverlay.innerHTML = '';
    el.pourOverlay.setAttribute('viewBox', `0 0 ${pfRect.width} ${pfRect.height}`);

    // Start ABOVE Big Flask mouth (gap, not touching the rim!)
    const startX = bigRect.left + bigRect.width / 2 - pfRect.left;
    const startY = bigRect.top - pfRect.top - 8;
    const endX = sRect.left + sRect.width / 2 - pfRect.left;
    const endY = sRect.top - pfRect.top + 12;
    const ctrlX = (startX + endX) / 2;
    const ctrlY = Math.min(startY, endY) - 42;

    const pathD = `M ${startX} ${startY} Q ${ctrlX} ${ctrlY} ${endX} ${endY}`;

    const defs = svgEl('defs');
    const lg = svgEl('linearGradient', {
      id: 'cometTailGrad',
      gradientUnits: 'userSpaceOnUse',
      x1: String(startX),
      y1: String(startY),
      x2: String(endX),
      y2: String(endY),
    });
    lg.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#38bdf8', 'stop-opacity': '0.0' }));
    lg.appendChild(svgEl('stop', { offset: '55%', 'stop-color': '#38bdf8', 'stop-opacity': '0.7' }));
    lg.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#e0f2fe', 'stop-opacity': '1.0' }));
    defs.appendChild(lg);
    el.pourOverlay.appendChild(defs);

    const jetPath = svgEl('path', {
      d: pathD,
      fill: 'none',
      stroke: 'url(#cometTailGrad)',
      'stroke-width': 6.5,
      'stroke-linecap': 'round',
    });
    el.pourOverlay.appendChild(jetPath);

    const headDot = svgEl('circle', {
      r: 5.5,
      fill: '#e0f2fe',
      stroke: '#38bdf8',
      'stroke-width': 2,
    });
    el.pourOverlay.appendChild(headDot);

    const totalLen = jetPath.getTotalLength();
    const tailLen = totalLen * 0.62;
    jetPath.setAttribute('stroke-dasharray', `${tailLen} ${totalLen}`);

    await animateTween(durationMs, (t) => {
      // Single comet pass flying along the arc from 0 -> totalLen + tailLen
      const headDist = Math.min(totalLen, t * totalLen * 1.18);
      const pt = jetPath.getPointAtLength(headDist);
      headDot.setAttribute('cx', pt.x.toFixed(1));
      headDot.setAttribute('cy', pt.y.toFixed(1));
      headDot.setAttribute('opacity', t > 0.9 ? String((1 - t) / 0.1) : '1');

      const dashOffset = tailLen - t * (totalLen + tailLen);
      jetPath.setAttribute('stroke-dashoffset', dashOffset.toFixed(1));
      jetPath.setAttribute('opacity', t > 0.88 ? String((1 - t) / 0.12) : '0.95');
    });

    el.pourOverlay.innerHTML = '';
  }

  function animateTween(durationMs, onStep, ease = (t) => t) {
    return new Promise((resolve) => {
      const start = performance.now();
      let rafId = 0;
      const token = state.pourToken;
      function tick(now) {
        state.activeTweens.delete(rafId);
        if (state.pourToken !== token) {
          resolve();
          return;
        }
        const t = Math.min(1, (now - start) / durationMs);
        onStep(ease(t));
        if (t < 1) {
          rafId = requestAnimationFrame(tick);
          state.activeTweens.add(rafId);
        } else {
          resolve();
        }
      }
      rafId = requestAnimationFrame(tick);
      state.activeTweens.add(rafId);
    });
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // ==========================================================
  // START -> GO ACTION
  // ==========================================================
  async function handleFunnelClick() {
    if (state.phase !== 'playing') return;

    S.playClick();
    stopTimer();
    const myPourToken = ++state.pourToken;
    state.phase = 'pouring';
    el.btnGo.disabled = true;
    updateBigFlaskVisuals();
    state.smallEntries.forEach(updateSmallFlaskVisual);

    const bigCap = state.bigFlask.capacity;
    let remainingVol = (state.bigPct / 100) * bigCap;

    // Reveal Test Flask before pouring leftover
    el.samplePanel.classList.remove('hidden');
    updateSampleFlaskVisual(0, 0);

    // Sequential left-to-right pour into each small flask!
    const perFlaskDur = Math.max(240, Math.min(480, 1400 / Math.max(1, state.smallEntries.length)));
    let ranOut = false;
    const pouredVols = [];

    for (let i = 0; i < state.smallEntries.length; i++) {
      const entry = state.smallEntries[i];
      const desiredVol = (entry.targetPct / 100) * entry.flask.capacity;
      const actualVol = Math.max(0, Math.min(desiredVol, remainingVol));
      pouredVols.push(actualVol);

      if (actualVol <= 0.01) {
        ranOut = true;
        continue;
      }

      if (actualVol + 0.01 < desiredVol) ranOut = true;

      const startBigPct = (remainingVol / bigCap) * 100;
      const endBigVol = Math.max(0, remainingVol - actualVol);
      const endBigPct = (endBigVol / bigCap) * 100;
      const endSmallPct = (actualVol / entry.flask.capacity) * 100;

      S.playPour(perFlaskDur / 1000);
      await animateTween(
        perFlaskDur,
        (e) => {
          state.bigWaterPct = startBigPct + (endBigPct - startBigPct) * e;
          updateBigFlaskVisuals();
          entry.waterPct = endSmallPct * e;
          updateSmallFlaskVisual(entry);
        },
        (t) => 1 - Math.pow(1 - t, 2)
      );

      if (state.pourToken !== myPourToken) return;
      remainingVol = endBigVol;
    }

    if (state.pourToken !== myPourToken) return;
    el.pourOverlay.innerHTML = '';

    // Case 1: Big flask ran out of water
    if (ranOut && remainingVol <= 0.01) {
      let anyShort = false;
      state.smallEntries.forEach((entry, i) => {
        const minReq =
          state.mode === 'free'
            ? entry.flask.capacity * 0.01
            : (entry.safePct / 100) * entry.flask.capacity;
        if (pouredVols[i] + 0.01 < minReq) {
          anyShort = true;
          entry.slotEl.classList.add('short-fail');
        }
      });

      // 1 full second pause so player clearly sees the result
      await sleep(1000);
      if (state.pourToken !== myPourToken) return;
      if (anyShort) handleFail('Not enough!');
      else handleSuccess(0);
      return;
    }

    // Case 2: Leftover water shoots as a single comet jet arc into Measure Flask!
    if (remainingVol > 0.1) {
      const isOverflow = remainingVol > 100;
      const fillTargetPct = Math.min(100, remainingVol);
      const fillRatio = fillTargetPct / 100;
      const fillDuration = 1250 + fillRatio * 650;
      const startBigPct = (remainingVol / bigCap) * 100;

      S.playPour(fillDuration / 1000);
      const jetPromise = animateCometJetArc(Math.min(1100, fillDuration * 0.72));
      const fillPromise = animateTween(fillDuration, (e) => {
        const curSample = fillTargetPct * e;
        state.bigWaterPct = startBigPct * (1 - (isOverflow ? e * (100 / remainingVol) : e));
        updateBigFlaskVisuals();
        updateSampleFlaskVisual(curSample, 0);
      });
      await Promise.all([jetPromise, fillPromise]);
      if (state.pourToken !== myPourToken) return;

      if (isOverflow) {
        // Slowly trickle overflow water down both outer walls until reaching the bottom!
        const overflowDur = 1450;
        S.playSplash(overflowDur / 1000);
        const postBigStart = state.bigWaterPct;
        await animateTween(overflowDur, (e) => {
          state.bigWaterPct = postBigStart * (1 - e);
          updateBigFlaskVisuals();
          updateSampleFlaskVisual(100, e);
        });
      }

      el.pourOverlay.innerHTML = '';
    }

    // Wait 1 full second after pouring finishes so player clearly sees result
    await sleep(1000);
    if (state.pourToken !== myPourToken) return;

    const sampleSafeMl = state.sampleSafePct;
    if (remainingVol <= sampleSafeMl + 0.001) {
      handleSuccess(remainingVol);
    } else {
      handleFail(`Left: ${Math.round(remainingVol)} ml (Need ≤ ${sampleSafeMl} ml)`);
    }
  }

  // ==========================================================
  // SUCCESS / FAIL / GAME OVER / AD
  // ==========================================================
  function getTier(leftoverMl) {
    const safe = state.sampleSafePct;
    const ratio = safe > 0 ? leftoverMl / safe : 0;
    if (ratio <= 0.2) return { key: 'perfect', label: 'Perfect!', mult: 6 };
    if (ratio <= 0.4) return { key: 'excellent', label: 'Excellent!', mult: 5 };
    if (ratio <= 0.6) return { key: 'cool', label: 'Cool!', mult: 4 };
    if (ratio <= 0.8) return { key: 'nice', label: 'Nice!', mult: 3 };
    return { key: 'bravo', label: 'Bravo!', mult: 2 };
  }

  function handleSuccess(leftoverMl) {
    state.phase = 'modal';
    const tier = getTier(leftoverMl);
    const base = 100 + Math.max(0, state.timeLeft);
    const gained = base * tier.mult;
    state.score += gained;
    updateHud();

    S.playSuccessTier(tier.key);
    // Extra lively celebration bursts!
    launchConfetti(tier.key === 'perfect' ? 180 : tier.key === 'excellent' ? 130 : 90);
    if (tier.key === 'perfect' || tier.key === 'excellent') {
      if (state.confettiTimeoutId) clearTimeout(state.confettiTimeoutId);
      state.confettiTimeoutId = setTimeout(() => {
        state.confettiTimeoutId = null;
        if (state.phase === 'modal') launchConfetti(90);
      }, 320);
    }

    const tierIcons = {
      perfect: '🏆✨',
      excellent: '🌟👏',
      cool: '🎉👏',
      nice: '👏✨',
      bravo: '👏',
    };
    el.successIcon.textContent = tierIcons[tier.key] || '👏';
    el.successTierText.textContent = tier.label;
    el.successTierText.className = `result-title tier-${tier.key}`;
    el.successMult.textContent = `x${tier.mult} Score`;
    el.sbTime.textContent = `+${Math.max(0, state.timeLeft)}`;
    el.sbMult.textContent = `x${tier.mult}`;
    el.sbTotal.textContent = `+${gained}`;
    el.successDetail.textContent = `Left: ${Math.round(leftoverMl)} ml / Safe: ${state.sampleSafePct} ml`;

    el.btnNextStage.textContent = state.stage >= G.TOTAL_STAGES ? 'Play Again' : 'Next Stage ▶';
    openModal(el.modalSuccess);
  }

  function handleFail(reason) {
    state.phase = 'modal';
    state.hearts = Math.max(0, state.hearts - 1);
    // Deduct 10% of current score on every fail
    state.score = Math.round(state.score * 0.9);
    updateHud();

    if (state.hearts <= 0) {
      S.playGameOver();
      openModal(el.modalGameOver);
      return;
    }

    S.playFail();
    el.failReason.textContent = reason;
    el.failHearts.innerHTML = '';
    for (let i = 0; i < MAX_HEARTS; i++) {
      const span = document.createElement('span');
      span.className = `heart ${i < state.hearts ? 'active' : 'lost'}`;
      span.textContent = '❤';
      el.failHearts.appendChild(span);
    }
    openModal(el.modalFail);
  }

  function startSimulatedAd() {
    closeModal(el.modalGameOver);
    openModal(el.modalAd);
    let sec = 5;
    el.adCountdown.textContent = String(sec);
    el.adProgressBar.style.width = '0%';
    el.btnAdClaim.disabled = true;
    el.btnAdClaim.textContent = `Loading... (${sec}s)`;

    if (state.adIntervalId) clearInterval(state.adIntervalId);
    state.adIntervalId = setInterval(() => {
      sec -= 1;
      el.adProgressBar.style.width = `${((5 - sec) / 5) * 100}%`;
      if (sec <= 0) {
        clearInterval(state.adIntervalId);
        state.adIntervalId = null;
        el.adCountdown.textContent = '0';
        el.btnAdClaim.disabled = false;
        el.btnAdClaim.textContent = 'Claim 5 Hearts ❤';
      } else {
        el.adCountdown.textContent = String(sec);
        el.btnAdClaim.textContent = `Loading... (${sec}s)`;
      }
    }, 1000);
  }

  // ==========================================================
  // FESTIVE CONFETTI PARTICLE FX
  // ==========================================================
  function launchConfetti(count = 100) {
    const canvas = el.fxCanvas;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ['#facc15', '#38bdf8', '#ec4899', '#10b981', '#a855f7', '#fb7185', '#ffffff'];

    for (let i = 0; i < count; i++) {
      const side = Math.random() < 0.5 ? 0.35 : 0.65;
      state.confettiParticles.push({
        x: canvas.width * side + (Math.random() - 0.5) * 140,
        y: canvas.height * 0.42,
        vx: (Math.random() - 0.5) * 15,
        vy: -Math.random() * 14 - 5,
        size: Math.random() * 8 + 4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.32,
        color: colors[i % colors.length],
        life: 1,
      });
    }

    if (!state.confettiAnimId) {
      const ctx = canvas.getContext('2d');
      const step = () => {
        const particles = state.confettiParticles;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        let writeIdx = 0;
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          if (p.life <= 0.02) continue;
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.34;
          p.rot += p.vrot;
          p.life -= 0.012;

          const cos = Math.cos(p.rot);
          const sin = Math.sin(p.rot);
          ctx.globalAlpha = p.life > 0 ? p.life : 0;
          ctx.setTransform(cos, sin, -sin, cos, p.x, p.y);
          ctx.fillStyle = p.color;
          const hw = p.size * 0.5;
          ctx.fillRect(-hw, -hw, p.size, p.size * 0.65);

          particles[writeIdx++] = p;
        }
        particles.length = writeIdx;

        if (writeIdx > 0) {
          state.confettiAnimId = requestAnimationFrame(step);
        } else {
          state.confettiAnimId = null;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = 1;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
        }
      };
      state.confettiAnimId = requestAnimationFrame(step);
    }
  }

  // ==========================================================
  // EXIT / SAVE PROMPT
  // ==========================================================
  function requestReturnHome() {
    S.playClick();
    stopTimer();
    cancelCountdown();
    cancelActiveAnimations();
    stopAdTimer();
    openModal(el.modalSave);
  }

  function finishReturnHome(shouldSave) {
    if (shouldSave) saveGameState();
    else state.hasUnsavedGame = false;
    cancelActiveAnimations();
    stopAdTimer();
    stopConfetti();
    closeAllModals();
    state.phase = 'menu';
    showScreen('menu');
  }

  // ==========================================================
  // EVENT BINDINGS
  // ==========================================================
  function bindEvents() {
    el.btnModeNormal.addEventListener('click', () => {
      S.playClick();
      setMode('normal');
    });
    el.btnModeFree.addEventListener('click', () => {
      S.playClick();
      setMode('free');
    });

    // Play opens New Game / Continue popup (softer confirm chime)
    el.btnPlay.addEventListener('click', () => {
      S.ensureContext();
      S.playSoftConfirm();
      const saved = loadSavedGame();
      if (saved) {
        el.saveSummary.textContent = `Saved: Level ${saved.level} • Stage ${saved.stage} • Score ${saved.score}`;
        el.btnContinueGame.disabled = false;
      } else {
        el.saveSummary.textContent = 'No saved game yet.';
        el.btnContinueGame.disabled = true;
      }
      openModal(el.modalPlayChoice);
    });

    el.btnNewGame.addEventListener('click', () => {
      S.playSoftConfirm();
      closeModal(el.modalPlayChoice);
      state.score = 0;
      showScreen('game');
      loadStage(1, true);
    });

    el.btnContinueGame.addEventListener('click', () => {
      S.playSoftConfirm();
      const saved = loadSavedGame();
      if (!saved) return;
      closeModal(el.modalPlayChoice);
      if (saved.mode === 'free' || saved.mode === 'normal') setMode(saved.mode, false);
      state.score = Number(saved.score) || 0;
      state.hearts = Math.max(1, Math.min(MAX_HEARTS, Number(saved.hearts) || MAX_HEARTS));
      showScreen('game');
      loadStage(Number(saved.stage) || 1, false);
    });

    el.btnGuide.addEventListener('click', () => {
      S.playClick();
      openModal(el.modalGuide);
    });

    el.btnMenuVolume.addEventListener('click', () => {
      S.playClick();
      openModal(el.modalVolume);
    });
    el.btnGameVolume.addEventListener('click', () => {
      S.playClick();
      openModal(el.modalVolume);
    });

    el.btnHome.addEventListener('click', requestReturnHome);
    el.btnFailMenu.addEventListener('click', () => {
      closeModal(el.modalFail);
      requestReturnHome();
    });
    el.btnGameOverHome.addEventListener('click', () => {
      closeModal(el.modalGameOver);
      requestReturnHome();
    });

    el.btnSaveYes.addEventListener('click', () => {
      S.playClick();
      finishReturnHome(true);
    });
    el.btnSaveNo.addEventListener('click', () => {
      S.playClick();
      finishReturnHome(false);
    });

    el.btnGo.addEventListener('click', handleFunnelClick);

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        S.playClick();
        const m = document.getElementById(btn.getAttribute('data-close'));
        if (m) closeModal(m);
      });
    });

    el.sliderBgm.addEventListener('input', () => {
      const val = Number(el.sliderBgm.value);
      S.ensureContext();
      S.setBgmVolume(val / 100);
      el.valBgm.textContent = `${val}%`;
      updateVolumeIcons();
      saveSettings();
    });
    el.sliderSfx.addEventListener('input', () => {
      const val = Number(el.sliderSfx.value);
      S.ensureContext();
      S.setSfxVolume(val / 100);
      el.valSfx.textContent = `${val}%`;
      updateVolumeIcons();
      saveSettings();
    });
    el.btnToggleMute.addEventListener('click', () => {
      S.ensureContext();
      S.setMuted(!S.muted);
      updateVolumeIcons();
    });

    el.btnRetryStage.addEventListener('click', () => {
      S.playClick();
      loadStage(state.stage, false);
    });
    el.btnNextStage.addEventListener('click', () => {
      S.playClick();
      const next = state.stage >= G.TOTAL_STAGES ? 1 : state.stage + 1;
      loadStage(next, true);
    });
    el.btnWatchAd.addEventListener('click', () => {
      S.playClick();
      startSimulatedAd();
    });
    el.btnAdClaim.addEventListener('click', () => {
      S.playClick();
      closeModal(el.modalAd);
      loadStage(state.stage, true);
    });

    // Browser exit/tab close warning if mid-game
    window.addEventListener('beforeunload', (e) => {
      if (state.phase === 'playing' || state.phase === 'ready') {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  }

  // Init
  loadSettings();
  updateVolumeIcons();
  bindEvents();
})();
