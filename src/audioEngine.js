export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.freqData = null;
    this.musicFilter = null;
    this.musicWarpDelay = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.noiseBuffer = null;

    this.buffer = null;
    this.source = null;
    this.startTime = 0;
    this.isPlaying = false;
    this.isPaused = false;
    this.isPreviewing = false;
    this.previewSource = null;
    this.duration = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();

      // Master compressor keeps loud synth tracks + punchy hit SFX clean without clipping
      const masterComp = this.ctx.createDynamicsCompressor();
      masterComp.threshold.value = -10;
      masterComp.knee.value = 12;
      masterComp.ratio.value = 4;
      masterComp.attack.value = 0.003;
      masterComp.release.value = 0.12;
      masterComp.connect(this.ctx.destination);

      // Music DSP chain: source -> lowpass filter -> warp delay -> music gain -> analyser -> master
      this.musicFilter = this.ctx.createBiquadFilter();
      this.musicFilter.type = 'lowpass';
      this.musicFilter.frequency.value = 20000;
      this.musicFilter.Q.value = 1.8;

      this.musicWarpDelay = this.ctx.createDelay(0.1);
      this.musicWarpDelay.delayTime.value = 0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.88;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.78;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      this.musicFilter.connect(this.musicWarpDelay);
      this.musicWarpDelay.connect(this.musicGain);
      this.musicGain.connect(this.analyser);
      this.analyser.connect(masterComp);

      // Dedicated SFX bus
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.95;
      this.sfxGain.connect(masterComp);

      // Reusable 40ms white noise buffer for crisp percussive hit transients
      const len = Math.floor(this.ctx.sampleRate * 0.04);
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35));
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  _resetMusicChain() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.musicFilter.frequency.cancelScheduledValues(now);
    this.musicFilter.frequency.setValueAtTime(20000, now);
    this.musicWarpDelay.delayTime.cancelScheduledValues(now);
    this.musicWarpDelay.delayTime.setValueAtTime(0, now);
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(0.88, now);
  }

  async loadTrack(url) {
    this.ensureContext();
    this.stop();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to load audio: ${url}`);
    const arr = await res.arrayBuffer();
    this.buffer = await this.ctx.decodeAudioData(arr);
    this.duration = this.buffer.duration;
  }

  fadeOutCurrent(durationSec = 3.2) {
    if (!this.ctx || !this.musicGain || !this.isPlaying) return;
    const now = this.ctx.currentTime;
    const cur = Math.max(0.001, this.musicGain.gain.value);
    this.musicGain.gain.cancelScheduledValues(now);
    this.musicGain.gain.setValueAtTime(cur, now);
    this.musicGain.gain.linearRampToValueAtTime(0.0001, now + durationSec);
  }

  playUiTick(accent = false) {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = accent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(accent ? 540 : 380, now);
    osc.frequency.exponentialRampToValueAtTime(accent ? 820 : 520, now + 0.045);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playPreview() {
    if (!this.buffer) return;
    this.ensureContext();
    this.stopPreview();
    if (this.isPlaying) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    src.loop = true;

    const startOffset = Math.min(Math.max(0, this.duration * 0.28), Math.max(0, this.duration - 14));
    const endOffset = Math.min(this.duration, startOffset + 12);
    src.loopStart = startOffset;
    src.loopEnd = endOffset;

    this._resetMusicChain();
    const now = this.ctx.currentTime;
    this.musicGain.gain.setValueAtTime(0.001, now);
    this.musicGain.gain.linearRampToValueAtTime(0.45, now + 0.35);

    src.connect(this.musicFilter);
    src.start(now, startOffset);
    this.previewSource = src;
    this.isPreviewing = true;
  }

  stopPreview() {
    if (this.previewSource) {
      try { this.previewSource.stop(); } catch {}
      try { this.previewSource.disconnect(); } catch {}
      this.previewSource = null;
    }
    this.isPreviewing = false;
  }

  getPreviewBands() {
    if (!this.analyser || !this.isPreviewing) return [0, 0, 0, 0, 0];
    this.analyser.getByteFrequencyData(this.freqData);
    const ranges = [[1, 3], [4, 7], [8, 14], [15, 24], [25, 40]];
    return ranges.map(([a, b]) => {
      let sum = 0;
      for (let i = a; i <= b; i++) sum += this.freqData[i];
      return sum / ((b - a + 1) * 255);
    });
  }

  play(onEnded) {
    if (!this.buffer) return;
    this.ensureContext();
    this.stop();
    this._resetMusicChain();

    const src = this.ctx.createBufferSource();
    src.buffer = this.buffer;
    // Smooth 3.0s fade-out before natural end so songs never cut off abruptly
    const remain = Math.max(0.5, this.duration - (this.pauseOffset || 0));
    const fadeLen = Math.min(3.0, remain * 0.25);
    const fadeNow = this.ctx.currentTime;
    this.musicGain.gain.cancelScheduledValues(fadeNow);
    this.musicGain.gain.setValueAtTime(1.0, fadeNow);
    if (remain > fadeLen + 0.5) {
      this.musicGain.gain.setValueAtTime(1.0, fadeNow + remain - fadeLen);
    }
    this.musicGain.gain.linearRampToValueAtTime(0.0001, fadeNow + remain);

    src.connect(this.musicFilter);
    this.startTime = this.ctx.currentTime + 0.08;
    src.start(this.startTime);
    this.source = src;
    this.isPlaying = true;
    this.isPaused = false;
    src.onended = () => {
      if (this.source === src) {
        this.isPlaying = false;
        if (onEnded) onEnded();
      }
    };
  }

  async pause() {
    if (!this.ctx || !this.isPlaying || this.isPaused) return;
    await this.ctx.suspend();
    this.isPaused = true;
  }

  async resume() {
    if (!this.ctx || !this.isPlaying || !this.isPaused) return;
    await this.ctx.resume();
    this.isPaused = false;
  }

  stop() {
    this.stopPreview();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (this.source) {
      try { this.source.stop(); } catch {}
      this.source.disconnect();
      this.source = null;
    }
    this._resetMusicChain();
    this.isPlaying = false;
    this.isPaused = false;
  }

  getSongTime() {
    if (!this.ctx || !this.isPlaying) return 0;
    return this.ctx.currentTime - this.startTime;
  }

  getBassEnergy() {
    if (!this.analyser || !this.isPlaying) return 0;
    this.analyser.getByteFrequencyData(this.freqData);
    let sum = 0;
    for (let i = 0; i < 8; i++) sum += this.freqData[i];
    return sum / (8 * 255);
  }

  playCaptureSfx(hand) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startFreq = hand === 'left' ? 140 : 175;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 1.65, now + 0.032);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  playCrushSfx(grade) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const isPerfect = grade === 'PERFECT';

    // Layer 1: Deep 808-style gravity sub-boom (distinct from dry gate click)
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isPerfect ? 165 : 130, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.28);
    subGain.gain.setValueAtTime(isPerfect ? 0.65 : 0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    sub.connect(subGain);
    subGain.connect(this.sfxGain);
    sub.start(now);
    sub.stop(now + 0.36);

    // Layer 2: Resonant low-pass synth power-drop (gives unmistakable "crush" signature)
    const synth = this.ctx.createOscillator();
    const synth2 = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const sGain = this.ctx.createGain();
    synth.type = 'sawtooth';
    synth2.type = 'triangle';
    synth.frequency.setValueAtTime(isPerfect ? 220 : 185, now);
    synth.frequency.exponentialRampToValueAtTime(55, now + 0.24);
    synth2.frequency.setValueAtTime(isPerfect ? 330 : 277, now);
    synth2.frequency.exponentialRampToValueAtTime(82.4, now + 0.24);

    filter.type = 'lowpass';
    filter.Q.value = 6.5;
    filter.frequency.setValueAtTime(isPerfect ? 2200 : 1400, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.26);

    sGain.gain.setValueAtTime(isPerfect ? 0.24 : 0.14, now);
    sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    synth.connect(filter);
    synth2.connect(filter);
    filter.connect(sGain);
    sGain.connect(this.sfxGain);
    synth.start(now);
    synth2.start(now);
    synth.stop(now + 0.3);
    synth2.stop(now + 0.3);

    // Layer 3: Crisp plasma shatter burst
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(3400, now);
      hp.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(isPerfect ? 0.36 : 0.20, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      noise.connect(hp);
      hp.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.06);
    }
  }

  playDriftSfx() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    // Soft, breathy low-pass air shimmer so breakdown hits never clash with vocals/synths
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(1600, now + 0.04);
      bp.Q.value = 1.6;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(this.sfxGain);
      noise.start(now);
      noise.stop(now + 0.05);
    }

    // Subtle soft low thump
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playHitSfx(grade, hand) {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const isPerfect = grade === 'PERFECT';

    let outNode = this.sfxGain;
    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(hand === 'left' ? -0.3 : 0.3, now);
      panner.connect(this.sfxGain);
      outNode = panner;
    }

    // Layer 1: Tight deep sub-thock (physical weight, no musical pitch tail)
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = 'sine';
    bodyOsc.frequency.setValueAtTime(isPerfect ? 210 : 165, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(48, now + 0.042);
    bodyGain.gain.setValueAtTime(isPerfect ? 0.42 : 0.25, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    bodyOsc.connect(bodyGain);
    bodyGain.connect(outNode);
    bodyOsc.start(now);
    bodyOsc.stop(now + 0.06);

    // Layer 2: Deep woody click transient (decays in 14ms so it never clashes with the track's key)
    const clickOsc = this.ctx.createOscillator();
    const clickGain = this.ctx.createGain();
    clickOsc.type = 'triangle';
    clickOsc.frequency.setValueAtTime(isPerfect ? 680 : 480, now);
    clickOsc.frequency.exponentialRampToValueAtTime(140, now + 0.014);
    clickGain.gain.setValueAtTime(isPerfect ? 0.30 : 0.18, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.018);
    clickOsc.connect(clickGain);
    clickGain.connect(outNode);
    clickOsc.start(now);
    clickOsc.stop(now + 0.022);

    // Layer 3: Subtle muted mechanical snap
    if (this.noiseBuffer) {
      const noise = this.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(isPerfect ? 1450 : 950, now);
      bp.Q.value = 2.0;
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(isPerfect ? 0.22 : 0.12, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.016);
      noise.connect(bp);
      bp.connect(nGain);
      nGain.connect(outNode);
      noise.start(now);
      noise.stop(now + 0.02);
    }
  }

  triggerMissWarp() {
    if (!this.ctx || !this.isPlaying) return;
    const now = this.ctx.currentTime;

    // 1. Muffle the track via low-pass filter sweep
    const f = this.musicFilter.frequency;
    f.cancelScheduledValues(now);
    f.setValueAtTime(Math.max(420, f.value), now);
    f.exponentialRampToValueAtTime(380, now + 0.035);
    f.exponentialRampToValueAtTime(20000, now + 0.36);

    // 2. Tape-dip pitch warp via DelayNode modulation (returns cleanly to 0ms -> zero beat drift)
    const d = this.musicWarpDelay.delayTime;
    d.cancelScheduledValues(now);
    d.setValueAtTime(d.value, now);
    d.linearRampToValueAtTime(0.015, now + 0.09);
    d.linearRampToValueAtTime(0.0, now + 0.34);

    // 3. Brief music volume duck
    const g = this.musicGain.gain;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(0.45, now + 0.03);
    g.linearRampToValueAtTime(0.88, now + 0.36);

    // 4. Subtle dull miss thud
    const osc = this.ctx.createOscillator();
    const mGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(105, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;

    mGain.gain.setValueAtTime(0.14, now);
    mGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(lp);
    lp.connect(mGain);
    mGain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }
}
