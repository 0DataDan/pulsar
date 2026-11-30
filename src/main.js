import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { CONFIG, TRACKS } from './config.js';
import { AudioEngine } from './audioEngine.js';
import { HandTracker } from './handTracker.js';
import { ParticleSystem } from './particleSystem.js';
import { ChartRunner } from './chartRunner.js';
import { TapMapper } from './tapMapper.js';
import { HighScoreStore } from './highScores.js';
import { rollRandomVisualCombo, getTrackSignatureCombo } from './visualThemes.js';

// Three.js Scene + Bloom
const container = document.getElementById('stage');
const scene = new THREE.Scene();
scene.background = new THREE.Color(CONFIG.colors.bg);
scene.fog = new THREE.FogExp2(CONFIG.colors.bg, 0.022);

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.1, 120);
camera.position.set(0, 0.1, 6.2);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
container.appendChild(renderer.domElement);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.80, 0.42, 0.22
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// Hit-plane frame guide
const frameGeo = new THREE.EdgesGeometry(
  new THREE.PlaneGeometry(CONFIG.planeHalfW * 2, CONFIG.planeHalfH * 2)
);
const hitFrame = new THREE.LineSegments(
  frameGeo,
  new THREE.LineBasicMaterial({ color: 0x262626, transparent: true, opacity: 0.7 })
);
hitFrame.visible = false;
scene.add(hitFrame);

// Hand reticles
function makeHandReticle(hex) {
  const group = new THREE.Group();
  const ringMat = new THREE.MeshBasicMaterial({ color: hex, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.26, 32), ringMat);
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(0.055, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  group.userData.ringMat = ringMat;
  group.add(ring, dot);
  group.visible = false;
  scene.add(group);
  return group;
}

const leftReticle = makeHandReticle(CONFIG.colors.left);
const rightReticle = makeHandReticle(CONFIG.colors.right);

// Bimanual 3-Strand Plasma Tether
const TETHER_SEGS = 28;
function makePlasmaStrand(hex, opacity) {
  const pos = new Float32Array((TETHER_SEGS + 1) * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: hex, transparent: true, opacity });
  const line = new THREE.Line(geo, mat);
  line.visible = false;
  line.frustumCulled = false;
  scene.add(line);
  return { line, geo, mat };
}

const tetherCore = makePlasmaStrand(0xffffff, 0.95);
const tetherArcA = makePlasmaStrand(CONFIG.colors.left, 0.85);
const tetherArcB = makePlasmaStrand(CONFIG.colors.right, 0.85);

function updatePlasmaTether(L, R, visible, aligned, crushing, elapsed, bass) {
  tetherCore.line.visible = visible;
  tetherArcA.line.visible = visible;
  tetherArcB.line.visible = visible;
  if (!visible) return;

  const dx = R.x - L.x;
  const dy = R.y - L.y;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;

  const ampBase = crushing ? 0.16 : aligned ? 0.025 : (0.07 + bass * 0.08);
  const strands = [
    { s: tetherCore, amp: ampBase * 0.25, freq: 10, phase: elapsed * 18 },
    { s: tetherArcA, amp: ampBase,        freq: 7,  phase: elapsed * 14 },
    { s: tetherArcB, amp: -ampBase * 0.9, freq: 9,  phase: -elapsed * 16 },
  ];

  for (const item of strands) {
    const arr = item.s.geo.attributes.position.array;
    for (let i = 0; i <= TETHER_SEGS; i++) {
      const t = i / TETHER_SEGS;
      const env = Math.sin(t * Math.PI);
      const wave =
        Math.sin(t * item.freq + item.phase) * 0.65 +
        Math.sin(t * item.freq * 2.3 - item.phase * 1.4) * 0.35;
      const offset = wave * item.amp * env;
      arr[i * 3]     = L.x + dx * t + nx * offset;
      arr[i * 3 + 1] = L.y + dy * t + ny * offset;
      arr[i * 3 + 2] = CONFIG.hitPlaneZ;
    }
    item.s.geo.attributes.position.needsUpdate = true;
  }

  tetherCore.mat.opacity = aligned || crushing ? 1.0 : 0.82;
}

// Subsystems
const audio = new AudioEngine();
const highScores = new HighScoreStore();
const particles = new ParticleSystem(scene);
const tracker = new HandTracker(
  document.getElementById('webcam-preview'),
  document.getElementById('hand-hud-canvas'),
  camera
);

