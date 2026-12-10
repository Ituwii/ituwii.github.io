// Yarış pisti: kapalı merkez çizgisi (centripetal Catmull-Rom), 1 m aralıklı örnekler,
// tanjant / sağ normal / eğrilik ve hızlı izdüşüm. Saf mantık, node'da test edilir.
// Koordinatlar: x ve z yatay düzlem (metre). İleri = tanjant t, sağ = n = (-tz, tx).
// (three.js'te arkadan bakan kamera için +x ileri, +z sağdır; renderer aynı kuralı kullanır.)

export const DS = 1; // örnek aralığı (m)

function catmull(p0, p1, p2, p3, t) {
  // centripetal (alpha = 0.5) — keskin noktalarda ilmek yapmaz
  const d = (a, b) => Math.max(1e-4, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5));
  const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
  const u = t1 + (t2 - t1) * t;
  const L = (a, b, ta, tb) => [
    ((tb - u) * a[0] + (u - ta) * b[0]) / (tb - ta),
    ((tb - u) * a[1] + (u - ta) * b[1]) / (tb - ta),
  ];
  const a1 = L(p0, p1, t0, t1), a2 = L(p1, p2, t1, t2), a3 = L(p2, p3, t2, t3);
  const b1 = L(a1, a2, t0, t2), b2 = L(a2, a3, t1, t3);
  return L(b1, b2, t1, t2);
}

export class Track {
  /** points: [[x,z],...] kapalı döngü (son nokta ilkine bağlanır), width: yol genişliği (m) */
  constructor(points, width = 16) {
    this.width = width;
    this.half = width / 2;
    // yoğun çizgi
    const dense = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
      const steps = Math.max(8, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.5));
      for (let k = 0; k < steps; k++) dense.push(catmull(p0, p1, p2, p3, k / steps));
    }
    // yay uzunluğu
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1], b = dense[i % dense.length];
      cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const total = cum[dense.length];
    const N = Math.round(total / DS);
    this.n = N;
    this.length = total;
    this.ds = total / N;
    this.x = new Float64Array(N); this.z = new Float64Array(N);
    let j = 0;
    for (let i = 0; i < N; i++) {
      const s = i * this.ds;
      while (cum[j + 1] < s) j++;
      const f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      const a = dense[j], b = dense[(j + 1) % dense.length];
      this.x[i] = a[0] + (b[0] - a[0]) * f;
      this.z[i] = a[1] + (b[1] - a[1]) * f;
    }
    this.tx = new Float64Array(N); this.tz = new Float64Array(N);
    this.k = new Float64Array(N); // işaretli eğrilik (1/m); + = sağa dönüş
    for (let i = 0; i < N; i++) {
      const a = this.wrap(i - 1), b = this.wrap(i + 1);
      const dx = this.x[b] - this.x[a], dz = this.z[b] - this.z[a];
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l; this.tz[i] = dz / l;
    }
    const raw = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const a = this.wrap(i - 2), b = this.wrap(i + 2);
      raw[i] = angDiff(Math.atan2(this.tz[a], this.tx[a]), Math.atan2(this.tz[b], this.tx[b])) / (4 * this.ds);
    }
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (let d = -3; d <= 3; d++) s += raw[this.wrap(i + d)];
      this.k[i] = s / 7;
    }
  }

  wrap(i) { return ((i % this.n) + this.n) % this.n; }
  /** s (m) → örnek indeksi */
  idx(s) { return this.wrap(Math.round(s / this.ds)); }
  wrapS(s) { return ((s % this.length) + this.length) % this.length; }
  /** iki s arasındaki işaretli fark (b - a), [-L/2, L/2] */
  deltaS(a, b) { let d = b - a; const L = this.length; d -= Math.round(d / L) * L; return d; }

  /** s ve yanal sapma (sağ +) → dünya noktası */
  point(s, lat = 0) {
    const sw = this.wrapS(s);
    const i0 = Math.floor(sw / this.ds) % this.n, i1 = (i0 + 1) % this.n;
    const f = sw / this.ds - Math.floor(sw / this.ds);
    const x = this.x[i0] + (this.x[i1] - this.x[i0]) * f, z = this.z[i0] + (this.z[i1] - this.z[i0]) * f;
    const tx = this.tx[i0], tz = this.tz[i0];
    return { x: x - tz * lat, z: z + tx * lat, tx, tz, heading: Math.atan2(tz, tx) };
  }

  /**
   * Dünya noktası → {i, s, lat}. hint verilirse yakınında arar (hızlı), yoksa tüm pisti.
   */
  project(x, z, hint = -1) {
    let best = -1, bd = Infinity;
    if (hint >= 0) {
      for (let d = -60; d <= 60; d++) {
        const i = this.wrap(hint + d);
        const dd = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (dd < bd) { bd = dd; best = i; }
      }
      if (bd > (this.half + 25) ** 2) best = -1; // kaybettik: tam ara
    }
    if (best < 0) {
      bd = Infinity;
      for (let i = 0; i < this.n; i++) {
        const dd = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
        if (dd < bd) { bd = dd; best = i; }
      }
    }
    const i = best;
    const dx = x - this.x[i], dz = z - this.z[i];
    const along = dx * this.tx[i] + dz * this.tz[i];
    const lat = -dx * this.tz[i] + dz * this.tx[i];
    return { i, s: this.wrapS(i * this.ds + along), lat };
  }
}

export function angDiff(a, b) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}
