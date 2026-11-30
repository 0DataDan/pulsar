import * as THREE from 'three';

function makeCrispGlowSprite() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.42, 'rgba(255,255,255,0.32)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.06)');
  g.addColorStop(1.0, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

function makePolygonLoopGeo(sides, rotOffset = 0) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + rotOffset;
    pts.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}

export class ParticleSystem {
  constructor(scene) {
    this.scene = scene;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.glowTex = makeCrispGlowSprite();
    this.gameplayMode = false;
    this.reducedMotion = false;

    this.theme = { left: 0xf2f0ea, right: 0xff3b1f, spark: 0xff7a59, tunnel: 0x303038 };
    this.ringShape = 'circle';
    this.tunnelMotion = 'static';
    this.warpStyle = 'starfield';
    this.coreShape = 'crystal';
    this.shockwaveStyle = 'triple_ring';
    this.elapsed = 0;

    this.tunnelWaveAge = 99;
    this.tunnelWaveColor = new THREE.Color(0xff3b1f);

    // Pre-allocated geometries for instant zero-leak visual combo switching
    this.ringGeos = {
      circle:   new THREE.RingGeometry(4.14, 4.20, 64),
      hexagon:  new THREE.RingGeometry(4.18, 4.26, 6),
      octagon:  new THREE.RingGeometry(4.16, 4.24, 8),
      square:   new THREE.RingGeometry(4.35, 4.44, 4),
      diamond:  new THREE.RingGeometry(4.35, 4.44, 4),
      triangle: new THREE.RingGeometry(4.55, 4.65, 3),
    };

    this.shockLoopGeos = {
      circle:   makePolygonLoopGeo(64),
      hexagon:  makePolygonLoopGeo(6),
      octagon:  makePolygonLoopGeo(8),
      square:   makePolygonLoopGeo(4, Math.PI / 4),
      diamond:  makePolygonLoopGeo(4, 0),
      triangle: makePolygonLoopGeo(3, Math.PI / 2),
    };

    this.thinRingGeo = new THREE.RingGeometry(0.962, 1.0, 80);
    this.crossFlareGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-1.4, 0, 0), new THREE.Vector3(1.4, 0, 0),
      new THREE.Vector3(0, -1.4, 0), new THREE.Vector3(0, 1.4, 0),
    ]);

    this.shardGeos = {
      crystal:  new THREE.OctahedronGeometry(0.12, 0),
      monolith: new THREE.BoxGeometry(0.16, 0.16, 0.16),
      prism:    new THREE.TetrahedronGeometry(0.14, 0),
      geodesic: new THREE.IcosahedronGeometry(0.11, 0),
    };

    this.shockwaves = [];
    this.flashes = [];
    this.flashGeo = new THREE.PlaneGeometry(1, 1);
    this.shards = [];

    this._initTunnelDust();
    this._initWarpLines();
    this._initGridRails();
    this._initHelixRibbons();
    this._initTunnelRings();
    this._initEmberPool(1600);
    this._initStreakPool(800);
  }

  setReducedMotion(reduced) {
    this.reducedMotion = Boolean(reduced);
    this._syncWarpVisibility();
  }

  setGameplayMode(active) {
    this.gameplayMode = active;
    this.dust.visible = active;
    this._syncWarpVisibility();
    for (const r of this.rings) r.visible = active;
  }

  _syncWarpVisibility() {
    const showWarp = this.gameplayMode && !this.reducedMotion;
    this.warpLines.visible = showWarp && (this.warpStyle === 'starfield' || this.warpStyle === 'hyper_needles');
    this.gridRails.visible = showWarp && this.warpStyle === 'grid_rails';
    this.helixGroup.visible = showWarp && this.warpStyle === 'dual_helix';
  }

  applyVisualCombo(combo) {
    if (!combo) return;
    this.ringShape = combo.ringShape || 'circle';
    this.tunnelMotion = combo.tunnelMotion || 'static';
    this.warpStyle = combo.warpStyle || 'starfield';
    this.coreShape = combo.coreShape || 'crystal';
    this.shockwaveStyle = combo.shockwaveStyle || 'triple_ring';

    // Swap tunnel ring geometry & base rotation
    const geo = this.ringGeos[this.ringShape] || this.ringGeos.circle;
    const baseRot =
      this.ringShape === 'square' ? Math.PI / 4 :
      this.ringShape === 'triangle' ? Math.PI / 2 : 0;

    this.rings.forEach((r, idx) => {
      r.geometry = geo;
      r.userData.baseRot = baseRot + (this.tunnelMotion === 'helix_twist' ? idx * 0.22 : 0);
      r.rotation.z = r.userData.baseRot;
    });

    this.setTheme(combo.theme);
    this._syncWarpVisibility();
  }

  setTheme(theme) {
    if (!theme) return;
    this.theme = { ...theme };
    this.ringBaseCol.setHex(theme.tunnel || 0x2a2a32);
    this.ringHotCol.setHex(theme.left);
    this.ringPeakCol.setHex(theme.right);
    this.tunnelWaveColor.setHex(theme.right);

    const c1 = new THREE.Color(theme.left);
    const c2 = new THREE.Color(theme.right);
    const c3 = new THREE.Color(0x64748b);

    // Recolor tunnel dust
    const colArr = this.dust.geometry.attributes.color.array;
    for (let i = 0; i < colArr.length / 3; i++) {
      const r = ((i * 2654435761) % 100) / 100;
      const c = r < 0.28 ? c1 : r < 0.46 ? c2 : c3;
      colArr[i * 3] = c.r;
      colArr[i * 3 + 1] = c.g;
      colArr[i * 3 + 2] = c.b;
    }
    this.dust.geometry.attributes.color.needsUpdate = true;

    // Recolor warp streaks
    const wCol = this.warpLines.geometry.attributes.color.array;
    for (let i = 0; i < this.warpCount; i++) {
      const c = i % 3 === 0 ? c2 : c1;
      const i6 = i * 6;
      wCol[i6] = c.r * 0.5;
      wCol[i6 + 1] = c.g * 0.5;
      wCol[i6 + 2] = c.b * 0.5;
      wCol[i6 + 3] = c.r * 0.05;
      wCol[i6 + 4] = c.g * 0.05;
      wCol[i6 + 5] = c.b * 0.05;
    }
    this.warpLines.geometry.attributes.color.needsUpdate = true;

    // Recolor grid rails & helix ribbons
    this.gridRailsMat.color.copy(c1).lerp(c2, 0.35);
    this.helixMatA.color.copy(c1);
    this.helixMatB.color.copy(c2);
  }

  _initTunnelDust() {
    const count = 1400;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const c1 = new THREE.Color(this.theme.left);
    const c2 = new THREE.Color(this.theme.right);
    const c3 = new THREE.Color(0x64748b);

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const radius = 3.7 + Math.random() * 7.2;
      pos[i * 3] = Math.cos(angle) * radius;
      pos[i * 3 + 1] = Math.sin(angle) * radius;
      pos[i * 3 + 2] = -Math.random() * 65 + 6;

      const pick = Math.random();
      const c = pick < 0.28 ? c1 : pick < 0.46 ? c2 : c3;
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.dustMat = new THREE.PointsMaterial({
      size: 0.16,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.dust = new THREE.Points(geo, this.dustMat);
    this.dust.visible = false;
    this.scene.add(this.dust);
  }

  _initWarpLines() {
    this.warpCount = 100;
    this.warpPos = new Float32Array(this.warpCount * 6);
    this.warpCol = new Float32Array(this.warpCount * 6);
    this.warpMeta = [];

    for (let i = 0; i < this.warpCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 4.4 + Math.random() * 4.8;
      this.warpMeta.push({
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad,
        z: -Math.random() * 62,
        len: 1.5 + Math.random() * 2.5,
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.warpPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.warpCol, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.58,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.warpLines = new THREE.LineSegments(geo, mat);
    this.warpLines.visible = false;
    this.warpLines.frustumCulled = false;
    this.scene.add(this.warpLines);
  }

  // Architectural longitudinal laser rails running the length of the tunnel
  _initGridRails() {
    const railCount = 8;
    const pts = [];
    for (let i = 0; i < railCount; i++) {
      const a = (i / railCount) * Math.PI * 2 + Math.PI / 8;
      const x = Math.cos(a) * 4.22;
      const y = Math.sin(a) * 4.22;
      pts.push(new THREE.Vector3(x, y, 5), new THREE.Vector3(x, y, -62));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    this.gridRailsMat = new THREE.LineBasicMaterial({
      color: this.theme.left,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.gridRails = new THREE.LineSegments(geo, this.gridRailsMat);
    this.gridRails.visible = false;
    this.scene.add(this.gridRails);
  }

  // Twin spiraling helix ribbons running down the tunnel walls
  _initHelixRibbons() {
    this.helixGroup = new THREE.Group();
    const steps = 110;
    const makeHelix = (phaseOffset, mat) => {
      const pts = [];
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const z = 5 - t * 65;
        const a = t * Math.PI * 7 + phaseOffset;
        pts.push(new THREE.Vector3(Math.cos(a) * 4.35, Math.sin(a) * 4.35, z));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      return new THREE.Line(geo, mat);
    };

    this.helixMatA = new THREE.LineBasicMaterial({
      color: this.theme.left,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.helixMatB = new THREE.LineBasicMaterial({
      color: this.theme.right,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.helixGroup.add(makeHelix(0, this.helixMatA));
    this.helixGroup.add(makeHelix(Math.PI, this.helixMatB));
    this.helixGroup.visible = false;
    this.scene.add(this.helixGroup);
  }

  _initTunnelRings() {
    this.rings = [];
    this.ringBaseCol = new THREE.Color(0x2a2a36);
    this.ringHotCol = new THREE.Color(this.theme.left);
    this.ringPeakCol = new THREE.Color(this.theme.right);
    for (let i = 0; i < 9; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x2a2a36,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.48,
      });
      const mesh = new THREE.Mesh(this.ringGeos.circle, mat);
      mesh.position.z = -i * 6.5;
      mesh.userData.baseRot = 0;
      mesh.userData.idx = i;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push(mesh);
    }
  }

  _initEmberPool(maxCount) {
    this.maxEmber = maxCount;
    this.emberCursor = 0;
    this.ePos = new Float32Array(maxCount * 3);
    this.eVel = new Float32Array(maxCount * 3);
    this.eCol = new Float32Array(maxCount * 3);
    this.eSize = new Float32Array(maxCount);
    this.eAlpha = new Float32Array(maxCount);
    this.eLife = new Float32Array(maxCount);
    this.eMaxLife = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.ePos[i * 3 + 2] = 999;
      this.eLife[i] = 0;
      this.eAlpha[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.ePos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.eCol, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.eSize, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.eAlpha, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: { uPixelRatio: { value: this.dpr } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float px = (aSize * 52.0 * uPixelRatio) / max(1.0, -mv.z);
          gl_PointSize = clamp(px, 2.0, 22.0 * uPixelRatio);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.48, 0.0, d);
          vec3 col = mix(vColor, vec3(1.0), pow(core, 2.6) * 0.8);
          gl_FragColor = vec4(col, pow(core, 1.45) * vAlpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    this.emberPoints = new THREE.Points(geo, mat);
    this.emberPoints.frustumCulled = false;
    this.scene.add(this.emberPoints);
  }

  _initStreakPool(maxCount) {
    this.maxStreak = maxCount;
    this.streakCursor = 0;
    this.sPos = new Float32Array(maxCount * 6);
    this.sCol = new Float32Array(maxCount * 6);
    this.sHead = new Float32Array(maxCount * 3);
    this.sVel = new Float32Array(maxCount * 3);
    this.sBaseCol = new Float32Array(maxCount * 3);
    this.sLife = new Float32Array(maxCount);
    this.sMaxLife = new Float32Array(maxCount);

    for (let i = 0; i < maxCount; i++) {
      this.sPos[i * 6 + 2] = 999;
      this.sPos[i * 6 + 5] = 999;
      this.sLife[i] = 0;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.sCol, 3));
    const mat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.streakLines = new THREE.LineSegments(geo, mat);
    this.streakLines.frustumCulled = false;
    this.scene.add(this.streakLines);
  }

  _emitEmber(x, y, z, vx, vy, vz, color, size, life) {
    const idx = this.emberCursor;
    this.emberCursor = (this.emberCursor + 1) % this.maxEmber;
    this.ePos[idx * 3] = x;
    this.ePos[idx * 3 + 1] = y;
    this.ePos[idx * 3 + 2] = z;
    this.eVel[idx * 3] = vx;
    this.eVel[idx * 3 + 1] = vy;
    this.eVel[idx * 3 + 2] = vz;
    this.eCol[idx * 3] = color.r;
    this.eCol[idx * 3 + 1] = color.g;
    this.eCol[idx * 3 + 2] = color.b;
    this.eSize[idx] = size;
    this.eLife[idx] = life;
    this.eMaxLife[idx] = life;
    this.eAlpha[idx] = 1.0;
  }

  _emitStreak(x, y, z, vx, vy, vz, color, life) {
    const idx = this.streakCursor;
    this.streakCursor = (this.streakCursor + 1) % this.maxStreak;
    this.sHead[idx * 3] = x;
    this.sHead[idx * 3 + 1] = y;
    this.sHead[idx * 3 + 2] = z;
    this.sVel[idx * 3] = vx;
    this.sVel[idx * 3 + 1] = vy;
    this.sVel[idx * 3 + 2] = vz;
    this.sBaseCol[idx * 3] = color.r;
    this.sBaseCol[idx * 3 + 1] = color.g;
    this.sBaseCol[idx * 3 + 2] = color.b;
    this.sLife[idx] = life;
    this.sMaxLife[idx] = life;
  }

  spawnShockwave(x, y, z, hexColor, maxScale = 6.5, duration = 0.50, shape = 'ring', delay = 0) {
    let mesh, mat;
    if (shape === 'cross') {
      mat = new THREE.LineBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh = new THREE.LineSegments(this.crossFlareGeo, mat);
    } else if (shape !== 'ring' && this.shockLoopGeos[shape]) {
      mat = new THREE.LineBasicMaterial({
        color: hexColor,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh = new THREE.LineLoop(this.shockLoopGeos[shape], mat);
      mesh.rotation.z = Math.random() * Math.PI;
    } else {
      mat = new THREE.MeshBasicMaterial({
        color: hexColor,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      mesh = new THREE.Mesh(this.thinRingGeo, mat);
    }
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.2);
    mesh.visible = delay <= 0;
    this.scene.add(mesh);
    this.shockwaves.push({
      mesh,
      mat,
      age: -delay,
      duration,
      maxScale,
      spin: (shape !== 'ring' && shape !== 'cross') ? (Math.random() < 0.5 ? 1.8 : -1.8) : 0,
    });
  }

  _spawnCoreFlash(x, y, z, hexColor) {
    const mat = new THREE.MeshBasicMaterial({
      color: hexColor,
      map: this.glowTex,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.flashGeo, mat);
    mesh.position.set(x, y, z + 0.05);
    mesh.scale.setScalar(2.8);
    this.scene.add(mesh);
    this.flashes.push({ mesh, mat, age: 0, duration: 0.18 });
  }

  spawnCrushExplosion(x, y, z, theme = this.theme) {
    const cLeft = new THREE.Color(theme.left);
    const cRight = new THREE.Color(theme.right);
    const cSpark = new THREE.Color(theme.spark || 0xffffff);
    const cWhite = new THREE.Color(0xffffff);

    if (this.reducedMotion) {
      this.spawnShockwave(x, y, z, theme.right, 4.6, 0.42, 'ring', 0);
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const spd = 2.0 + Math.random() * 2.8;
        this._emitEmber(x, y, z, Math.cos(a) * spd, Math.sin(a) * spd, 0, i % 2 === 0 ? cRight : cLeft, 0.65, 0.35);
      }
      return;
    }

    this.tunnelWaveAge = 0;
    this.tunnelWaveColor.setHex(theme.right);
    this._spawnCoreFlash(x, y, z, theme.right);

    // 4 distinct shockwave signatures based on active visual combo
    if (this.shockwaveStyle === 'polygon_lock') {
      const poly = this.ringShape === 'circle' ? 'octagon' : this.ringShape;
      this.spawnShockwave(x, y, z, 0xffffff, 5.5, 0.36, poly, 0);
      this.spawnShockwave(x, y, z - 0.1, theme.right, 8.2, 0.56, poly, 0.05);
      this.spawnShockwave(x, y, z - 0.2, theme.left, 6.6, 0.58, 'ring', 0.08);
    } else if (this.shockwaveStyle === 'cross_flare') {
      this.spawnShockwave(x, y, z, 0xffffff, 6.0, 0.28, 'cross', 0);
      this.spawnShockwave(x, y, z - 0.1, theme.right, 8.0, 0.52, 'ring', 0.03);
      this.spawnShockwave(x, y, z - 0.2, theme.left, 6.2, 0.54, 'octagon', 0.06);
    } else if (this.shockwaveStyle === 'double_pulse') {
      this.spawnShockwave(x, y, z, theme.right, 6.0, 0.38, 'ring', 0);
      this.spawnShockwave(x, y, z - 0.15, theme.left, 9.0, 0.62, 'ring', 0.11);
    } else {
      // triple_ring
      this.spawnShockwave(x, y, z, 0xffffff, 5.2, 0.34, 'ring', 0);
      this.spawnShockwave(x, y, z - 0.1, theme.right, 8.2, 0.54, 'ring', 0.04);
      this.spawnShockwave(x, y, z - 0.2, theme.left, 6.4, 0.58, 'octagon', 0.07);
    }

    // 44 tumbling 3D shatter shards matching active core geometry
    const shardGeo = this.shardGeos[this.coreShape] || this.shardGeos.crystal;
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const elev = (Math.random() - 0.5) * 0.9;
      const spd = 4.8 + Math.random() * 7.5;
      const mat = new THREE.MeshBasicMaterial({
        color: i % 4 === 0 ? 0xffffff : i % 2 === 0 ? theme.right : theme.left,
        wireframe: i % 3 === 0,
        transparent: true,
        opacity: 0.95,
      });
      const mesh = new THREE.Mesh(shardGeo, mat);
      mesh.position.set(x, y, z);
      const s = 0.75 + Math.random() * 1.15;
      mesh.scale.set(s, s * (0.65 + Math.random() * 1.2), s);
      this.scene.add(mesh);
      this.shards.push({
        mesh,
        mat,
        vx: Math.cos(a) * Math.cos(elev) * spd,
        vy: Math.sin(a) * Math.cos(elev) * spd,
        vz: Math.sin(elev) * spd * 0.6 - 1.5,
        rx: (Math.random() - 0.5) * 16,
        ry: (Math.random() - 0.5) * 16,
        age: 0,
        duration: 0.54 + Math.random() * 0.32,
      });
    }

    for (let i = 0; i < 130; i++) {
      const a = (i / 130) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
      const spd = 7.0 + Math.random() * 11.0;
      const col = i % 3 === 0 ? cWhite : i % 2 === 0 ? cRight : cSpark;
      this._emitStreak(
        x, y, z,
        Math.cos(a) * spd, Math.sin(a) * spd, (Math.random() - 0.5) * 3.8,
        col, 0.38 + Math.random() * 0.28
      );
    }

    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 7.8;
      const col = i % 3 === 0 ? cWhite : i % 2 === 0 ? cLeft : cRight;
      this._emitEmber(
        x, y, z,
        Math.cos(a) * spd, Math.sin(a) * spd, (Math.random() - 0.5) * 3.4,
        col, 0.85 + Math.random() * 1.0, 0.50 + Math.random() * 0.38
      );
    }
  }

  spawnBurst(x, y, z, hexColor, vx = 0, vy = 0, count = 48) {
    const c = new THREE.Color(hexColor);
    if (this.reducedMotion) {
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 1.2 + Math.random() * 2.2;
        this._emitEmber(x, y, z, Math.cos(a) * spd, Math.sin(a) * spd, 0, c, 0.55, 0.28);
      }
      return;
    }
    const white = new THREE.Color(0xffffff);
    const vMag = Math.hypot(vx, vy);
    const dirX = vMag > 0.2 ? vx / vMag : 0;
    const dirY = vMag > 0.2 ? vy / vMag : 0;
    const boost = Math.min(13, Math.max(5.0, vMag * 0.9));

    const streakCount = Math.max(16, Math.floor(count * 0.65));
    for (let i = 0; i < streakCount; i++) {
      const spread = (Math.random() - 0.5) * 4.8;
      const spd = boost * (0.7 + Math.random() * 0.95);
      const sx = dirX * spd - dirY * spread + (Math.random() - 0.5) * 2.8;
      const sy = dirY * spd + dirX * spread + (Math.random() - 0.5) * 2.8;
      const sz = (Math.random() - 0.5) * 2.8 - 1.0;
      const col = i % 3 === 0 ? c.clone().lerp(white, 0.6) : c;
      this._emitStreak(
        x + (Math.random() - 0.5) * 0.12, y + (Math.random() - 0.5) * 0.12, z,
        sx, sy, sz, col, 0.28 + Math.random() * 0.24
      );
    }

    const emberCount = Math.max(20, Math.floor(count * 0.8));
    for (let i = 0; i < emberCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 1.8 + Math.random() * 5.4;
      this._emitEmber(
        x + (Math.random() - 0.5) * 0.14, y + (Math.random() - 0.5) * 0.14, z,
        Math.cos(a) * spd + dirX * boost * 0.25,
        Math.sin(a) * spd + dirY * boost * 0.25,
        (Math.random() - 0.5) * 2.4,
        c, 0.75 + Math.random() * 0.85, 0.42 + Math.random() * 0.34
      );
    }
  }

  update(dt, bassEnergy, combo = 0, perfectStreak = 0) {
    this.elapsed += dt;
    const streakBoost = Math.min(1, combo / 22);
    const perfBoost = Math.min(1, perfectStreak / 14);
    const speed = this.gameplayMode ? (this.reducedMotion ? (9 + bassEnergy * 12) : (11 + bassEnergy * 26 + streakBoost * 7)) : 2.2;

    if (this.tunnelWaveAge < 1.2) this.tunnelWaveAge += dt;

    // Lively tunnel dust
    const dPos = this.dust.geometry.attributes.position.array;
    for (let i = 0; i < dPos.length; i += 3) {
      dPos[i + 2] += speed * dt;
      if (dPos[i + 2] > 6) dPos[i + 2] = -60;
    }
    this.dust.geometry.attributes.position.needsUpdate = true;
    this.dustMat.size = this.gameplayMode ? (0.15 + bassEnergy * 0.09 + perfBoost * 0.04) : 0.11;
    this.dustMat.opacity = this.gameplayMode ? (this.reducedMotion ? 0.38 : (0.80 + streakBoost * 0.18)) : 0.35;

    // Active warp environment animation
    if (this.gameplayMode) {
      if (this.warpStyle === 'starfield' || this.warpStyle === 'hyper_needles') {
        const isHyper = this.warpStyle === 'hyper_needles';
        const wSpeed = speed * (isHyper ? 2.15 : 1.45);
        const lenMult = isHyper ? 2.4 : 1.0;
        for (let i = 0; i < this.warpCount; i++) {
          const m = this.warpMeta[i];
          m.z += wSpeed * dt;
          if (m.z > 6) m.z = -60;
          const i6 = i * 6;
          this.warpPos[i6] = m.x;
          this.warpPos[i6 + 1] = m.y;
          this.warpPos[i6 + 2] = m.z;
          this.warpPos[i6 + 3] = m.x;
          this.warpPos[i6 + 4] = m.y;
          this.warpPos[i6 + 5] = m.z - m.len * lenMult * (1 + bassEnergy * 0.85);
        }
        this.warpLines.geometry.attributes.position.needsUpdate = true;
      } else if (this.warpStyle === 'grid_rails') {
        this.gridRails.rotation.z += (0.14 + bassEnergy * 0.18) * dt;
        this.gridRailsMat.opacity = 0.22 + bassEnergy * 0.25 + streakBoost * 0.15;
      } else if (this.warpStyle === 'dual_helix') {
        this.helixGroup.rotation.z += (0.85 + bassEnergy * 0.9) * dt;
        this.helixMatA.opacity = 0.32 + bassEnergy * 0.35;
        this.helixMatB.opacity = 0.32 + bassEnergy * 0.35;
      }
    }

    // Tunnel rings with motion style + Crush domino wave
    if (this.gameplayMode) {
      const baseRingCol = this.ringBaseCol.clone()
        .lerp(this.ringHotCol, 0.18 + streakBoost * 0.45)
        .lerp(this.ringPeakCol, perfBoost * 0.32);

      const waveZ = -(this.tunnelWaveAge * 78);

      for (const r of this.rings) {
        r.position.z += speed * 0.65 * dt;
        if (r.position.z > 2) r.position.z -= 9 * 6.5;

        let waveGlow = 0;
        if (this.tunnelWaveAge < 0.85) {
          const dist = Math.abs(r.position.z - waveZ);
          waveGlow = Math.max(0, 1 - dist / 9.5) * (1 - this.tunnelWaveAge / 0.85);
        }

        // Motion mode (completely steady when reducedMotion is enabled)
        if (!this.reducedMotion) {
          if (this.tunnelMotion === 'slow_roll') {
            r.rotation.z += 0.22 * dt;
          } else if (this.tunnelMotion === 'helix_twist') {
            r.rotation.z += 0.32 * dt;
          } else if (this.tunnelMotion === 'counter_spin') {
            r.rotation.z += (r.userData.idx % 2 === 0 ? 0.35 : -0.35) * dt;
          }
        }

        const breath = (!this.reducedMotion && this.tunnelMotion === 'breathing')
          ? Math.sin(this.elapsed * 3.2 + r.userData.idx * 0.65) * 0.08
          : 0;
        const bassScale = this.reducedMotion ? 0.015 : (0.06 + streakBoost * 0.04);
        const s = 1 + breath + bassEnergy * bassScale + waveGlow * 0.14;
        r.scale.set(s, s, 1);
        r.material.color.copy(baseRingCol).lerp(this.tunnelWaveColor, waveGlow * 0.85);
        r.material.opacity = this.reducedMotion ? 0.22 : Math.min(0.95, 0.32 + bassEnergy * 0.38 + streakBoost * 0.18 + waveGlow * 0.55);
      }
    }

    // Core flashes
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const fl = this.flashes[i];
      fl.age += dt;
      const t = Math.min(1, fl.age / fl.duration);
      fl.mesh.scale.setScalar(2.8 * (1 + t * 0.7));
      fl.mat.opacity = (1 - t) * (1 - t) * 0.9;
      if (t >= 1) {
        this.scene.remove(fl.mesh);
        fl.mat.dispose();
        this.flashes.splice(i, 1);
      }
    }

    // Hollow Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += dt;
      if (sw.age < 0) continue;
      sw.mesh.visible = true;
      const t = Math.min(1, sw.age / sw.duration);
      const easeOut = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(0.2 + easeOut * sw.maxScale);
      if (sw.spin) sw.mesh.rotation.z += sw.spin * dt;
      sw.mat.opacity = (1 - t) * (1 - t) * 0.95;
      if (t >= 1) {
        this.scene.remove(sw.mesh);
        sw.mat.dispose();
        this.shockwaves.splice(i, 1);
      }
    }

    // 3D Shatter Shards
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const sh = this.shards[i];
      sh.age += dt;
      const t = Math.min(1, sh.age / sh.duration);
      sh.mesh.position.x += sh.vx * dt;
      sh.mesh.position.y += sh.vy * dt;
      sh.mesh.position.z += sh.vz * dt;
      sh.vx *= 0.95;
      sh.vy *= 0.95;
      sh.mesh.rotation.x += sh.rx * dt;
      sh.mesh.rotation.y += sh.ry * dt;
      sh.mesh.scale.multiplyScalar(0.965);
      sh.mat.opacity = 1 - t;
      if (t >= 1) {
        this.scene.remove(sh.mesh);
        sh.mat.dispose();
        this.shards.splice(i, 1);
      }
    }

    // HD Micro-Embers
    for (let i = 0; i < this.maxEmber; i++) {
      if (this.eLife[i] > 0) {
        this.eLife[i] -= dt;
        const i3 = i * 3;
        this.ePos[i3] += this.eVel[i3] * dt;
        this.ePos[i3 + 1] += this.eVel[i3 + 1] * dt;
        this.ePos[i3 + 2] += this.eVel[i3 + 2] * dt;
        this.eVel[i3] *= 0.935;
        this.eVel[i3 + 1] *= 0.935;
        this.eVel[i3 + 2] *= 0.935;
        const frac = Math.max(0, this.eLife[i] / this.eMaxLife[i]);
        this.eAlpha[i] = frac * frac;
        if (this.eLife[i] <= 0) {
          this.ePos[i3 + 2] = 999;
          this.eAlpha[i] = 0;
        }
      }
    }
    this.emberPoints.geometry.attributes.position.needsUpdate = true;
    this.emberPoints.geometry.attributes.aColor.needsUpdate = true;
    this.emberPoints.geometry.attributes.aSize.needsUpdate = true;
    this.emberPoints.geometry.attributes.aAlpha.needsUpdate = true;

    // Velocity-Stretched Spark Streaks
    const tailFactor = 0.068;
    for (let i = 0; i < this.maxStreak; i++) {
      if (this.sLife[i] > 0) {
        this.sLife[i] -= dt;
        const i3 = i * 3;
        const i6 = i * 6;
        this.sHead[i3] += this.sVel[i3] * dt;
        this.sHead[i3 + 1] += this.sVel[i3 + 1] * dt;
        this.sHead[i3 + 2] += this.sVel[i3 + 2] * dt;
        this.sVel[i3] *= 0.925;
        this.sVel[i3 + 1] *= 0.925;
        this.sVel[i3 + 2] *= 0.925;

        const frac = Math.max(0, this.sLife[i] / this.sMaxLife[i]);
        const fade = frac * frac;

        this.sPos[i6] = this.sHead[i3];
        this.sPos[i6 + 1] = this.sHead[i3 + 1];
        this.sPos[i6 + 2] = this.sHead[i3 + 2];
        this.sPos[i6 + 3] = this.sHead[i3] - this.sVel[i3] * tailFactor;
        this.sPos[i6 + 4] = this.sHead[i3 + 1] - this.sVel[i3 + 1] * tailFactor;
        this.sPos[i6 + 5] = this.sHead[i3 + 2] - this.sVel[i3 + 2] * tailFactor;

        this.sCol[i6] = this.sBaseCol[i3] * fade;
        this.sCol[i6 + 1] = this.sBaseCol[i3 + 1] * fade;
        this.sCol[i6 + 2] = this.sBaseCol[i3 + 2] * fade;
        this.sCol[i6 + 3] = this.sBaseCol[i3] * fade * 0.12;
        this.sCol[i6 + 4] = this.sBaseCol[i3 + 1] * fade * 0.12;
        this.sCol[i6 + 5] = this.sBaseCol[i3 + 2] * fade * 0.12;

        if (this.sLife[i] <= 0) {
          this.sPos[i6 + 2] = 999;
          this.sPos[i6 + 5] = 999;
        }
      }
    }
    this.streakLines.geometry.attributes.position.needsUpdate = true;
    this.streakLines.geometry.attributes.color.needsUpdate = true;
  }
}