// DOM references
const hudTop = document.getElementById('hud-top');
const hudScore = document.getElementById('hud-score');
const hudCombo = document.getElementById('hud-combo');
const hudPerfStreak = document.getElementById('hud-perf-streak');
const hudAcc = document.getElementById('hud-acc');
const hudGrade = document.getElementById('hud-grade');
const hudLiveStreak = document.getElementById('hud-live-streak');
const hudMilestone = document.getElementById('hud-milestone');
const hudCue = document.getElementById('hud-cue');
const screenFx = document.getElementById('screen-fx');
const statusEl = document.getElementById('status-line');
const controlHintEl = document.getElementById('control-hint');

const menuOverlay = document.getElementById('menu-overlay');
const pauseOverlay = document.getElementById('pause-overlay');
const resultsOverlay = document.getElementById('results-overlay');

const resKicker = document.getElementById('res-kicker');
const resTrack = document.getElementById('res-track');
const resAcc = document.getElementById('res-acc');
const resPerfectBadge = document.getElementById('res-perfect-badge');
const resScore = document.getElementById('res-score');
const resCombo = document.getElementById('res-combo');
const resCounts = document.getElementById('res-counts');
const hsEntryBox = document.getElementById('hs-entry');
const hsPrompt = document.getElementById('hs-prompt');
const hsNameInput = document.getElementById('hs-name-input');
const hsSaveBtn = document.getElementById('hs-save-btn');
const hsBoard = document.getElementById('hs-board');

const trackListEl = document.getElementById('track-list');
const playBtn = document.getElementById('btn-play');
const replayBtn = document.getElementById('btn-replay');
const backMenuBtn = document.getElementById('btn-back-menu');
const resumeBtn = document.getElementById('btn-resume');
const pauseMenuBtn = document.getElementById('btn-pause-menu');
const gameplayBar = document.getElementById('gameplay-bar');
const pauseHudBtn = document.getElementById('btn-pause-hud');
const stopBtn = document.getElementById('btn-stop');
const camBtn = document.getElementById('btn-cam');
const mouseBtn = document.getElementById('btn-mouse');
const diffStdBtn = document.getElementById('btn-diff-std');
const diffOvrBtn = document.getElementById('btn-diff-ovr');
const visMatchBtn = document.getElementById('btn-vis-match');
const visShuffleBtn = document.getElementById('btn-vis-shuffle');
const fxFullBtn = document.getElementById('btn-fx-full');
const fxReducedBtn = document.getElementById('btn-fx-reduced');
const restartPauseBtn = document.getElementById('btn-restart-pause');
const restartHudBtn = document.getElementById('btn-restart-hud');
const restartResBtn = document.getElementById('btn-restart-res');

// Run state
let selectedTrackIdx = 0;
let selectedDifficulty = 'standard';
let visualMode = 'match';
let reducedFx = false;
let loadedChart = null;
let inRun = false;
let isPaused = false;
let resultsShown = false;
let finishTimer = null;
let lastRunSnap = null;
let activeVisualCombo = null;

let gradeTimeout = null;
let milestoneTimeout = null;
let cameraPunch = 0;
let cameraShake = 0;
let bloomBoost = 0;
let currentCombo = 0;
let currentPerfStreak = 0;

function showMilestone(text, kind) {
  hudMilestone.textContent = text;
  hudMilestone.dataset.kind = kind;
  hudMilestone.classList.remove('is-pop');
  void hudMilestone.offsetWidth;
  hudMilestone.classList.add('is-pop');
  clearTimeout(milestoneTimeout);
  milestoneTimeout = setTimeout(() => { hudMilestone.textContent = ''; }, 950);
}

function pulseScreenEdge(cls) {
  if (reducedFx) return;
  screenFx.classList.remove('flash-perfect', 'flash-crush', 'flash-miss');
  void screenFx.offsetWidth;
  screenFx.classList.add(cls);
}

