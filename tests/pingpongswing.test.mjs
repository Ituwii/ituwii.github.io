// Sentetik masa tenisi vuruşları: telefon raket gibi tutulur (ekran = raket yüzü).
// PaddleSwing'in güç, falso (topspin / kesme) ve raket yüzü açısı ölçümünü doğrular.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/vendor/three.module.min.js';

Object.defineProperty(globalThis, 'performance', { value: { now: () => 0 }, configurable: true });
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }, clear: () => { for (const k in mem) delete mem[k]; } };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const { PaddleSwing } = await import('../js/controller/pingpong.js');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UPV = V(0, 1, 0);
const D2R = Math.PI / 180;

/**
 * Bir vuruş simülasyonu.
 * face: temas anında vuran yüzün açısı (°, + açık). slope: raketin hareketinin dikey/yatay oranı.
 * W: tepe açısal hız (rad/s). hit: 'screen' (ekran vurur) | 'back'. stroke: 'fh' | 'bh'. yaw: oyuncunun baktığı yön.
 * roll: telefonun kendi z ekseni etrafında dönüklüğü (tutuş), handleDown: sap aşağı eğik (rad).
 */
function simulateSwing({ face = 0, slope = 0, W = 16, hit = 'screen', stroke = 'fh', yaw = 0.4, roll = 0, handleDown = 0.3, seed = 1, gmap = null, noise = 1, sens = 0.5 } = {}) {
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const Y = new THREE.Quaternion().setFromAxisAngle(UPV, yaw);
  const F = V(0, 0, -1).applyQuaternion(Y);      // ileri (masaya doğru)
  const Rt = V(1, 0, 0).applyQuaternion(Y);      // oyuncunun sağı
  // forehand: raket sağdan sola (sağ el), backhand: soldan sağa; ikisinde de ileri
  const lat = stroke === 'fh' ? -1 : 1;
  const Dir = F.clone().multiplyScalar(0.8).add(Rt.clone().multiplyScalar(0.6 * lat)).setY(0).normalize();
  const vdir = Dir.clone().add(V(0, slope, 0)).normalize();
  // temas anında raket: yüz normali hareket yönüne bakar, θ kadar yukarı (açık)
  const N0 = Dir.clone().multiplyScalar(Math.cos(face * D2R)).add(V(0, Math.sin(face * D2R), 0)).normalize();
  // sap ekseni: yüze dik, yatay ve vuruş yönüne dik; biraz aşağı eğik olabilir
  let H0 = new THREE.Vector3().crossVectors(UPV, N0).normalize().multiplyScalar(stroke === 'fh' ? -1 : 1);
  H0.applyAxisAngle(N0, handleDown * (stroke === 'fh' ? 1 : -1));
  H0 = H0.sub(N0.clone().multiplyScalar(H0.dot(N0))).normalize();
  // cihaz çerçevesi: y = sap (raket başına doğru), z = ekran normali, x = y × z
  const z = hit === 'screen' ? N0.clone() : N0.clone().negate();
  const y = H0.clone();
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  const M = new THREE.Matrix4().makeBasis(x, y, z);
  let R0 = new THREE.Quaternion().setFromRotationMatrix(M);
  R0 = R0.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
  // dönme ekseni: pivot → raket vektörü r (sap boyunca) ile hareket yönü
  const r = H0.clone().multiplyScalar(0.42);
  const A = new THREE.Vector3().crossVectors(r, vdir).normalize();
  const sig = 0.075;
  const t0 = 1.2;
  // φ(t) = ∫ W·exp(−((t−t0)/σ)²)
  const phi = (t) => {
    let a = 0; const n = 200, lo = t0 - 0.5;
    if (t <= lo) return -W * sig * Math.sqrt(Math.PI) / 2;
    const h = (t - lo) / n;
    for (let i = 0; i < n; i++) { const u = lo + (i + 0.5) * h; a += W * Math.exp(-(((u - t0) / sig) ** 2)) * h; }
    return a - W * sig * Math.sqrt(Math.PI) / 2;
  };
  const E = V(0, 1.0, 0); // pivot (dirsek)
  const state = (t) => {
    const ph = phi(t);
    const Q = new THREE.Quaternion().setFromAxisAngle(A, ph);
    const p = E.clone().add(r.clone().applyQuaternion(Q));
    // küçük el titremesi
    p.add(V(Math.sin(t * 7.3) * 0.003, Math.sin(t * 5.1) * 0.003, Math.sin(t * 6.2) * 0.003));
    return { Q: Q.clone().multiply(R0), p };
  };

  const out = [];
  const det = new PaddleSwing({ onSwing: (e) => out.push(e) });
  det.setSensitivity(sens);
  const dt = 1 / 60;
  for (let t = 0; t < 2.2; t += dt) {
    const h = 1e-3;
    const a = state(t), b = state(t + h), c = state(t - h);
    const dq = b.Q.clone().multiply(c.Q.clone().invert());
    if (dq.w < 0) { dq.x *= -1; dq.y *= -1; dq.z *= -1; dq.w *= -1; }
    const ang = 2 * Math.acos(Math.min(1, dq.w));
    const sn = Math.sqrt(Math.max(1e-12, 1 - dq.w * dq.w));
    const wW = ang < 1e-9 ? V(0, 0, 0) : V(dq.x / sn, dq.y / sn, dq.z / sn).multiplyScalar(ang / (2 * h));
    const acc = b.p.clone().add(c.p).sub(a.p.clone().multiplyScalar(2)).divideScalar(h * h);
    const Dinv = a.Q.clone().invert();
    const wd = wW.applyQuaternion(Dinv).multiplyScalar(180 / Math.PI);
    const la = acc.clone().applyQuaternion(Dinv);
    const ag = acc.clone().add(V(0, 9.81, 0)).applyQuaternion(Dinv);
    const n = () => gauss() * noise;
    let rr = { alpha: wd.z + n() * 1.5, beta: wd.x + n() * 1.5, gamma: wd.y + n() * 1.5 };
    if (gmap) rr = gmap(rr);
    det.feed({
      rotationRate: rr,
      acceleration: { x: la.x + n() * 0.12, y: la.y + n() * 0.12, z: la.z + n() * 0.12 },
      accelerationIncludingGravity: { x: ag.x + n() * 0.12, y: ag.y + n() * 0.12, z: ag.z + n() * 0.12 },
    }, t * 1000 + 5000);
  }
  return out;
}

