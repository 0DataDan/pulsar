import { CONFIG } from './config.js';

export const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],
  [0,5],[5,6],[6,7],[7,8],
  [5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],
  [13,17],[17,18],[18,19],[19,20],[0,17]
];

class OneEuroFilter {
  constructor(minCutoff = 5.0, beta = 3.6, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }

  _alpha(cutoff, dt) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  reset(val = null) {
    this.xPrev = val;
    this.dxPrev = 0;
  }

  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const safeDt = Math.max(dt, 0.008);
    const dx = (x - this.xPrev) / safeDt;
    const aD = this._alpha(this.dCutoff, safeDt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const aX = this._alpha(cutoff, safeDt);
    const xHat = aX * x + (1 - aX) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }
}

const DROPOUT_GRACE_MS = 450;

function detectFist(lm, wasFist) {
  const palmScale = Math.max(0.02, Math.hypot(lm[9].x - lm[0].x, lm[9].y - lm[0].y));
  const tips = [8, 12, 16, 20];
  let sum = 0;
  for (const idx of tips) {
    sum += Math.hypot(lm[idx].x - lm[0].x, lm[idx].y - lm[0].y);
  }
  const ratio = (sum / 4) / palmScale;
  return wasFist ? ratio < 1.48 : ratio < 1.36;
}