const runner = new ChartRunner(scene, particles, audio, (grade, snap, meta = {}) => {
  currentCombo = snap.combo;
  currentPerfStreak = snap.perfectStreak;

  if (grade !== 'MISS') {
    leftReticle.scale.setScalar(meta.isCrush ? 1.75 : 1.42);
    rightReticle.scale.setScalar(meta.isCrush ? 1.75 : 1.42);
  }

  if (meta.isCrush) {
    cameraPunch = reducedFx ? 0.0 : 0.54;
    cameraShake = reducedFx ? 0.0 : 0.11;
    bloomBoost = reducedFx ? 0.0 : 0.42;
    pulseScreenEdge('flash-crush');
  } else if (meta.isPerfect) {
    bloomBoost = Math.max(bloomBoost, 0.22);
    pulseScreenEdge('flash-perfect');
  } else if (grade === 'MISS') {
    cameraShake = 0.04;
    pulseScreenEdge('flash-miss');
  }

  screenFx.dataset.tier = reducedFx ? 'none' : (
    snap.perfectStreak >= 10 ? 'perfect-max' :
    snap.perfectStreak >= 5  ? 'perfect-hot' :
    snap.combo >= 10         ? 'combo-hot' : 'none'
  );

  if (meta.isPerfect && snap.perfectStreak > 0 && snap.perfectStreak % 5 === 0) {
    showMilestone(`${snap.perfectStreak} PERFECT STREAK`, 'perfect');
    particles.spawnShockwave(0, 0, CONFIG.hitPlaneZ - 0.3, activeVisualCombo?.theme?.left || 0xfbbf24, 6.2, 0.48, activeVisualCombo?.ringShape || 'ring');
  } else if (grade !== 'MISS' && snap.combo > 0 && snap.combo % 10 === 0) {
    showMilestone(`${snap.combo}x COMBO`, 'combo');
  }

  hudScore.textContent = snap.score.toLocaleString();
  hudCombo.textContent = `${snap.combo}x`;
  hudPerfStreak.textContent = `${snap.perfectStreak}x`;
  hudPerfStreak.classList.toggle('is-lit', snap.perfectStreak >= 3);
  hudAcc.textContent = `${snap.accuracy}%`;

  hudGrade.textContent = grade;
  hudGrade.dataset.grade = grade;
  hudGrade.classList.remove('is-pop');
  void hudGrade.offsetWidth;
  hudGrade.classList.add('is-pop');
  clearTimeout(gradeTimeout);
  gradeTimeout = setTimeout(() => { hudGrade.textContent = ''; }, 440);

  if (grade === 'MISS' || snap.combo < 2) {
    hudLiveStreak.classList.remove('is-visible');
    hudLiveStreak.textContent = '';
  } else {
    if (snap.perfectStreak >= 2) {
      hudLiveStreak.dataset.kind = 'perfect';
      hudLiveStreak.textContent = `${snap.perfectStreak} PERFECT STREAK`;
    } else {
      hudLiveStreak.dataset.kind = 'hit';
      hudLiveStreak.textContent = `${snap.combo} HIT STREAK`;
    }
    hudLiveStreak.classList.add('is-visible');
    hudLiveStreak.classList.remove('is-bump');
    void hudLiveStreak.offsetWidth;
    hudLiveStreak.classList.add('is-bump');
  }
});

const mapper = new TapMapper(particles, audio, {
  panel: document.getElementById('mapper-panel'),
  beat: document.getElementById('mapper-beat'),
  count: document.getElementById('mapper-count'),
  status: document.getElementById('mapper-status'),
  copyBtn: document.getElementById('mapper-copy'),
  clearBtn: document.getElementById('mapper-clear'),
});

function updateControlHint() {
  if (!controlHintEl) return;
  if (tracker.mode === 'camera') {
    controlHintEl.textContent = selectedDifficulty === 'overclock'
      ? 'Tilt hands to slice · Spread/pull for Span Gates · Clap on drops · [C] Recenter'
      : 'Hold both hands up to tilt · Clap on drops · [C] Recenter';
  } else {
    controlHintEl.textContent = selectedDifficulty === 'overclock'
      ? 'Cursor angle tilts · Distance scales Span · Click or Space on drops'
      : 'Move cursor around center to tilt (or A/D) · Click or Space on drops';
  }
}

function syncCursorVisibility() {
  const hide = inRun && !isPaused && !resultsShown && tracker.mode === 'camera';
  document.body.classList.toggle('hide-cursor', hide);
}

function applyVisualCombo(combo) {
  if (!combo) return;
  const theme = combo.theme;
  leftReticle.userData.ringMat.color.setHex(theme.left);
  rightReticle.userData.ringMat.color.setHex(theme.right);
  tetherArcA.mat.color.setHex(theme.left);
  tetherArcB.mat.color.setHex(theme.right);
  particles.applyVisualCombo(combo);
  tracker.setTheme(theme);
}

