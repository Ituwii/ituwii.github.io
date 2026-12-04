// Sentetik masa tenisi vuruşları: telefon raket gibi tutulur; bir yüzü forehand, öbürü backhand yüzü.
// PaddleSwing: güç, falso, raket açısı, forehand/backhand, nişan (sağ/sol), canlı tutuş, kalibrasyon.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/vendor/three.module.min.js';

Object.defineProperty(globalThis, 'performance', { value: { now: () => 0 }, configurable: true });
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }, clear: () => { for (const k in mem) delete mem[k]; } };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const { PaddleSwing, ppCalKey } = await import('../js/controller/pingpong.js');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UPV = V(0, 1, 0);
const D2R = Math.PI / 180;

/**
 * Bir oyuncu: telefonu sabit tutuşla tutar (screenFh: ekran forehand yüzü mü), yaw yönüne bakar.
 * swing({stroke, face, slope, aim, W}) bir vuruş ekler; rest(sn) hazır duruşta bekler.
 */
function makePlayer({ yaw = 0.4, screenFh = true, roll = 0, seed = 1, gmap = null, noise = 1, sens = 0.5, owner = 'Test' } = {}) {
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const Y = new THREE.Quaternion().setFromAxisAngle(UPV, yaw);
  const F = V(0, 0, -1).applyQuaternion(Y);
  const Rt = V(1, 0, 0).applyQuaternion(Y);
  const out = [], grips = [], steps = [];
  let calDone = null;
  const det = new PaddleSwing({
    onSwing: (e) => out.push(e), onGrip: (g) => grips.push(g), onCalStep: (st) => steps.push(st), onCalDone: (d) => { calDone = d; },
  }, { owner });
  det.setSensitivity(sens);
  let t = 0;
  let cur = null; // {Q, p}

  function feedState(st, prev, next, h) {
    const dq = next.Q.clone().multiply(prev.Q.clone().invert());
    if (dq.w < 0) { dq.x *= -1; dq.y *= -1; dq.z *= -1; dq.w *= -1; }
    const ang = 2 * Math.acos(Math.min(1, dq.w));
    const sn = Math.sqrt(Math.max(1e-12, 1 - dq.w * dq.w));
    const wW = ang < 1e-9 ? V(0, 0, 0) : V(dq.x / sn, dq.y / sn, dq.z / sn).multiplyScalar(ang / (2 * h));
    const acc = next.p.clone().add(prev.p).sub(st.p.clone().multiplyScalar(2)).divideScalar(h * h);
    const Dinv = st.Q.clone().invert();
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
  /** fn(u) → {Q,p}, u: 0..dur */
  function play(fn, dur) {
    const dt = 1 / 60, h = 1e-3;
    for (let u = 0; u < dur; u += dt) {
      const jit = (q) => { q.p.add(V(Math.sin((t + u) * 7.3) * 0.003, Math.sin((t + u) * 5.1) * 0.003, Math.sin((t + u) * 6.2) * 0.003)); return q; };
      const st = jit(fn(u)), a = jit(fn(u - h)), b = jit(fn(u + h));
      feedState(st, a, b, h);
      t += dt;
    }
    cur = fn(dur);
  }
  /** raketin temas anındaki pozu ve dönme ekseni */
  function swingGeom({ stroke = 'fh', face = 0, slope = 0, aim = 0 }) {
    const lat = stroke === 'fh' ? -1 : 1; // sağ el: forehand sağdan sola, backhand soldan sağa
    const rotA = new THREE.Quaternion().setFromAxisAngle(UPV, -aim * D2R); // + aim = sağa
    const Dir = F.clone().multiplyScalar(0.8).add(Rt.clone().multiplyScalar(0.6 * lat)).normalize().applyQuaternion(rotA);
    const vdir = Dir.clone().add(V(0, slope, 0)).normalize();
    const N0 = Dir.clone().multiplyScalar(Math.cos(face * D2R)).add(V(0, Math.sin(face * D2R), 0)).normalize();
    let H0 = new THREE.Vector3().crossVectors(UPV, N0).normalize().multiplyScalar(stroke === 'fh' ? -1 : 1);
    H0.applyAxisAngle(N0, 0.3 * (stroke === 'fh' ? 1 : -1));
    H0 = H0.sub(N0.clone().multiplyScalar(H0.dot(N0))).normalize();
    const screenHits = stroke === 'fh' ? screenFh : !screenFh;
    const z = screenHits ? N0.clone() : N0.clone().negate();
    const x = new THREE.Vector3().crossVectors(H0, z).normalize();
    let R0 = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, H0, z));
    R0 = R0.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), roll));
    const r = H0.clone().multiplyScalar(0.42);
    const A = new THREE.Vector3().crossVectors(r, vdir).normalize();
    return { R0, r, A };
  }
  const E = V(0, 1.0, 0);
  const SIG = 0.075;
  const phiTotal = (W) => W * SIG * Math.sqrt(Math.PI);
  const phiAt = (W, x) => { // x: zamanın merkezden farkı
    let a = 0; const n = 120, lo = -0.5;
    if (x <= lo) return -phiTotal(W) / 2;
    const hh = (x - lo) / n;
    for (let i = 0; i < n; i++) { const u = lo + (i + 0.5) * hh; a += W * Math.exp(-((u / SIG) ** 2)) * hh; }
    return a - phiTotal(W) / 2;
  };
  function poseAt(g, ph) {
    const Q = new THREE.Quaternion().setFromAxisAngle(g.A, ph);
    return { Q: Q.clone().multiply(g.R0), p: E.clone().add(g.r.clone().applyQuaternion(Q)) };
  }
  /** yavaşça yeni poza geç (|ω| düşük) */
  function moveTo(target, dur = 1.0) {
    if (!cur) { cur = target; play(() => ({ Q: target.Q.clone(), p: target.p.clone() }), 0.6); return; }
    const a = { Q: cur.Q.clone(), p: cur.p.clone() };
    play((u) => {
      const k = Math.min(1, Math.max(0, u / dur)), e = k * k * (3 - 2 * k);
      return { Q: a.Q.clone().slerp(target.Q, e), p: a.p.clone().lerp(target.p, e) };
    }, dur);
  }
  return {
    det, out, grips, steps, get calDone() { return calDone; },
    swing(cfg = {}) {
      const W = cfg.W || 16;
      const g = swingGeom(cfg);
      moveTo(poseAt(g, -phiTotal(W) / 2), cfg.prep ?? 0.9);
      play((u) => poseAt(g, phiAt(W, u - 0.5)), 1.0);
      return out[out.length - 1];
    },
    /** hazır duruş: forehand ya da backhand tutuş, yüz düz */
    ready(stroke, dur = 1.2) {
      const g = swingGeom({ stroke });
      moveTo(poseAt(g, -0.4), dur);
      play(() => ({ Q: cur.Q.clone(), p: cur.p.clone() }), 0.4);
    },
    calibrate() {
      det.startCalibration();
      for (let i = 0; i < 3; i++) this.swing({ stroke: 'fh' });
      for (let i = 0; i < 3; i++) this.swing({ stroke: 'bh' });
      return calDone;
    },
  };
}

