// Masa tenisi topu fiziği: hava direnci, Magnus (falso), masa / file / zemin.
// Saf mantık; node testlerinde çalışır. Ayrıntı docs/oyunlar/masatenisi.md → Fizik.
import { HALF_L, HALF_W, TABLE_H, NET_H, NET_OUT, BALL_R, G, STEP } from './constants.js';

export const KD = 0.12;    // hava direnci (1/m)
export const KM = 0.05;    // Magnus katsayısı (1/m)
const SPIN_AIR = 0.12;     // havada falso sönümü (1/sn)
const TABLE_E = 0.88;      // masada düşey sekme katsayısı
const CORD = 0.012;        // file üst bandı: bu kadar içinden geçen top sürtüp devam eder

export function makeBall() {
  return {
    x: 0, y: TABLE_H + 0.3, z: 0, vx: 0, vy: 0, vz: 0, s: 0,
    tableBounces: 0, lastSide: null, netHit: false, netTouch: false, floor: false, dead: false,
  };
}

export const cloneBall = (b) => ({ ...b });

/** Top masanın üstünde mi (x-z izdüşümü) */
export const overTable = (x, z) => Math.abs(x) <= HALF_W && Math.abs(z) <= HALF_L;

/** Bir fizik adımı. events dizisine {type:'table'|'net'|'floor', ...} ekler. */
export function stepBall(b, dt, events) {
  if (b.dead) return;
  const v = Math.hypot(b.vx, b.vy, b.vz);
  const vh = Math.hypot(b.vx, b.vz);
  // hava direnci
  let ax = -KD * v * b.vx, ay = -G - KD * v * b.vy, az = -KD * v * b.vz;
  // Magnus: topspin (s>0) hıza dik, aşağı-ileri; kesme (s<0) yukarı-geri
  if (b.s && vh > 1e-6) {
    const k = KM * b.s * v;
    const hx = b.vx / vh, hz = b.vz / vh;
    ax += k * b.vy * hx;
    az += k * b.vy * hz;
    ay += -k * vh;
  }
  b.s *= 1 - SPIN_AIR * dt;
  b.vx += ax * dt; b.vy += ay * dt; b.vz += az * dt;
  const px = b.x, py = b.y, pz = b.z;
  b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;

  // File (z = 0 düzlemini geçiş)
  if (!b.netHit && pz !== 0 && Math.sign(pz) !== Math.sign(b.z)) {
    const f = pz / (pz - b.z);
    const yx = py + (b.y - py) * f, xx = px + (b.x - px) * f;
    const top = TABLE_H + NET_H;
    if (Math.abs(xx) <= HALF_W + NET_OUT && yx - BALL_R < top && yx > TABLE_H - 0.03) {
      if (yx - BALL_R > top - CORD) {
        // üst banda sürtündü: yavaşlar ama geçer
        b.netTouch = true;
        b.vz *= 0.45; b.vx *= 0.7;
        b.vy = Math.abs(b.vy) * 0.25 + 0.35;
        b.s *= 0.4;
        events && events.push({ type: 'net', cord: true, x: xx, y: yx });
      } else {
        b.netHit = true;
        b.z = Math.sign(pz) * (BALL_R + 0.005);
        b.vz = -b.vz * 0.12; b.vx *= 0.3;
        b.vy = Math.min(b.vy, 0) * 0.3;
        b.s = 0;
        events && events.push({ type: 'net', cord: false, x: xx, y: yx });
      }
    }
  }

  // Masa
  if (b.vy < 0 && b.y - BALL_R <= TABLE_H && py - BALL_R >= TABLE_H - 0.015 && overTable(b.x, b.z)) {
    b.y = TABLE_H + BALL_R;
    const impact = -b.vy;
    b.vy = impact * (TABLE_E - 0.06 * Math.max(0, b.s));
    const kh = Math.max(0.6, Math.min(1.08, 0.9 + 0.12 * b.s));
    b.vx *= kh; b.vz *= kh;
    b.s *= 0.6;
    b.tableBounces++;
    b.lastSide = b.z >= 0 ? 0 : 1;
    events && events.push({ type: 'table', side: b.lastSide, x: b.x, z: b.z, impact, n: b.tableBounces });
  }

  // Zemin
  if (b.y <= BALL_R && b.vy < 0) {
    b.y = BALL_R;
    const impact = -b.vy;
    b.vy = impact * 0.6;
    b.vx *= 0.7; b.vz *= 0.7;
    b.s = 0;
    if (!b.floor) { b.floor = true; events && events.push({ type: 'floor', x: b.x, z: b.z, impact }); }
    if (b.vy < 0.4) { b.vy = 0; b.dead = true; }
  }
}

