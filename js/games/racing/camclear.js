// Yayın kamerası için görüş kontrolü: kameradan arabaya bakarken araya bina giriyor mu?
// Bina kutuları city.js'teki gibi: {x, z, w, d, h, rot}; w yerel u = (cos rot, sin rot) yönünde,
// d yerel v = (−sin rot, cos rot) yönünde, yükseklik 0..h. Saf mantık (three.js yok), node'da test edilir.

/** a → b doğru parçası kutuyu (pay kadar büyütülmüş) kesiyor mu */
export function segHitsBox(a, b, box, pad = 1) {
  const c = Math.cos(box.rot), s = Math.sin(box.rot);
  const loc = (p) => [(p[0] - box.x) * c + (p[2] - box.z) * s, -(p[0] - box.x) * s + (p[2] - box.z) * c, p[1]];
  const p = loc(a), q = loc(b);
  const lo = [-box.w / 2 - pad, -box.d / 2 - pad, -1], hi = [box.w / 2 + pad, box.d / 2 + pad, box.h + pad];
  let t0 = 0, t1 = 1;
  for (let k = 0; k < 3; k++) {
    const d = q[k] - p[k];
    if (Math.abs(d) < 1e-9) { if (p[k] < lo[k] || p[k] > hi[k]) return false; continue; }
    let ta = (lo[k] - p[k]) / d, tb = (hi[k] - p[k]) / d;
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return false;
  }
  return true;
}

/** a ile b arasında görüş açık mı (boxes içinde hiçbiri kesmiyor) */
export function clearView(a, b, boxes, pad = 1) {
  for (const box of boxes) if (segHitsBox(a, b, box, pad)) return false;
  return true;
}

/** Bina listesinden yalnız (x, z) çevresindeki r yarıçaplı alandakiler (uzak silüet hariç) */
export function boxesNear(boxes, x, z, r) {
  return boxes.filter((b) => !b.far && Math.hypot(b.x - x, b.z - z) < r + Math.hypot(b.w, b.d) / 2);
}

// Aday açılar (temel açıya göre, rad) ve yükseklikler; önce aynı yükseklikte yakın açı, sonra daha yüksek.
const DA = [0, 25, -25, 50, -50, 75, -75, 105, -105, 180].map((d) => d * Math.PI / 180);
const HGT = [32, 60, 95];

/**
 * Lideri izleyen yayın kamerası için açık bir konum seç.
 * base: temel yatay açı (rad, arabadan kameraya), r: yatay uzaklık, cur: {dA, y} şu anki seçim.
 * preferBase: asıl açı açıksa ona dön (çağıran, gidip gelmeyi önlemek için bir süre açık kalmasını bekler).
 * Döner: {dA, y, baseOpen}.
 */
export function pickTvSpot(target, base, r, cur, boxes, preferBase = true, ahead = null) {
  const pos = (t, dA, y) => [t[0] + Math.cos(base + dA) * r, y, t[2] + Math.sin(base + dA) * r];
  // ahead: arabanın biraz sonraki yeri; bina araya girmeden önce kaçmak için o da açık olmalı
  const ok = (dA, y) => clearView(target, pos(target, dA, y), boxes) && (!ahead || clearView(ahead, pos(ahead, dA, y), boxes));
  // asıl açı açıksa ona dön (kullanıcının sevdiği görüntü)
  const baseOpen = ok(0, HGT[0]);
  if (baseOpen && preferBase) return { dA: 0, y: HGT[0], baseOpen };
  if (ok(cur.dA, cur.y)) return { dA: cur.dA, y: cur.y, baseOpen };
  let best = null, bestScore = Infinity;
  for (let hi = 0; hi < HGT.length; hi++) {
    for (const dA of DA) {
      if (!ok(dA, HGT[hi])) continue;
      const diff = Math.abs(Math.atan2(Math.sin(dA - cur.dA), Math.cos(dA - cur.dA)));
      const score = diff + Math.abs(dA) * 0.5 + hi * 1.2;
      if (score < bestScore) { bestScore = score; best = { dA, y: HGT[hi], baseOpen }; }
    }
  }
  return best || { dA: 0, y: 140, baseOpen }; // hiçbiri açık değil: çok yüksekten bak
}