function setSceneMode(activeTunnel, showFrame = activeTunnel) {
  hitFrame.visible = showFrame;
  particles.gameplayMode = activeTunnel;
  particles.dust.visible = true;
  particles._syncWarpVisibility();
  for (const r of particles.rings) r.visible = true;
  hudTop.classList.toggle('is-visible', activeTunnel && !resultsShown);
  if (!activeTunnel) {
    hudCue.textContent = '';
    hudLiveStreak.classList.remove('is-visible');
    hudLiveStreak.textContent = '';
  }
}

function renderResultsBoard(trackId, difficulty) {
  const entries = highScores.getEntries(trackId, difficulty);
  if (!entries.length) {
    hsBoard.innerHTML = '<div class="hs-empty">NO RECORDED SCORES YET</div>';
    return;
  }
  hsBoard.innerHTML = entries
    .map((e, i) => `
      <div class="hs-row${i === 0 ? ' is-top' : ''}">
        <span class="hs-rank">0${i + 1}</span>
        <span class="hs-name">${e.name}</span>
        <span class="hs-acc">${e.accuracy}</span>
        <span class="hs-score">${e.score.toLocaleString()}</span>
      </div>
    `)
    .join('');
}

function showResultsOverTunnel() {
  if (resultsShown) return;
  resultsShown = true;
  clearTimeout(finishTimer);
  finishTimer = null;

  const snap = runner.getSnapshot();
  screenFx.dataset.tier = 'none';
  hudCue.textContent = '';
  hudLiveStreak.classList.remove('is-visible');
  hudLiveStreak.textContent = '';
  hudTop.classList.remove('is-visible');
  gameplayBar.classList.add('hidden');
  // Keep tunnel moving behind the results overlay; hide hit-plane frame
  hitFrame.visible = false;

  const curTrack = TRACKS[selectedTrackIdx];
  resTrack.textContent = `${curTrack.title} · ${curTrack.artist || 'Pixabay'} · ${selectedDifficulty.toUpperCase()}`;
  const zeroMiss = snap.misses === 0 && (snap.perfects + snap.goods) > 0;
  resKicker.textContent = snap.isFlawless ? 'FLAWLESS RUN' : zeroMiss ? 'FULL CLEAR' : 'RUN COMPLETE';
  resAcc.textContent = zeroMiss ? '100%' : `${snap.accuracy}%`;
  resPerfectBadge.classList.toggle('hidden', !snap.isFlawless);
  resScore.textContent = snap.score.toLocaleString();
  resCombo.textContent = `${snap.maxCombo}x`;
  resCounts.textContent = `PERFECT ${snap.perfects}  ·  GOOD ${snap.goods}  ·  MISS ${snap.misses}  ·  BEST PERF STREAK ${snap.maxPerfectStreak}x`;

  const track = TRACKS[selectedTrackIdx];
  const accDisplay = zeroMiss ? '100%' : `${snap.accuracy}%`;
  lastRunSnap = { trackId: track.id, difficulty: selectedDifficulty, score: snap.score, accuracy: accDisplay, isFlawless: snap.isFlawless };

  const qualifies = highScores.qualifies(track.id, selectedDifficulty, snap.score);
  const isRecord = highScores.isNewRecord(track.id, selectedDifficulty, snap.score);
  hsEntryBox.classList.toggle('hidden', !qualifies);
  if (qualifies) {
    hsPrompt.textContent = isRecord ? 'NEW HIGH SCORE · ENTER CALLSIGN' : 'TOP 3 SCORE · ENTER CALLSIGN';
    hsNameInput.value = highScores.getLastName();
    hsSaveBtn.disabled = false;
    hsSaveBtn.textContent = 'SAVE';
  }
  renderResultsBoard(track.id, selectedDifficulty);

  syncCursorVisibility();
  resultsOverlay.classList.remove('is-hidden');
}