export class HandTracker {
  constructor(videoEl, hudCanvasEl, camera) {
    this.video = videoEl;
    this.hudCanvas = hudCanvasEl;
    this.hudCtx = hudCanvasEl ? hudCanvasEl.getContext('2d') : null;
    this.camera = camera;
    this.mode = 'mouse';
    this.landmarker = null;
    this.stream = null;
    this.lastVideoTime = -1;
    this.lastDetectTime = 0;

    this.centerY = 0.62;
    this.leftHex = '#f2f0ea';
    this.rightHex = '#ff3b1f';
    this.spanX = 0.34;
    this.spanY = 0.28;

    // Clap detector state (handles rapid closing + 2-to-1 MediaPipe overlap merge)
    this.prevSpan = 3.2;
    this.lastBothCloseTime = 0;
    this.clapUntil = 0;

    this.filters = {
      left:  { x: new OneEuroFilter(), y: new OneEuroFilter() },
      right: { x: new OneEuroFilter(), y: new OneEuroFilter() },
    };

    this.hands = {
      left:  { active: false, x: -1.4, y: 0, prevX: -1.4, prevY: 0, vx: 0, vy: 0, isFist: false, landmarks: null, lastSeen: 0, lastPx: 0.32, lastPy: 0.62, ghost: false },
      right: { active: false, x:  1.4, y: 0, prevX:  1.4, prevY: 0, vx: 0, vy: 0, isFist: false, landmarks: null, lastSeen: 0, lastPx: 0.68, lastPy: 0.62, ghost: false },
    };

    // Compass Pivot mouse/trackpad tether state
    this.mouseAngle = 0;
    this.mouseTargetAngle = 0;
    this.mouseHalfSpan = 1.65;
    this.mouseTargetHalfSpan = 1.65;
    this.mouseKeys = { left: false, right: false, wide: false, tight: false };
    this.mouseActive = false;
    this.mouseCrushDown = false;
    this.mouseCrushUntil = 0;

    window.addEventListener('pointermove', (e) => {
      const dx = (e.clientX / window.innerWidth) * 2 - 1;
      const dy = -((e.clientY / window.innerHeight) * 2 - 1);
      const dist = Math.hypot(dx, dy);
      if (dist > 0.06) {
        const raw = dx >= 0 ? Math.atan2(dy, dx) : Math.atan2(-dy, -dx);
        const maxTilt = Math.PI * 0.36;
        this.mouseTargetAngle = Math.max(-maxTilt, Math.min(maxTilt, raw));
        const normR = Math.max(0, Math.min(1, (dist - 0.12) / 0.73));
        this.mouseTargetHalfSpan = 0.80 + normR * 1.65;
      }
      this.mouseActive = true;
    });

    window.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'mouse' || e.target.closest('button, input, textarea')) return;
      this.mouseCrushDown = true;
      this.mouseCrushUntil = performance.now() + 200;
    });
    window.addEventListener('pointerup', () => {
      this.mouseCrushDown = false;
    });
    window.addEventListener('keydown', (e) => {
      if (this.mode !== 'mouse') return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.mouseKeys.left = true;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.mouseKeys.right = true;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.mouseKeys.wide = true;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.mouseKeys.tight = true;
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.mouseCrushDown = true;
        this.mouseCrushUntil = performance.now() + 200;
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.mouseKeys.left = false;
      if (e.code === 'ArrowRight' || e.code === 'KeyD') this.mouseKeys.right = false;
      if (e.code === 'ArrowUp' || e.code === 'KeyW') this.mouseKeys.wide = false;
      if (e.code === 'ArrowDown' || e.code === 'KeyS') this.mouseKeys.tight = false;
      if (e.code === 'Space') this.mouseCrushDown = false;
    });
  }

  setTheme(theme) {
    if (!theme) return;
    this.leftHex = '#' + theme.left.toString(16).padStart(6, '0');
    this.rightHex = '#' + theme.right.toString(16).padStart(6, '0');
  }

  recenter() {
    const ys = [];
    if (this.hands.left.active) ys.push(this.hands.left.lastPy);
    if (this.hands.right.active) ys.push(this.hands.right.lastPy);
    if (!ys.length) return false;
    const avgY = ys.reduce((a, b) => a + b, 0) / ys.length;
    this.centerY = Math.max(0.28, Math.min(0.82, avgY));
    return true;
  }

  async enableCamera(onStatus) {
    if (onStatus) onStatus('LOADING MEDIAPIPE HANDLANDMARKER...');
    if (!this.landmarker) {
      const vision = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/+esm');
      const fileset = await vision.FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm'
      );
      this.landmarker = await vision.HandLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.22,
        minHandPresenceConfidence: 0.22,
        minTrackingConfidence: 0.22,
      });
    }
    if (!this.stream) {
      if (onStatus) onStatus('REQUESTING WEBCAM...');
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 60 } },
        audio: false,
      });
      this.video.srcObject = this.stream;
      await this.video.play();
    }
    this.mode = 'camera';
    if (this.hudCanvas) this.hudCanvas.classList.add('is-live');
    if (onStatus) onStatus('PLASMA TETHER + CLAP-CRUSH ACTIVE · [R] RECENTER');
  }

  enableMouse() {
    this.mode = 'mouse';
    if (this.hudCanvas) this.hudCanvas.classList.remove('is-live');
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
    if (this.video) {
      this.video.srcObject = null;
    }
    this.lastVideoTime = -1;
    this.hands.left.active = false;
    this.hands.right.active = false;
    this.hands.left.landmarks = null;
    this.hands.right.landmarks = null;
  }

  _drawBlackoutHud(isClapping) {
    if (!this.hudCtx || !this.hudCanvas) return;
    const ctx = this.hudCtx;
    const w = this.hudCanvas.width;
    const h = this.hudCanvas.height;

    ctx.fillStyle = isClapping ? '#141414' : '#000000';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h * this.centerY); ctx.lineTo(w, h * this.centerY);
    ctx.stroke();

    if (this.hands.left.landmarks && this.hands.right.landmarks) {
      const lp = this.hands.left.landmarks[9];
      const rp = this.hands.right.landmarks[9];
      ctx.strokeStyle = (isClapping || this.hands.left.isFist || this.hands.right.isFist)
        ? 'rgba(255, 255, 255, 0.92)'
        : 'rgba(242, 240, 234, 0.45)';
      ctx.lineWidth = isClapping ? 2.4 : 1.5;
      ctx.beginPath();
      ctx.moveTo((1 - lp.x) * w, lp.y * h);
      ctx.lineTo((1 - rp.x) * w, rp.y * h);
      ctx.stroke();
    }

    const drawSkeleton = (landmarks, color, isHot, isGhost) => {
      if (!landmarks) return;
      ctx.save();
      ctx.globalAlpha = isGhost ? 0.35 : 1.0;
      ctx.strokeStyle = isHot ? '#ffffff' : color;
      ctx.lineWidth = isHot ? 2.0 : 1.4;
      ctx.shadowColor = color;
      ctx.shadowBlur = isHot ? 10 : 5;
      for (const [a, b] of HAND_CONNECTIONS) {
        const pa = landmarks[a];
        const pb = landmarks[b];
        ctx.beginPath();
        ctx.moveTo((1 - pa.x) * w, pa.y * h);
        ctx.lineTo((1 - pb.x) * w, pb.y * h);
        ctx.stroke();
      }
      ctx.restore();
    };

    drawSkeleton(this.hands.left.landmarks, this.leftHex, isClapping || this.hands.left.isFist, this.hands.left.ghost);
    drawSkeleton(this.hands.right.landmarks, this.rightHex, isClapping || this.hands.right.isFist, this.hands.right.ghost);
  }

  update(dt) {
    const safeDt = Math.max(dt, 0.008);
    const now = performance.now();

    if (this.mode === 'mouse') {
      const maxTilt = Math.PI * 0.36;
      if (this.mouseKeys.left)  this.mouseTargetAngle = Math.min(maxTilt, this.mouseTargetAngle + 2.8 * safeDt);
      if (this.mouseKeys.right) this.mouseTargetAngle = Math.max(-maxTilt, this.mouseTargetAngle - 2.8 * safeDt);
      if (this.mouseKeys.wide)  this.mouseTargetHalfSpan = Math.min(2.45, this.mouseTargetHalfSpan + 2.6 * safeDt);
      if (this.mouseKeys.tight) this.mouseTargetHalfSpan = Math.max(0.80, this.mouseTargetHalfSpan - 2.6 * safeDt);

      this.mouseAngle += (this.mouseTargetAngle - this.mouseAngle) * Math.min(1, safeDt * 22);
      this.mouseHalfSpan += (this.mouseTargetHalfSpan - this.mouseHalfSpan) * Math.min(1, safeDt * 18);

      const angle = this.mouseAngle;
      const isCrush = this.mouseCrushDown || now < this.mouseCrushUntil;
      const halfSpan = isCrush ? Math.min(this.mouseHalfSpan, 0.65) : this.mouseHalfSpan;
      const cy = 0;

      const lx = -Math.cos(angle) * halfSpan;
      const ly = cy - Math.sin(angle) * halfSpan;
      const rx =  Math.cos(angle) * halfSpan;
      const ry = cy + Math.sin(angle) * halfSpan;

      for (const [side, tx, ty] of [['left', lx, ly], ['right', rx, ry]]) {
        const h = this.hands[side];
        h.prevX = h.x;
        h.prevY = h.y;
        h.x = tx;
        h.y = ty;
        h.vx = (h.x - h.prevX) / safeDt;
        h.vy = (h.y - h.prevY) / safeDt;
        h.isFist = isCrush;
        h.active = true;
      }

      return {
        left: this.hands.left,
        right: this.hands.right,
        tether: {
          active: true,
          angle,
          midX: 0,
          midY: cy,
          span: halfSpan * 2,
          clapping: isCrush,
          crushing: isCrush,
        },
      };
    }

    for (const side of ['left', 'right']) {
      this.hands[side].prevX = this.hands[side].x;
      this.hands[side].prevY = this.hands[side].y;
    }

    if (this.landmarker && this.video.readyState >= 2 && this.video.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = this.video.currentTime;
      const detectDt = this.lastDetectTime ? Math.max(0.012, Math.min(0.1, (now - this.lastDetectTime) / 1000)) : 0.033;
      this.lastDetectTime = now;

      const res = this.landmarker.detectForVideo(this.video, now);
      const detected = [];
      if (res.landmarks && res.landmarks.length) {
        res.landmarks.forEach((lm) => {
          const px = 1 - ((lm[0].x + lm[5].x + lm[17].x) / 3);
          const py = (lm[0].y + lm[5].y + lm[17].y) / 3;
          detected.push({ lm, px, py });
        });
      }

      const seen = { left: false, right: false };
      if (detected.length >= 2) {
        detected.sort((a, b) => a.px - b.px);
        this._applyDetection('left', detected[0], now, detectDt);
        this._applyDetection('right', detected[detected.length - 1], now, detectDt);
        seen.left = true;
        seen.right = true;

        // Clap check 1: palms physically touching (~1.4-1.6 world units between palm centers) OR closing inward
        const curSpan = Math.hypot(
          this.hands.right.x - this.hands.left.x,
          this.hands.right.y - this.hands.left.y
        );
        const closingSpeed = (this.prevSpan - curSpan) / detectDt;
        if (curSpan < 3.5) {
          this.lastBothCloseTime = now;
        }
        if (curSpan < 1.65 || (curSpan < 2.55 && closingSpeed > 2.5)) {
          this.clapUntil = Math.max(this.clapUntil, now + 280);
        }
        this.prevSpan = curSpan;
      } else if (detected.length === 1) {
        const d = detected[0];
        // Clap check 2: 2 hands suddenly merged into 1 central silhouette on impact (even on fast 1-frame claps)
        if (now - this.lastBothCloseTime < 320 && d.px > 0.20 && d.px < 0.80) {
          this.clapUntil = Math.max(this.clapUntil, now + 280);
          // Hold occluded hand alive through the clap so the tether doesn't drop on pull-apart
          this.hands.left.lastSeen = now;
          this.hands.right.lastSeen = now;
        }

        const L = this.hands.left;
        const R = this.hands.right;
        let side;
        if (L.active && R.active) {
          const dL = Math.hypot(d.px - L.lastPx, d.py - L.lastPy);
          const dR = Math.hypot(d.px - R.lastPx, d.py - R.lastPy);
          side = dL <= dR ? 'left' : 'right';
        } else {
          side = d.px < 0.5 ? 'left' : 'right';
        }
        this._applyDetection(side, d, now, detectDt);
        seen[side] = true;
      }

      for (const side of ['left', 'right']) {
        const h = this.hands[side];
        if (!seen[side]) {
          h.ghost = true;
          if (now - h.lastSeen > DROPOUT_GRACE_MS) {
            h.active = false;
            h.isFist = false;
            h.landmarks = null;
            h.ghost = false;
            this.filters[side].x.reset();
            this.filters[side].y.reset();
          }
        } else {
          h.ghost = false;
        }
      }

      this._drawBlackoutHud(now < this.clapUntil);
    }

    for (const side of ['left', 'right']) {
      const h = this.hands[side];
      h.vx = (h.x - h.prevX) / safeDt;
      h.vy = (h.y - h.prevY) / safeDt;
    }

    const L = this.hands.left;
    const R = this.hands.right;
    const bothActive = L.active && R.active;
    const dx = R.x - L.x;
    const dy = R.y - L.y;
    const isClapping = now < this.clapUntil;
    const isFistBackup = (L.active && L.isFist) || (R.active && R.isFist);

    return {
      left: L,
      right: R,
      tether: {
        active: bothActive,
        angle: bothActive ? Math.atan2(dy, dx) : 0,
        midX: bothActive ? (L.x + R.x) * 0.5 : 0,
        midY: bothActive ? (L.y + R.y) * 0.5 : 0,
        span: bothActive ? Math.hypot(dx, dy) : 0,
        clapping: isClapping,
        crushing: isClapping || isFistBackup,
      },
    };
  }

  _applyDetection(side, d, now, detectDt) {
    const normX = Math.max(-1.12, Math.min(1.12, (d.px - 0.5) / this.spanX));
    const normY = Math.max(-1.12, Math.min(1.12, -((d.py - this.centerY) / this.spanY)));
    const rawX = normX * CONFIG.planeHalfW;
    const rawY = normY * CONFIG.planeHalfH;

    const h = this.hands[side];
    const f = this.filters[side];

    if (!h.active) {
      f.x.reset(rawX);
      f.y.reset(rawY);
      h.x = rawX;
      h.y = rawY;
    } else {
      h.x = f.x.filter(rawX, detectDt);
      h.y = f.y.filter(rawY, detectDt);
    }

    h.isFist = detectFist(d.lm, h.isFist);
    h.lastPx = d.px;
    h.lastPy = d.py;
    h.active = true;
    h.ghost = false;
    h.landmarks = d.lm;
    h.lastSeen = now;
  }
}
