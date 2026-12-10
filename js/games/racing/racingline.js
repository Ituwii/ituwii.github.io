// İdeal rota ve hedef hız profili (Forza tarzı renkli çizgi ve CPU sürücüler bunu kullanır).
// 1) Merkez çizgiden başla, komşu ortalamasıyla yumuşat (en az eğrilik), yol sınırına kırp.
// 2) Rota eğriliğinden v = sqrt(μ g / |κ|), sonra fren (geri) ve hızlanma (ileri) geçişleri.
import { angDiff } from './track.js';

export const LINE = {
  MARGIN: 2.0,      // yol kenarına en fazla bu kadar yaklaşır (m)
  ITER: 260,        // yumuşatma turu
  SPAN: 7,          // komşu aralığı (örnek)
  MU_G: 9.81 * 0.98, // hedef hız için tutunma (gerçek tutunmanın biraz altında: güvenli)
  BRAKE: 7.5,       // m/s² — profilde fren yavaşlaması
  VMAX: 64,         // m/s (≈ 230 km/s)
};

/** Hızlanma sınırı (m/s²), hıza bağlı — arabanın motor eğrisine yakın */
export const accelAt = (v) => Math.min(5.2, 130000 / 1300 / Math.max(v, 1)) - 0.00032 * v * v;

export function buildRacingLine(track, opts = {}) {
  const o = { ...LINE, ...opts };
  const N = track.n;
  const lim = track.half - o.MARGIN;
  const lat = new Float64Array(N);
  const px = new Float64Array(N), pz = new Float64Array(N);
  const place = () => {
    for (let i = 0; i < N; i++) { px[i] = track.x[i] - track.tz[i] * lat[i]; pz[i] = track.z[i] + track.tx[i] * lat[i]; }
  };
  place();
  for (let it = 0; it < o.ITER; it++) {
    for (let i = 0; i < N; i++) {
      const a = track.wrap(i - o.SPAN), b = track.wrap(i + o.SPAN);
      const mx = (px[a] + px[b]) / 2, mz = (pz[a] + pz[b]) / 2;
      const dx = mx - track.x[i], dz = mz - track.z[i];
      const l = -dx * track.tz[i] + dz * track.tx[i];
      lat[i] = Math.max(-lim, Math.min(lim, lat[i] + (l - lat[i]) * 0.5));
    }
    place();
  }
  // rota eğriliği
  const k = new Float64Array(N);
  const head = (i) => Math.atan2(pz[track.wrap(i + 1)] - pz[track.wrap(i - 1)], px[track.wrap(i + 1)] - px[track.wrap(i - 1)]);
  for (let i = 0; i < N; i++) {
    const a = track.wrap(i - 3), b = track.wrap(i + 3);
    let seg = 0;
    for (let d = -3; d < 3; d++) seg += Math.hypot(px[track.wrap(i + d + 1)] - px[track.wrap(i + d)], pz[track.wrap(i + d + 1)] - pz[track.wrap(i + d)]);
    k[i] = angDiff(head(a), head(b)) / Math.max(seg, 1e-3);
  }
  // hız profili
  const v = new Float64Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.min(o.VMAX, Math.sqrt(o.MU_G / Math.max(Math.abs(k[i]), 1e-5)));
  const ds = track.ds;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = N - 1; i >= 0; i--) { const nx = v[(i + 1) % N]; v[i] = Math.min(v[i], Math.sqrt(nx * nx + 2 * o.BRAKE * ds)); }
    for (let i = 0; i < N; i++) { const pv = v[(i - 1 + N) % N]; v[i] = Math.min(v[i], Math.sqrt(pv * pv + 2 * Math.max(0.3, accelAt(pv)) * ds)); }
  }
  return { lat, x: px, z: pz, k, v };
}

/**
 * Renkli çizgi için oran → renk sınıfı. ratio = hız / hedef hız.
 * ≤ 1.0 yeşil (gaz), 1.0–1.15 sarı (gazı bırak), > 1.15 kırmızı (fren!).
 */
export function lineColorClass(ratio) {
  if (ratio <= 1.0) return 'green';
  if (ratio <= 1.15) return 'yellow';
  return 'red';
}
