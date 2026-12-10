// Yarış haritaları. Yeni harita = bu listeye yeni bir girdi + render tarafında tema (js/games/racing/render.js THEMES).
// points: kapalı merkez çizgisi [x, z] (m). Başlangıç çizgisi ilk noktadadır, yarış ilk noktadan ikinciye doğru akar.
// pickups / pads: s = tur kesri (0..1), lat = merkezden sağa sapma (m).

export const MAPS = [
  {
    id: 'night',
    name: 'Gece Şehir',
    emoji: '🌃',
    desc: 'Neon ışıklı caddeler, sahil yolu ve köprü',
    width: 16,
    points: [
      [-160, 0], [0, 0], [160, 0], [260, 8], [320, 50], [340, 130], [310, 200],
      [240, 230], [180, 215], [130, 240], [90, 300], [30, 330], [-40, 330],
      [-90, 300], [-110, 250], [-160, 225], [-230, 250], [-290, 260], [-345, 220],
      [-355, 140], [-320, 70], [-260, 25],
    ],
    pickups: [
      { s: 0.10, lat: -4 }, { s: 0.10, lat: 0 }, { s: 0.10, lat: 4 },
      { s: 0.36, lat: -3 }, { s: 0.36, lat: 3 },
      { s: 0.56, lat: 0 },
      { s: 0.78, lat: -4 }, { s: 0.78, lat: 4 },
    ],
    pads: [
      { s: 0.045, lat: 4 }, { s: 0.24, lat: -3 }, { s: 0.48, lat: 0 }, { s: 0.70, lat: 3 }, { s: 0.92, lat: -4 },
    ],
    theme: 'night',
  },
];

export const mapById = (id) => MAPS.find((m) => m.id === id) || MAPS[0];