function renderTrackList() {
  trackListEl.innerHTML = '';
  TRACKS.forEach((t, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `track-row${idx === selectedTrackIdx ? ' is-active' : ''}`;
    const best = highScores.getBest(t.id, selectedDifficulty);
    const bestHtml = best
      ? `<span class="tr-best">TOP ${best.name} · ${best.score.toLocaleString()}</span>`
      : `<span class="tr-best is-empty">NO RECORD</span>`;
    const vizHtml = idx === selectedTrackIdx
      ? `<span class="tr-viz" id="active-track-viz"><i></i><i></i><i></i><i></i><i></i></span>`
      : '';
    btn.innerHTML = `
      <span class="tr-left">
        <span class="tr-num">${t.num}</span>
        <span class="tr-meta-col">
          <span class="tr-title">${t.title}</span>
          <span class="tr-artist">${t.artist || 'Pixabay'}</span>
        </span>
      </span>
      <span class="tr-right">
        ${vizHtml}
        ${bestHtml}
        <span class="tr-bpm">${t.bpm} BPM</span>
        <span class="tr-dur">${t.duration}</span>
      </span>
    `;
    btn.addEventListener('click', () => {
      selectedTrackIdx = idx;
      renderTrackList();
      preloadSelectedTrack(true);
    });
    trackListEl.appendChild(btn);
  });
}

async function preloadSelectedTrack(autoPreview = false) {
  const track = TRACKS[selectedTrackIdx];
  const url = selectedDifficulty === 'overclock' ? track.overclockChartUrl : track.chartUrl;
  const diffLabel = selectedDifficulty.toUpperCase();
  audio.stopPreview();
  statusEl.textContent = `LOADING ${track.num} ${track.title} · ${diffLabel}`;
  try {
    const res = await fetch(url);
    loadedChart = await res.json();
    await audio.loadTrack(loadedChart.audioUrl);
    mapper.setTrack(loadedChart);
    statusEl.textContent = `READY · ${track.title} — ${track.artist || 'Pixabay'} · ${track.bpm} BPM · ${diffLabel}`;
    if (!inRun) {
      const previewCombo = visualMode === 'shuffle' ? rollRandomVisualCombo() : getTrackSignatureCombo(track);
      activeVisualCombo = previewCombo;
      applyVisualCombo(previewCombo);
      if (autoPreview) audio.playPreview();
    }
  } catch (err) {
    statusEl.textContent = `LOAD ERROR: ${err.message}`;
  }
}

async function startRun() {
  if (!loadedChart) await preloadSelectedTrack();
  if (!loadedChart) return;

  audio.stopPreview();
  clearTimeout(finishTimer);
  finishTimer = null;
  inRun = true;
  isPaused = false;
  resultsShown = false;

  activeVisualCombo = visualMode === 'shuffle' ? rollRandomVisualCombo() : getTrackSignatureCombo(TRACKS[selectedTrackIdx]);
  applyVisualCombo(activeVisualCombo);
  runner.loadChart(loadedChart, activeVisualCombo.theme, activeVisualCombo.coreShape);
  syncCursorVisibility();
  currentCombo = 0;
  currentPerfStreak = 0;
  screenFx.dataset.tier = 'none';
  hudScore.textContent = '0';
  hudCombo.textContent = '0x';
  hudPerfStreak.textContent = '0x';
  hudPerfStreak.classList.remove('is-lit');
  hudAcc.textContent = '100.0%';
  hudMilestone.textContent = '';

  menuOverlay.classList.add('is-hidden');
  pauseOverlay.classList.add('is-hidden');
  resultsOverlay.classList.add('is-hidden');
  gameplayBar.classList.remove('hidden');
  setSceneMode(true, true);

  audio.play(() => {
    // Fallback if track ends naturally before finishTimer fires
    if (inRun && !resultsShown) {
      showResultsOverTunnel();
    }
  });
}

async function togglePause() {
  if (!inRun || resultsShown) return;
  if (!isPaused) {
    isPaused = true;
    await audio.pause();
    syncCursorVisibility();
    pauseOverlay.classList.remove('is-hidden');
  } else {
    isPaused = false;
    syncCursorVisibility();
    pauseOverlay.classList.add('is-hidden');
    await audio.resume();
  }
}

function exitToMenu() {
  clearTimeout(finishTimer);
  finishTimer = null;
  inRun = false;
  isPaused = false;
  resultsShown = false;
  audio.stop();
  runner.clearOrbs();
  setSceneMode(false, false);
  screenFx.dataset.tier = 'none';
  pauseOverlay.classList.add('is-hidden');
  resultsOverlay.classList.add('is-hidden');
  gameplayBar.classList.add('hidden');
  syncCursorVisibility();
  menuOverlay.classList.remove('is-hidden');
  const t = TRACKS[selectedTrackIdx];
  statusEl.textContent = `READY · ${t.title} · ${t.bpm} BPM · ${selectedDifficulty.toUpperCase()}`;
}