test('masa tenisi: raket yüzü açısı ölçülür (−30°..+35°), düz sallamada falso yok', () => {
  for (const face of [-30, -15, 0, 12, 25, 35]) {
    const P = makePlayer({ seed: face + 50 });
    const r = P.swing({ face });
    assert.equal(P.out.length, 1, `θ=${face}: tek vuruş (${P.out.length})`);
    assert.ok(Math.abs(r.face - face) <= 6, `θ=${face}: ölçülen ${r.face}`);
    assert.equal(r.spin, 'flat', `θ=${face}: falso ${r.spin} (eğim ${r.slope})`);
  }
});

test('masa tenisi: aşağıdan yukarı = topspin, yukarıdan aşağı = kesme', () => {
  for (const [slope, want, face] of [[0.7, 'top', -20], [1.0, 'top', -10], [-0.6, 'back', 25], [-0.9, 'back', 35], [0.1, 'flat', 0]]) {
    const P = makePlayer({ seed: Math.round(13 + slope * 10) });
    const r = P.swing({ slope, face });
    assert.equal(r.spin, want, `eğim ${slope}: ${r.spin} (ölçülen ${r.slope})`);
    assert.ok(Math.abs(r.face - face) <= 7, `eğim ${slope}: yüz ${r.face} (gerçek ${face})`);
  }
});

