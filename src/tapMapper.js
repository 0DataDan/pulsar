import { CONFIG } from './config.js';

const KEY_LANES = {
  KeyA: { hand: 'left',  x: -0.68, y:  0.28 },
  KeyS: { hand: 'left',  x: -0.46, y: -0.22 },
  KeyD: { hand: 'left',  x: -0.35, y:  0.30 },
  KeyF: { hand: 'left',  x: -0.22, y: -0.15 },
  KeyJ: { hand: 'right', x:  0.22, y: -0.15 },
  KeyK: { hand: 'right', x:  0.35, y:  0.30 },
  KeyL: { hand: 'right', x:  0.46, y: -0.22 },
  Semicolon: { hand: 'right', x: 0.68, y: 0.28 },
};

export class TapMapper {
  constructor(particles, audio, ui) {
    this.particles = particles;
    this.audio = audio;
    this.ui = ui;
    this.enabled = new URLSearchParams(window.location.search).get('map') === '1';
    this.recorded = [];
    this.chartMeta = null;

    if (this.enabled) {
      this.ui.panel.classList.remove('hidden');
    }

    window.addEventListener('keydown', (e) => {
      if (!this.enabled || !this.audio.isPlaying || !this.chartMeta) return;
      const lane = KEY_LANES[e.code];
      if (!lane || e.repeat) return;

      const secPerBeat = 60 / this.chartMeta.bpm;
      const offsetSec = (this.chartMeta.offsetMs || 0) / 1000;
      const rawBeat = (this.audio.getSongTime() - offsetSec) / secPerBeat;
      const quantBeat = Math.round(rawBeat * 2) / 2; // snap to 1/8 beat
      if (quantBeat < 0) return;

      const note = { beat: quantBeat, hand: lane.hand, x: lane.x, y: lane.y, type: 'orb' };
      this.recorded.push(note);
      this.ui.count.textContent = String(this.recorded.length);

      const hex = lane.hand === 'left' ? CONFIG.colors.left : CONFIG.colors.right;
      this.particles.spawnBurst(
        lane.x * CONFIG.planeHalfW,
        lane.y * CONFIG.planeHalfH,
        CONFIG.hitPlaneZ,
        hex, 0, 0, 50
      );
      this.audio.playHitSfx('PERFECT', lane.hand);
    });

    this.ui.copyBtn.addEventListener('click', async () => {
      if (!this.chartMeta) return;
      const sorted = [...this.recorded].sort((a, b) => a.beat - b.beat);
      const out = { ...this.chartMeta, notes: sorted };
      await navigator.clipboard.writeText(JSON.stringify(out, null, 2));
      this.ui.status.textContent = `COPIED ${sorted.length} NOTES TO CLIPBOARD`;
    });

    this.ui.clearBtn.addEventListener('click', () => {
      this.recorded = [];
      this.ui.count.textContent = '0';
      this.ui.status.textContent = 'CLEARED RECORDING';
    });
  }

  setTrack(chart) {
    this.chartMeta = {
      id: chart.id,
      title: chart.title,
      artist: chart.artist,
      bpm: chart.bpm,
      offsetMs: chart.offsetMs,
      approachBeats: chart.approachBeats || 4,
      audioUrl: chart.audioUrl,
    };
    this.recorded = [];
    this.ui.count.textContent = '0';
  }

  updateBeatDisplay() {
    if (!this.enabled || !this.chartMeta || !this.audio.isPlaying) return;
    const secPerBeat = 60 / this.chartMeta.bpm;
    const offsetSec = (this.chartMeta.offsetMs || 0) / 1000;
    const beat = Math.max(0, (this.audio.getSongTime() - offsetSec) / secPerBeat);
    this.ui.beat.textContent = beat.toFixed(2);
  }
}