// Controls
camBtn.addEventListener('click', async () => {
  try {
    await tracker.enableCamera((msg) => { statusEl.textContent = msg; });
    camBtn.classList.add('is-active');
    mouseBtn.classList.remove('is-active');
    syncCursorVisibility();
    updateControlHint();
  } catch (err) {
    statusEl.textContent = `CAMERA ERROR: ${err.message}`;
  }
});

mouseBtn.addEventListener('click', () => {
  tracker.enableMouse();
  mouseBtn.classList.add('is-active');
  camBtn.classList.remove('is-active');
  syncCursorVisibility();
  updateControlHint();
  statusEl.textContent = 'MOUSE COMPASS PIVOT · ANGLE TILTS · DISTANCE SCALES SPAN · CLICK / SPACE CRUSHES';
});

diffStdBtn.addEventListener('click', () => {
  if (selectedDifficulty === 'standard') return;
  selectedDifficulty = 'standard';
  diffStdBtn.classList.add('is-active');
  diffOvrBtn.classList.remove('is-active');
  updateControlHint();
  renderTrackList();
  preloadSelectedTrack();
});

diffOvrBtn.addEventListener('click', () => {
  if (selectedDifficulty === 'overclock') return;
  selectedDifficulty = 'overclock';
  diffOvrBtn.classList.add('is-active');
  diffStdBtn.classList.remove('is-active');
  updateControlHint();
  renderTrackList();
  preloadSelectedTrack();
});

visMatchBtn.addEventListener('click', () => {
  if (visualMode === 'match') return;
  visualMode = 'match';
  visMatchBtn.classList.add('is-active');
  visShuffleBtn.classList.remove('is-active');
  audio.playUiTick(false);
  const combo = getTrackSignatureCombo(TRACKS[selectedTrackIdx]);
  activeVisualCombo = combo;
  applyVisualCombo(combo);
});

visShuffleBtn.addEventListener('click', () => {
  visualMode = 'shuffle';
  visShuffleBtn.classList.add('is-active');
  visMatchBtn.classList.remove('is-active');
  audio.playUiTick(true);
  const combo = rollRandomVisualCombo();
  activeVisualCombo = combo;
  applyVisualCombo(combo);
});

fxFullBtn.addEventListener('click', () => {
  if (!reducedFx) return;
  reducedFx = false;
  particles.setReducedMotion(false);
  fxFullBtn.classList.add('is-active');
  fxReducedBtn.classList.remove('is-active');
  audio.playUiTick(false);
});

fxReducedBtn.addEventListener('click', () => {
  if (reducedFx) return;
  reducedFx = true;
  particles.setReducedMotion(true);
  screenFx.dataset.tier = 'none';
  fxReducedBtn.classList.add('is-active');
  fxFullBtn.classList.remove('is-active');
  audio.playUiTick(false);
});

function restartRun() {
  if (!inRun && !resultsShown) return;
  audio.playUiTick(true);
  startRun();
}

restartPauseBtn.addEventListener('click', restartRun);
restartHudBtn.addEventListener('click', restartRun);
restartResBtn.addEventListener('click', restartRun);

playBtn.addEventListener('click', () => { audio.playUiTick(true); startRun(); });
replayBtn.addEventListener('click', startRun);
backMenuBtn.addEventListener('click', exitToMenu);
resumeBtn.addEventListener('click', togglePause);
pauseMenuBtn.addEventListener('click', exitToMenu);
pauseHudBtn.addEventListener('click', togglePause);
stopBtn.addEventListener('click', exitToMenu);

function saveHighScore() {
  if (!lastRunSnap) return;
  highScores.addScore(lastRunSnap.trackId, lastRunSnap.difficulty, {
    name: hsNameInput.value,
    score: lastRunSnap.score,
    accuracy: lastRunSnap.accuracy,
    isFlawless: lastRunSnap.isFlawless,
  });
  renderResultsBoard(lastRunSnap.trackId, lastRunSnap.difficulty);
  renderTrackList();
  hsEntryBox.classList.add('hidden');
  lastRunSnap = null;
}

