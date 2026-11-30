# PULSAR

A browser-native, hand-tracked 3D rhythm game built with Three.js, MediaPipe, and the Web Audio API.

Instead of treating webcam tracking like a laggy mouse cursor, PULSAR turns your two hands into a live **Bimanual Plasma Tether**—tilt your hands to slice incoming Pulse Gates, spread or pull them together for Span Gates in Overclock mode, and clap on beat drops to crush Gravity Cores.

---

## Core Mechanics & Features

* **Bimanual Plasma Tether (Webcam + Mouse Fallback):** Tracks both palm centers via MediaPipe HandLandmarker with a One-Euro adaptive filter, 450ms dropout grace, and proximity matching so the tether stays stable through fast motion. Visitors without a webcam play using Compass Pivot mouse/trackpad steering (`A`/`D` + `W`/`S` keyboard tilt/span also supported).
* **Clap-to-Crush Drops:** Detects rapid inward closing velocity and 2-to-1 hand merges on beat drops (with fist-clench as a silent backup) to trigger 3D crystalline shatter bursts, hollow geometric shockwaves, and a sub-bass implosion.
* **Dual-Difficulty Charts (`STANDARD` / `OVERCLOCK`):** 9 tracks analyzed with phase-locked fractional BPM detection and dual-band audio onset extraction (`<150 Hz` kick energy + `1–4.5 kHz` snare/clap/lead transients). Quiet breakdowns switch automatically to soft 1-per-bar Drift Gates.
* **Procedural 3D Visual Engine:** 16 high-contrast palettes, 6 tunnel geometries, 5 motion modes, 4 warp environments, 4 core shapes, and 4 shockwave signatures. Play with each track's curated signature (`MATCH`) or roll random combinations (`SHUFFLE`), plus a `REDUCED` effects toggle for motion sensitivity.
* **Arcade Flow:** Live looping track previews with a 5-bar frequency visualizer, zero-drift `P` pause (`AudioContext.suspend`), instant `R` restart, smooth 3-second Web Audio outro fades, miss-based accuracy scoring, and persistent local Top-3 high scores per track and difficulty.

---

## Privacy

All webcam processing runs **100% on-device** in the browser via MediaPipe WebAssembly/GPU. No video frames are recorded, stored, or transmitted.

---

## Tech Stack

* **3D & Shaders:** Three.js (`UnrealBloomPass`, custom Retina-aware GLSL micro-ember shaders, velocity-stretched `LineSegments` spark streaks)
* **Computer Vision:** MediaPipe Tasks Vision (`HandLandmarker`)
* **Audio:** Web Audio API (scheduled gain fades, real-time `AnalyserNode` bass/band telemetry, synthesized hit/crush/drift SFX)
* **Storage:** `localStorage` Top-3 leaderboard per track and difficulty

---

## Running Locally

Because ES modules and `getUserMedia` require an HTTP/HTTPS origin, serve the project with any static server:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

---

## Audio Assets & Licensing

All 9 music tracks in `assets/audio/` are sourced from **Pixabay** under the Pixabay Content License and are **excluded from this repository's source code license**.

* **01 NIGHTLINE** — Leberch
* **02 OVERDRIVE** — Poradovskyi
* **03 VOLTAGE** — Prettyjohn1
* **04 KINETIC** — Monume
* **05 FIRE & WATER** — BerryDeep
* **06 NO REMORSE** — BrightestAvenue
* **07 DARK SYNTHWAVE** — Kulakovka
* **08 HYPER GARDEN** — Musinova
* **09 SYNTHWAVE** — Prettyjohn1
