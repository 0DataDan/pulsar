import * as THREE from 'three';
import { CONFIG } from './config.js';

function angleDiffRad(a, b) {
  let d = Math.abs(a - b) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return d;
}

export class ChartRunner {
  constructor(scene, particles, audio, onScoreEvent) {
    this.scene = scene;
    this.particles = particles;
    this.audio = audio;
    this.onScoreEvent = onScoreEvent;

    this.chart = null;
    this.isOverclock = false;
    this.theme = { left: CONFIG.colors.left, right: CONFIG.colors.right, spark: 0xffffff };
    this.coreShape = 'crystal';
    this.activeItems = [];
    this.nextNoteIdx = 0;

    // Gate geometries (normal, wide, tight, and slim translucent drift gate for breakdowns)
    this.barGeos = {
      normal: new THREE.BoxGeometry(3.2, 0.085, 0.085),
      wide:   new THREE.BoxGeometry(4.5, 0.095, 0.095),
      tight:  new THREE.BoxGeometry(1.75, 0.10, 0.10),
      drift:  new THREE.BoxGeometry(3.4, 0.042, 0.042),
    };
    this.capGeo = new THREE.SphereGeometry(0.16, 14, 14);
    this.driftCapGeo = new THREE.RingGeometry(0.10, 0.15, 20);
    this.bracketGeo = new THREE.BoxGeometry(0.075, 0.52, 0.08);

    // 4 Gravity Core geometry pairs for procedural visual combos
    this.coreGeos = {
      crystal:  { inner: new THREE.OctahedronGeometry(0.34, 0),  shell: new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.58, 0)) },
      monolith: { inner: new THREE.BoxGeometry(0.46, 0.46, 0.46), shell: new THREE.EdgesGeometry(new THREE.DodecahedronGeometry(0.58, 0)) },
      prism:    { inner: new THREE.TetrahedronGeometry(0.42, 0),  shell: new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.60, 0)) },
      geodesic: { inner: new THREE.IcosahedronGeometry(0.34, 0),  shell: new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(0.58, 1)) },
    };

    this.resetStats();
  }

  resetStats() {
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.perfectStreak = 0;
    this.maxPerfectStreak = 0;
    this.perfects = 0;
    this.goods = 0;
    this.misses = 0;
  }

  clearOrbs() {
    for (const item of this.activeItems) {
      this.scene.remove(item.group);
    }
    this.activeItems = [];
    this.nextNoteIdx = 0;
  }

  loadChart(chart, theme = null, coreShape = 'crystal') {
    this.clearOrbs();
    this.resetStats();
    this.chart = chart;
    this.theme = theme || { left: CONFIG.colors.left, right: CONFIG.colors.right, spark: 0xffffff };
    this.coreShape = coreShape || 'crystal';
    this.isOverclock = chart.difficulty === 'overclock';
    const secPerBeat = 60 / chart.bpm;
    const offsetSec = (chart.offsetMs || 0) / 1000;
    this.approachSec = (chart.approachBeats || 4) * secPerBeat;

    this.notes = chart.notes
      .map((n) => ({
        ...n,
        span: n.span || 'normal',
        time: offsetSec + n.beat * secPerBeat,
        wx: (n.x || 0) * CONFIG.planeHalfW,
        wy: (n.y || 0) * CONFIG.planeHalfH,
        angleRad: ((n.angle || 0) * Math.PI) / 180,
      }))
      .sort((a, b) => a.time - b.time);
  }

  _spawnItem(note) {
    const group = new THREE.Group();
    group.position.set(note.wx, note.wy, CONFIG.spawnZ);

    if (note.type === 'crush') {
      const innerMat = new THREE.MeshBasicMaterial({ color: this.theme.right });
      const cg = this.coreGeos[this.coreShape] || this.coreGeos.crystal;
      const inner = new THREE.Mesh(cg.inner, innerMat);
      const shellMat = new THREE.LineBasicMaterial({
        color: this.theme.left,
        transparent: true,
        opacity: 0.9,
      });
      const shell = new THREE.LineSegments(cg.shell, shellMat);
      group.add(inner, shell);
      this.scene.add(group);
      this.activeItems.push({
        note,
        type: 'crush',
        group,
        inner,
        innerMat,
        shell,
        shellMat,
        baseInner: new THREE.Color(this.theme.right),
        baseShell: new THREE.Color(this.theme.left),
        hit: false,
      });
    } else if (note.type === 'drift') {
      // Gentle translucent breakdown Drift Gate
      const barMat = new THREE.MeshBasicMaterial({
        color: this.theme.left,
        transparent: true,
        opacity: 0.52,
      });
      const bar = new THREE.Mesh(this.barGeos.drift, barMat);
      const capMatL = new THREE.MeshBasicMaterial({ color: this.theme.left, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
      const capMatR = new THREE.MeshBasicMaterial({ color: this.theme.right, side: THREE.DoubleSide, transparent: true, opacity: 0.72 });
      const leftCap = new THREE.Mesh(this.driftCapGeo, capMatL);
      leftCap.position.x = -1.7;
      const rightCap = new THREE.Mesh(this.driftCapGeo, capMatR);
      rightCap.position.x = 1.7;

      group.add(bar, leftCap, rightCap);
      group.rotation.z = note.angleRad;
      this.scene.add(group);
      this.activeItems.push({
        note,
        type: 'drift',
        spanType: 'normal',
        halfW: 1.7,
        group,
        barMat,
        baseColor: new THREE.Color(this.theme.left),
        alignedEarly: false,
        hit: false,
      });
    } else {
      const spanType = note.span || 'normal';
      const halfW = spanType === 'wide' ? 2.25 : spanType === 'tight' ? 0.875 : 1.6;
      const baseHex = spanType === 'wide' ? this.theme.right : this.theme.left;

      const barMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.88,
      });
      const bar = new THREE.Mesh(this.barGeos[spanType] || this.barGeos.normal, barMat);

      const leftCap = new THREE.Mesh(
        this.capGeo,
        new THREE.MeshBasicMaterial({ color: this.theme.left })
      );
      leftCap.position.x = -halfW;
      const rightCap = new THREE.Mesh(
        this.capGeo,
        new THREE.MeshBasicMaterial({ color: this.theme.right })
      );
      rightCap.position.x = halfW;
      group.add(bar, leftCap, rightCap);

      if (spanType !== 'normal') {
        const bMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
        const bL = new THREE.Mesh(this.bracketGeo, bMat);
        const bR = new THREE.Mesh(this.bracketGeo, bMat);
        bL.position.x = -halfW;
        bR.position.x = halfW;
        group.add(bL, bR);
      }

      group.rotation.z = note.angleRad;
      this.scene.add(group);
      this.activeItems.push({
        note,
        type: 'gate',
        spanType,
        halfW,
        group,
        barMat,
        baseColor: new THREE.Color(baseHex),
        alignedEarly: false,
        hit: false,
      });
    }
  }

  _registerHit(item, idx, grade, isCrush) {
    item.hit = true;
    const isDrift = item.type === 'drift';
    const diffMult = this.isOverclock ? 1.25 : 1.0;
    const typeMult = isCrush ? 1.5 : isDrift ? 0.75 : 1.0;
    const pts = (grade === 'PERFECT' ? 300 : 150) * typeMult * diffMult;
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.score += pts * (1 + Math.floor(this.combo / 10) * 0.25);

    if (grade === 'PERFECT') {
      this.perfects++;
      this.perfectStreak++;
      if (this.perfectStreak > this.maxPerfectStreak) this.maxPerfectStreak = this.perfectStreak;
    } else {
      this.goods++;
      this.perfectStreak = 0;
    }

    if (isCrush) {
      this.particles.spawnCrushExplosion(item.note.wx, item.note.wy, CONFIG.hitPlaneZ, this.theme);
      this.audio.playCrushSfx(grade);
      this.onScoreEvent(grade === 'PERFECT' ? 'CRUSH' : 'GOOD', this.getSnapshot(), { isCrush: true, isPerfect: grade === 'PERFECT' });
    } else if (isDrift) {
      const c = Math.cos(item.note.angleRad);
      const s = Math.sin(item.note.angleRad);
      for (const offset of [-1.1, 1.1]) {
        this.particles.spawnBurst(
          item.note.wx + c * offset, item.note.wy + s * offset, CONFIG.hitPlaneZ,
          this.theme.left, -s * 2.5, c * 2.5, 18
        );
      }
      this.audio.playDriftSfx();
      this.onScoreEvent(grade, this.getSnapshot(), { isCrush: false, isPerfect: grade === 'PERFECT' });
    } else {
      const c = Math.cos(item.note.angleRad);
      const s = Math.sin(item.note.angleRad);
      const edge = item.halfW * 0.82;
      for (const offset of [-edge, 0, edge]) {
        const bx = item.note.wx + c * offset;
        const by = item.note.wy + s * offset;
        const col = offset < 0 ? this.theme.left : offset > 0 ? this.theme.right : 0xffffff;
        this.particles.spawnBurst(bx, by, CONFIG.hitPlaneZ, col, -s * 5, c * 5, 36);
      }
      this.audio.playHitSfx(grade, 'left');
      this.onScoreEvent(grade, this.getSnapshot(), { isCrush: false, isPerfect: grade === 'PERFECT' });
    }

    this.scene.remove(item.group);
    this.activeItems.splice(idx, 1);
  }

  update(songTime, input, isMapperMode, isCameraMode = false) {
    if (!this.chart || isMapperMode) return { alignedGate: false, cue: '' };

    while (
      this.nextNoteIdx < this.notes.length &&
      this.notes[this.nextNoteIdx].time - this.approachSec <= songTime
    ) {
      this._spawnItem(this.notes[this.nextNoteIdx]);
      this.nextNoteIdx++;
    }

    const tether = input.tether || { active: false, angle: 0, midX: 0, midY: 0, span: 3.2, crushing: false };
    const totalDist = CONFIG.hitPlaneZ - CONFIG.spawnZ;
    const latencyComp = isCameraMode ? 0.085 : 0.0;

    const perfectWin = this.isOverclock
      ? (isCameraMode ? 0.12  : 0.088)
      : (isCameraMode ? 0.13  : 0.095);
    const goodWin = this.isOverclock
      ? (isCameraMode ? 0.22  : 0.18)
      : (isCameraMode ? 0.24  : 0.19);
    const angleTol = (
      this.isOverclock
        ? (isCameraMode ? 20 : 18)
        : (isCameraMode ? 24 : 20)
    ) * (Math.PI / 180);
    const elevTol = (this.isOverclock && isCameraMode) ? 1.35 : 1.65;

    const white = new THREE.Color(0xffffff);
    let anyAlignedGate = false;
    let cue = '';
    let nearestCueDt = Infinity;

    for (let i = this.activeItems.length - 1; i >= 0; i--) {
      const item = this.activeItems[i];
      const dtToHit = item.note.time - songTime;
      const evalDt = dtToHit + latencyComp;
      const progress = 1 - dtToHit / this.approachSec;
      const rawZ = CONFIG.spawnZ + progress * totalDist;
      const clampedZ = Math.min(CONFIG.hitPlaneZ + 0.45, rawZ);

      item.group.position.z = clampedZ;
      const pastFade = rawZ > CONFIG.hitPlaneZ ? Math.max(0.25, 1 - (rawZ - CONFIG.hitPlaneZ) * 0.35) : 1;

      if (item.type === 'crush') {
        item.inner.rotation.x += 0.04;
        item.inner.rotation.y += 0.05;
        item.shell.rotation.y -= 0.03;
        item.shell.rotation.z += 0.025;

        const nearBeat = Math.abs(evalDt) <= goodWin * 1.4;
        if (evalDt <= 0.65 && evalDt >= -goodWin && Math.abs(evalDt) < nearestCueDt) {
          nearestCueDt = Math.abs(evalDt);
          cue = 'crush';
        }

        const scale = (0.72 + Math.max(0, Math.min(1, progress)) * 0.42) * pastFade;
        item.group.scale.setScalar(nearBeat && tether.crushing ? scale * 0.82 : scale);
        item.innerMat.color.copy(item.baseInner).lerp(white, nearBeat ? 0.5 : 0.0);

        const crushEarly = isCameraMode ? 0.175 : 0.13;
        const crushLate = isCameraMode ? 0.24 : 0.19;
        if (!item.hit && evalDt <= crushEarly && evalDt >= -crushLate && tether.crushing) {
          const grade = Math.abs(evalDt) <= Math.max(perfectWin, 0.145) ? 'PERFECT' : 'GOOD';
          this._registerHit(item, i, grade, true);
          continue;
        }
      } else {
        let spanOk = true;
        if (item.spanType === 'wide') {
          spanOk = tether.span >= (isCameraMode ? 2.90 : 2.95);
        } else if (item.spanType === 'tight') {
          spanOk = tether.span <= (isCameraMode ? 2.85 : 2.80);
        }

        if (item.spanType !== 'normal' && evalDt <= 0.95 && evalDt >= -goodWin && Math.abs(evalDt) < nearestCueDt) {
          nearestCueDt = Math.abs(evalDt);
          cue = item.spanType;
        }

        const tol = item.type === 'drift' ? (angleTol + 0.12) : angleTol;
        const isAligned =
          tether.active &&
          spanOk &&
          angleDiffRad(tether.angle, item.note.angleRad) <= tol &&
          Math.abs(tether.midY - item.note.wy) <= elevTol;

        if (isAligned && progress > 0.45) anyAlignedGate = true;

        const scale = (0.78 + Math.max(0, Math.min(1, progress)) * 0.26) * pastFade;
        item.group.scale.setScalar(scale);

        const strikeGlow = Math.max(0, Math.min(1, (progress - 0.78) / 0.22));
        item.barMat.color.copy(item.baseColor).lerp(white, isAligned ? 0.78 : strikeGlow * 0.25);
        item.barMat.opacity = item.type === 'drift'
          ? (isAligned ? 0.88 : 0.48)
          : (isAligned ? 1.0 : 0.72);

        if (!item.hit && Math.abs(evalDt) <= goodWin) {
          if (isAligned) {
            if (evalDt <= perfectWin) {
              const grade = Math.abs(evalDt) <= perfectWin ? 'PERFECT' : 'GOOD';
              this._registerHit(item, i, grade, false);
              continue;
            } else {
              item.alignedEarly = true;
            }
          } else if (item.alignedEarly) {
            this._registerHit(item, i, 'GOOD', false);
            continue;
          }
        }
      }

      if (!item.hit && evalDt < -goodWin) {
        this.combo = 0;
        this.perfectStreak = 0;
        this.misses++;
        this.audio.triggerMissWarp();
        this.scene.remove(item.group);
        this.activeItems.splice(i, 1);
        this.onScoreEvent('MISS', this.getSnapshot(), { isCrush: false, isPerfect: false });
      }
    }

    return { alignedGate: anyAlignedGate, cue };
  }

  isFinished() {
    return !!(
      this.notes &&
      this.notes.length > 0 &&
      this.nextNoteIdx >= this.notes.length &&
      this.activeItems.length === 0
    );
  }

  getSnapshot() {
    const judged = this.perfects + this.goods + this.misses;
    const hits = this.perfects + this.goods;
    const acc = judged ? (hits / judged) * 100 : 100;
    const isFlawless = judged > 0 && this.misses === 0 && this.goods === 0;
    return {
      score: Math.round(this.score),
      combo: this.combo,
      maxCombo: this.maxCombo,
      perfectStreak: this.perfectStreak,
      maxPerfectStreak: this.maxPerfectStreak,
      accuracy: acc.toFixed(1),
      isFlawless,
      perfects: this.perfects,
      goods: this.goods,
      misses: this.misses,
    };
  }
}