hsSaveBtn.addEventListener('click', saveHighScore);
hsNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    saveHighScore();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
    if (e.key === 'Escape') {
      e.target.blur();
      exitToMenu();
    }
    return;
  }
  if (e.key === 'Escape' && (inRun || resultsShown)) {
    e.preventDefault();
    exitToMenu();
  } else if ((e.key === 'p' || e.key === 'P') && inRun && !resultsShown && !e.repeat) {
    e.preventDefault();
    togglePause();
  } else if ((e.key === 'r' || e.key === 'R') && (inRun || resultsShown) && !e.repeat) {
    e.preventDefault();
    restartRun();
  } else if ((e.key === 'c' || e.key === 'C') && tracker.mode === 'camera') {
    if (tracker.recenter()) {
      statusEl.textContent = 'RECENTERED TO CURRENT HAND HEIGHT';
    }
  }
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

const initCombo = getTrackSignatureCombo(TRACKS[0]);
activeVisualCombo = initCombo;
applyVisualCombo(initCombo);
updateControlHint();
renderTrackList();
preloadSelectedTrack();
setSceneMode(false, false);

// Main Loop
let lastTime = performance.now();
const startClock = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  const elapsed = (now - startClock) / 1000;

  // Freeze gameplay & tunnel motion while paused
  if (isPaused) {
    composer.render();
    return;
  }

  const bass = audio.getBassEnergy();
  const input = tracker.update(dt);
  const L = input.left;
  const R = input.right;
  const T = input.tether;

  const targetScaleL = new THREE.Vector3().setScalar(L.isFist ? 0.62 : 1.0);
  const targetScaleR = new THREE.Vector3().setScalar(R.isFist ? 0.62 : 1.0);
  leftReticle.scale.lerp(targetScaleL, 0.25);
  rightReticle.scale.lerp(targetScaleR, 0.25);

  if (inRun && !resultsShown) {
    leftReticle.visible = L.active;
    leftReticle.position.set(L.x, L.y, CONFIG.hitPlaneZ);
    rightReticle.visible = R.active;
    rightReticle.position.set(R.x, R.y, CONFIG.hitPlaneZ);

    const state = runner.update(audio.getSongTime(), input, mapper.enabled, tracker.mode === 'camera');
    updatePlasmaTether(L, R, T.active, state.alignedGate, T.crushing, elapsed, bass);

    if (state.cue === 'crush') {
      hudCue.textContent = tracker.mode === 'camera' ? 'CLAP ON DROP' : 'CLICK / SPACE TO CRUSH';
    } else if (state.cue === 'wide') {
      hudCue.textContent = tracker.mode === 'camera' ? 'WIDE SPAN' : 'WIDE SPAN · PULL OUT';
    } else if (state.cue === 'tight') {
      hudCue.textContent = tracker.mode === 'camera' ? 'TIGHT SPAN' : 'TIGHT SPAN · PULL IN';
    } else {
      hudCue.textContent = '';
    }

    // Automatically bring up Accuracy & Score once the final note has been cleared (outro keeps playing + tunnel glides)
    if (!mapper.enabled && runner.isFinished() && !finishTimer) {
      audio.fadeOutCurrent(3.2);
      finishTimer = setTimeout(() => {
        if (inRun && !resultsShown) showResultsOverTunnel();
      }, 650);
    }

    mapper.updateBeatDisplay();
  } else {
    leftReticle.visible = false;
    rightReticle.visible = false;
    updatePlasmaTether(L, R, false, false, false, elapsed, bass);
    const vizEl = document.getElementById('active-track-viz');
    if (vizEl) {
      const bands = audio.getPreviewBands();
      const bars = vizEl.children;
      for (let i = 0; i < bars.length; i++) {
        const h = audio.isPreviewing ? Math.max(18, Math.min(100, bands[i] * 125)) : 16;
        bars[i].style.height = `${h}%`;
      }
      vizEl.classList.toggle('is-playing', audio.isPreviewing);
    }
  }

  cameraPunch *= Math.pow(0.06, dt);
  cameraShake *= Math.pow(0.02, dt);
  bloomBoost *= Math.pow(0.04, dt);
  bloomPass.strength = (reducedFx ? 0.32 : 0.82) + bloomBoost + (reducedFx ? 0 : Math.min(0.20, currentPerfStreak * 0.01));
  const sx = (Math.random() - 0.5) * cameraShake;
  const sy = (Math.random() - 0.5) * cameraShake;
  camera.position.set(sx, 0.1 + sy, 6.2 - cameraPunch);

  // Tunnel continues cruising smoothly while results overlay is up
  particles.update(dt, bass, resultsShown ? 0 : currentCombo, resultsShown ? 0 : currentPerfStreak);
  composer.render();
}
requestAnimationFrame(animate);