test('masa tenisi: hızlı sallama daha güçlü, küçük kıpırdama vuruş sayılmaz', () => {
  const a = makePlayer({ seed: 2 }).swing({ W: 9 });
  const b = makePlayer({ seed: 2 }).swing({ W: 22 });
  assert.ok(b.power > a.power + 0.2, `güç: yavaş ${a.power}, hızlı ${b.power}`);
  const P = makePlayer({ seed: 2 });
  P.swing({ W: 3 });
  assert.equal(P.out.length, 0);
});

for (const cfg of [
  { name: 'ekran forehand yüzü, sağa dönük oyuncu', screenFh: true, yaw: 0.4 },
  { name: 'arka yüz forehand yüzü, başka yöne dönük', screenFh: false, yaw: 2.6 },
  { name: 'telefon elde dönük tutulmuş', screenFh: true, yaw: -1.2, roll: 1.1 },
]) {
  test(`masa tenisi: kalibrasyon + forehand/backhand ayrımı + nişan (${cfg.name})`, () => {
    const P = makePlayer({ seed: 21, ...cfg });
    const data = P.calibrate();
    assert.ok(data, 'kalibrasyon bitmeli');
    assert.equal(data.fhFace, cfg.screenFh ? 1 : -1);
    assert.ok(mem['salla.' + ppCalKey('Test')], 'kaydedilmeli');
    // düz vuruşlar ortada, sağa/sola nişan doğru işaretli
    for (const stroke of ['fh', 'bh']) {
      const r0 = P.swing({ stroke, aim: 0 });
      assert.equal(r0.stroke, stroke, `${stroke}: tür ${r0.stroke}`);
      assert.ok(Math.abs(r0.aim) <= 0.2, `${stroke} düz: nişan ${r0.aim} (${r0.aimDeg}°)`);
      const rR = P.swing({ stroke, aim: 18 });
      assert.ok(rR.aim > 0.45, `${stroke} sağa 18°: nişan ${rR.aim} (${rR.aimDeg}°)`);
      const rL = P.swing({ stroke, aim: -18 });
      assert.ok(rL.aim < -0.45, `${stroke} sola 18°: nişan ${rL.aim} (${rL.aimDeg}°)`);
    }
  });
}

test('masa tenisi: canlı tutuş forehand ↔ backhand değişimini izler', () => {
  const P = makePlayer({ seed: 5 });
  P.calibrate();
  P.ready('fh');
  assert.equal(P.det.grip, 'fh');
  P.ready('bh');
  assert.equal(P.det.grip, 'bh', 'backhand tutuşa geçince');
  P.ready('fh');
  assert.equal(P.det.grip, 'fh');
  const q = P.det.paddlePose();
  assert.equal(q.length, 4);
});

test('masa tenisi: kalibrasyonda backhand aynı yüzle vurulursa uyarır', () => {
  const P = makePlayer({ seed: 9 });
  P.det.startCalibration();
  for (let i = 0; i < 3; i++) P.swing({ stroke: 'fh' });
  assert.equal(P.det.calib.idx, 1, 'backhand adımına geçmeli');
  // telefonu elinde çevirmiş gibi: backhand adımında yine forehand yüzüyle vuruyor
  P.swing({ stroke: 'fh' });
  const last = P.steps[P.steps.length - 1];
  assert.ok(last.error && /DİĞER/.test(last.error), `uyarı: ${last.error}`);
  assert.equal(last.count, 0, 'sayılmamalı');
});

test('masa tenisi: jiroskop eksenleri farklı sırada gelse de (öğrenilmiş eşleme) açı doğru', async () => {
  const { MAPS, mapW } = await import('../js/controller/motion.js');
  const idx = MAPS.findIndex((m) => m.p.join() === '1,0,2' && m.s.join() === '1,-1,1');
  assert.deepEqual(mapW(MAPS[idx], [-2, 1, 3]), [1, 2, 3]);
  mem['salla.gmap'] = String(idx);
  try {
    const swap = (rr) => ({ alpha: rr.alpha, beta: -rr.gamma, gamma: rr.beta });
    const r = makePlayer({ gmap: swap, seed: 4 }).swing({ face: 15 });
    assert.ok(Math.abs(r.face - 15) <= 6, `yüz ${r.face}`);
  } finally { delete mem['salla.gmap']; }
});