/** Topun gelecekteki yolu (aynı adımla => birebir aynı sonuç). */
export function predict(b, maxT = 2.5) {
  const c = cloneBall(b);
  const path = [];
  const events = [];
  const ev = [];
  for (let t = STEP; t <= maxT; t += STEP) {
    ev.length = 0;
    stepBall(c, STEP, ev);
    for (const e of ev) events.push({ ...e, t });
    path.push({ t, x: c.x, y: c.y, z: c.z, vy: c.vy, tb: c.tableBounces, side: c.lastSide, net: c.netHit, floor: c.floor });
    if (c.floor || c.netHit || c.dead) break;
  }
  return { path, events, first: events.find((e) => e.type === 'table') || null };
}

/**
 * Topun ilk kez masa düzlemine (y = TABLE_H + r) düştüğü nokta (masanın dışında da olabilir)
 * ve fileyi geçerken yüksekliği. Masa sınırı yok sayılır: atış çözümü için.
 */
function flyTo(b, maxT = 2) {
  const c = cloneBall(b);
  let netY = null;
  const plane = TABLE_H + BALL_R;
  for (let t = 0; t < maxT; t += STEP) {
    const pz = c.z, py = c.y;
    const v = Math.hypot(c.vx, c.vy, c.vz), vh = Math.hypot(c.vx, c.vz);
    let ax = -KD * v * c.vx, ay = -G - KD * v * c.vy, az = -KD * v * c.vz;
    if (c.s && vh > 1e-6) { const k = KM * c.s * v; ax += k * c.vy * c.vx / vh; az += k * c.vy * c.vz / vh; ay += -k * vh; }
    c.s *= 1 - SPIN_AIR * STEP;
    c.vx += ax * STEP; c.vy += ay * STEP; c.vz += az * STEP;
    c.x += c.vx * STEP; c.y += c.vy * STEP; c.z += c.vz * STEP;
    if (netY == null && pz !== 0 && Math.sign(pz) !== Math.sign(c.z)) netY = py + (c.y - py) * (pz / (pz - c.z));
    if (c.vy < 0 && c.y <= plane) return { x: c.x, z: c.z, t, netY, ball: c };
  }
  return { x: c.x, z: c.z, t: maxT, netY, ball: c };
}

/**
 * Hedef iniş noktasına (tx, tz) giden hız. h: yatay hız (m/s), s: falso.
 * Fileyi `clearance` kadar aşamıyorsa yatay hızı düşürüp (daha yüksek yay) tekrar dener.
 */
export function solveShot(from, tx, tz, h, s, clearance = 0.03) {
  const dx = tx - from.x, dz = tz - from.z;
  const d = Math.hypot(dx, dz) || 1e-6;
  const ux = dx / d, uz = dz / d;
  const crosses = Math.sign(from.z) !== Math.sign(tz);
  let best = null;
  for (let it = 0; it < 14; it++) {
    let lo = -6, hi = 7, v = null, land = null;
    for (let i = 0; i < 26; i++) {
      const vy = (lo + hi) / 2;
      const r = flyTo({ ...from, vx: ux * h, vy, vz: uz * h, s });
      const along = (r.x - from.x) * ux + (r.z - from.z) * uz;
      if (along < d) lo = vy; else hi = vy;
      v = { vx: ux * h, vy, vz: uz * h };
      land = r;
    }
    best = v;
    if (!crosses || land.netY == null || land.netY >= TABLE_H + NET_H + BALL_R + clearance) return v;
    h *= 0.9;
    if (h < 1.5) break;
  }
  return best;
}

/**
 * Servis: önce kendi yarı sahada (x1, z1) noktasına, sonra rakip tarafta tz derinliğine sekecek hız.
 * Yatay hız h dışta bisection ile, düşey hız içte bulunur.
 */
export function solveServe(from, x1, z1, tx, tz, s) {
  const dx = x1 - from.x, dz = z1 - from.z;
  const d1 = Math.hypot(dx, dz) || 1e-6;
  let lo = 1.5, hi = 9, out = null;
  for (let it = 0; it < 22; it++) {
    const h = (lo + hi) / 2;
    // ilk sekme noktasına giden düşey hız (aşağı doğru)
    let a = -8, b = 4, v = null;
    for (let i = 0; i < 24; i++) {
      const vy = (a + b) / 2;
      const r = flyTo({ ...from, vx: (dx / d1) * h, vy, vz: (dz / d1) * h, s });
      const along = ((r.x - from.x) * dx + (r.z - from.z) * dz) / d1;
      if (along < d1) a = vy; else b = vy;
      v = { vx: (dx / d1) * h, vy, vz: (dz / d1) * h };
    }
    // ikinci sekme
    const c = { ...makeBall(), ...from, ...v, s };
    const p = predict(c, 2);
    const second = p.events.filter((e) => e.type === 'table')[1];
    const netStop = p.events.some((e) => e.type === 'net' && !e.cord);
    out = v;
    const reach = second ? Math.abs(second.z) : netStop ? 0 : HALF_L + 1;
    if (reach < Math.abs(tz)) lo = h; else hi = h;
  }
  // ikinci sekmeye yön: x hedefi için ilk sekme noktası seçimi yeterli (çapraz atış), burada düzeltme yok
  void tx;
  return out;
}