test('masa tenisi: düz vuruşta raket yüzü açısı ölçülür (−30°..+35°)', () => {
  for (const face of [-30, -15, 0, 12, 25, 35]) {
    const r = simulateSwing({ face, seed: face + 50 });
    assert.equal(r.length, 1, `θ=${face}: tek vuruş algılanmalı (${r.length})`);
    assert.ok(Math.abs(r[0].face - face) <= 6, `θ=${face}: ölçülen ${r[0].face}`);
    assert.equal(r[0].spin, 'flat', `θ=${face}: falso ${r[0].spin} (eğim ${r[0].slope})`);
  }
});

test('masa tenisi: aşağıdan yukarı = topspin, yukarıdan aşağı = kesme', () => {
  for (const [slope, want, face] of [[0.7, 'top', -20], [1.0, 'top', -10], [-0.6, 'back', 25], [-0.9, 'back', 35], [0.1, 'flat', 0]]) {
    const r = simulateSwing({ slope, face, seed: Math.round(13 + slope * 10) });
    assert.equal(r.length, 1);
    assert.equal(r[0].spin, want, `eğim ${slope}: ${r[0].spin} (ölçülen eğim ${r[0].slope})`);
    assert.ok(Math.abs(r[0].face - face) <= 7, `eğim ${slope}: yüz ${r[0].face} (gerçek ${face})`);
  }
});

test('masa tenisi: backhand ve arka yüzle vuruş, tutuş dönüklüğü, oyuncu yönü', () => {
  for (const cfg of [
    { stroke: 'bh', hit: 'back', face: 10 },
    { stroke: 'bh', hit: 'screen', face: -15 },
    { stroke: 'fh', hit: 'back', face: 20 },
    { stroke: 'fh', hit: 'screen', face: 5, roll: 1.2 },
    { stroke: 'fh', hit: 'screen', face: -20, yaw: 2.5, handleDown: 0.7 },
    { stroke: 'bh', hit: 'back', face: 0, slope: 0.7, yaw: -1.4 },
  ]) {
    const r = simulateSwing({ seed: 9, ...cfg });
    assert.equal(r.length, 1, JSON.stringify(cfg));
    assert.equal(r[0].side, cfg.hit, `${JSON.stringify(cfg)}: vuran yüz ${r[0].side}`);
    assert.ok(Math.abs(r[0].face - cfg.face) <= 7, `${JSON.stringify(cfg)}: yüz ${r[0].face}`);
  }
});

test('masa tenisi: hızlı sallama daha güçlü, yavaş kıpırdama vuruş sayılmaz', () => {
  const slow = simulateSwing({ W: 9, seed: 2 });
  const fast = simulateSwing({ W: 22, seed: 2 });
  assert.equal(slow.length, 1);
  assert.equal(fast.length, 1);
  assert.ok(fast[0].power > slow[0].power + 0.2, `güç: yavaş ${slow[0].power}, hızlı ${fast[0].power}`);
  const tiny = simulateSwing({ W: 3, seed: 2 });
  assert.equal(tiny.length, 0, 'küçük hareket vuruş değil');
});

test('masa tenisi: jiroskop eksenleri farklı sırada gelse de (öğrenilmiş eşleme) açı doğru', async () => {
  // tarayıcı beta/gamma'yı yer değiştirip işaret çeviriyor; eşleme önceden öğrenilmiş (MotionCal 'salla.gmap')
  const { MAPS, mapW } = await import('../js/controller/motion.js');
  const idx = MAPS.findIndex((m) => m.p.join() === '1,0,2' && m.s.join() === '1,-1,1');
  assert.deepEqual(mapW(MAPS[idx], [-2, 1, 3]), [1, 2, 3]);
  mem['salla.gmap'] = String(idx);
  try {
    const swap = (rr) => ({ alpha: rr.alpha, beta: -rr.gamma, gamma: rr.beta });
    const r = simulateSwing({ face: 15, gmap: swap, seed: 4 });
    assert.equal(r.length, 1);
    assert.ok(Math.abs(r[0].face - 15) <= 6, `yüz ${r[0].face}`);
  } finally { delete mem['salla.gmap']; }
});
