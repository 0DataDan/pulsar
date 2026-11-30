export const TRACKS = [
  {
    "id": "nightline",
    "num": "01",
    "title": "NIGHTLINE",
    "bpm": 100,
    "duration": "1:40",
    "tag": "FLOW",
    "chartUrl": "./charts/track-01.json",
    "overclockChartUrl": "./charts/track-01-overclock.json",
    "artist": "Leberch",
    "signature": {
      "paletteName": "VERMILION",
      "ringShape": "circle",
      "tunnelMotion": "slow_roll",
      "warpStyle": "starfield",
      "coreShape": "crystal",
      "shockwaveStyle": "triple_ring"
    }
  },
  {
    "id": "overdrive",
    "num": "02",
    "title": "OVERDRIVE",
    "bpm": 102,
    "duration": "1:06",
    "tag": "STANDARD",
    "chartUrl": "./charts/track-02.json",
    "overclockChartUrl": "./charts/track-02-overclock.json",
    "artist": "Poradovskyi",
    "signature": {
      "paletteName": "COBALT",
      "ringShape": "hexagon",
      "tunnelMotion": "breathing",
      "warpStyle": "grid_rails",
      "coreShape": "monolith",
      "shockwaveStyle": "polygon_lock"
    }
  },
  {
    "id": "voltage",
    "num": "03",
    "title": "VOLTAGE",
    "bpm": 110,
    "duration": "1:27",
    "tag": "DRIVE",
    "chartUrl": "./charts/track-03.json",
    "overclockChartUrl": "./charts/track-03-overclock.json",
    "artist": "Prettyjohn1",
    "signature": {
      "paletteName": "ACID",
      "ringShape": "octagon",
      "tunnelMotion": "counter_spin",
      "warpStyle": "hyper_needles",
      "coreShape": "prism",
      "shockwaveStyle": "cross_flare"
    }
  },
  {
    "id": "kinetic",
    "num": "04",
    "title": "KINETIC",
    "bpm": 115,
    "duration": "1:13",
    "tag": "OVERCLOCK",
    "chartUrl": "./charts/track-04.json",
    "overclockChartUrl": "./charts/track-04-overclock.json",
    "artist": "Monume",
    "signature": {
      "paletteName": "LASER",
      "ringShape": "diamond",
      "tunnelMotion": "helix_twist",
      "warpStyle": "dual_helix",
      "coreShape": "geodesic",
      "shockwaveStyle": "double_pulse"
    }
  },
  {
    "id": "fire-and",
    "num": "05",
    "title": "FIRE & WATER",
    "bpm": 87,
    "duration": "2:07",
    "tag": "PULSE",
    "chartUrl": "./charts/track-05.json",
    "overclockChartUrl": "./charts/track-05-overclock.json",
    "artist": "BerryDeep",
    "signature": {
      "paletteName": "PHOSPHOR",
      "ringShape": "circle",
      "tunnelMotion": "breathing",
      "warpStyle": "dual_helix",
      "coreShape": "crystal",
      "shockwaveStyle": "double_pulse"
    }
  },
  {
    "id": "no-remorse",
    "num": "06",
    "title": "NO REMORSE",
    "bpm": 113,
    "duration": "1:35",
    "tag": "SURGE",
    "chartUrl": "./charts/track-06.json",
    "overclockChartUrl": "./charts/track-06-overclock.json",
    "artist": "BrightestAvenue",
    "signature": {
      "paletteName": "INFRARED",
      "ringShape": "square",
      "tunnelMotion": "slow_roll",
      "warpStyle": "grid_rails",
      "coreShape": "monolith",
      "shockwaveStyle": "polygon_lock"
    }
  },
  {
    "id": "dark-synthwave",
    "num": "07",
    "title": "DARK SYNTHWAVE",
    "bpm": 80,
    "duration": "1:59",
    "tag": "PULSE",
    "chartUrl": "./charts/track-07.json",
    "overclockChartUrl": "./charts/track-07-overclock.json",
    "artist": "Kulakovka",
    "signature": {
      "paletteName": "CHAMPAGNE",
      "ringShape": "octagon",
      "tunnelMotion": "slow_roll",
      "warpStyle": "starfield",
      "coreShape": "geodesic",
      "shockwaveStyle": "triple_ring"
    }
  },
  {
    "id": "hyper-garden",
    "num": "08",
    "title": "HYPER GARDEN",
    "bpm": 116,
    "duration": "1:17",
    "tag": "SURGE",
    "chartUrl": "./charts/track-08.json",
    "overclockChartUrl": "./charts/track-08-overclock.json",
    "artist": "Musinova",
    "signature": {
      "paletteName": "EMERALD",
      "ringShape": "hexagon",
      "tunnelMotion": "helix_twist",
      "warpStyle": "hyper_needles",
      "coreShape": "prism",
      "shockwaveStyle": "cross_flare"
    }
  },
  {
    "id": "prettyjohn1-synt",
    "num": "09",
    "title": "SYNTHWAVE",
    "bpm": 97,
    "duration": "1:56",
    "tag": "GROOVE",
    "chartUrl": "./charts/track-09.json",
    "overclockChartUrl": "./charts/track-09-overclock.json",
    "artist": "Prettyjohn1",
    "signature": {
      "paletteName": "SOLARIS",
      "ringShape": "diamond",
      "tunnelMotion": "breathing",
      "warpStyle": "grid_rails",
      "coreShape": "crystal",
      "shockwaveStyle": "triple_ring"
    }
  }
];

export const CONFIG = {
  hitPlaneZ: 0,
  spawnZ: -46,
  despawnZ: 5.5,
  planeHalfW: 2.85,
  planeHalfH: 1.55,
  hitRadius: 0.72,
  perfectWindow: 0.085,
  goodWindow: 0.18,
  colors: {
    left: 0xf2f0ea,
    right: 0xff3b1f,
    perfect: 0xf2f0ea,
    good: 0x9ca3af,
    miss: 0xff3b1f,
    bg: 0x000000,
  },
};
