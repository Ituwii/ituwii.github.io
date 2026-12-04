// Sentetik boks hareketleri: telefon yumrukta rastgele tutuşla, pozlar + yumruklar.
// BoxTracker'ın kalibrasyonunu, poz algılamasını, yumruk sınıflandırmasını ve kalite izlemesini doğrular.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../js/vendor/three.module.min.js';

Object.defineProperty(globalThis, 'performance', { value: { now: () => 0 }, configurable: true });
const mem = {};
globalThis.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; }, clear: () => { for (const k in mem) delete mem[k]; } };
globalThis.window = { addEventListener() {}, removeEventListener() {} };
const { BoxTracker, defaultTemplates, classify, feature } = await import('../js/controller/boxing.js');

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UPV = V(0, 1, 0);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const qAxis = (axis, ang) => new THREE.Quaternion().setFromAxisAngle(axis.clone().normalize(), ang);

/** Bir oyuncu simülasyonu. */
function makeSim({ seed = 1, hand = 'R', yaw = 0, gmap = null, flip = 1, noise = 1, grip = null } = {}) {
  let s = seed * 7919 + 13;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  const G = grip || new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd() * 6.28, rnd() * 6.28, rnd() * 6.28));
  const sim = {
    G, yaw, hand, now: 1000, t: 0,
    poseQ: 'high', poseFrom: 'high', poseT0: -10, punch: null,
    tracker: null, events: [],
  };
  const m = hand === 'L' ? -1 : 1;
  // gövde tabanı (dünya): F ileri (ekrana), R sağ, U yukarı; oyuncu yaw kadar dönmüş olabilir
  const basis = () => {
    const Y = qAxis(UPV, sim.yaw);
    return { Y, F: V(0, 0, -1).applyQuaternion(Y), R: V(1, 0, 0).applyQuaternion(Y), U: UPV.clone() };
  };
  // poz: yumruk yönü (gövde çerçevesinde) ve konum
  const POSE = {
    high: { q: () => qAxis(V(1, 0, 0), 0.25), p: V(0, 0, 0) },
    low: { q: () => qAxis(V(1, 0, 0), -0.75), p: V(0, -0.35, -0.05) },
    left: { q: () => qAxis(V(0, 0, 1), 0.38).multiply(qAxis(V(1, 0, 0), 0.25)), p: V(-0.22, -0.05, 0) },
    right: { q: () => qAxis(V(0, 0, 1), -0.38).multiply(qAxis(V(1, 0, 0), 0.25)), p: V(0.22, -0.05, 0) },
    down: { q: () => qAxis(V(1, 0, 0), 1.7), p: V(0.1, -0.75, 0.15) },
  };
  // yumruk profili: 0..1 uzanma (Te sn), kısa bekleme, geri çekme (0.25 sn)
  const prof = (u, Te) => (u < 0 ? 0 : u < Te ? (1 - Math.cos(Math.PI * u / Te)) / 2 : u < Te + 0.03 ? 1 : u < Te + 0.28 ? (1 + Math.cos(Math.PI * (u - Te - 0.03) / 0.25)) / 2 : 0);
  const PUNCH = {
    jab: { Te: 0.17, pos: (B, k) => B.F.clone().multiplyScalar(0.45 * k), rot: (B, k) => qAxis(B.F, 0.8 * k * m) },
    hook: { Te: 0.22, pos: (B, k) => B.F.clone().multiplyScalar(0.25 * Math.sin(k * 1.4)).add(B.R.clone().multiplyScalar(-0.38 * m * k)), rot: (B, k) => qAxis(B.U, 1.25 * k * m) },
    upper: { Te: 0.22, pos: (B, k) => B.F.clone().multiplyScalar(0.18 * k).add(B.U.clone().multiplyScalar(0.36 * k)), rot: (B, k) => qAxis(B.R, 1.1 * k) },
  };

  function state(t) {
    const B = basis();
    const a = smooth((t - sim.poseT0) / 0.45);
    const P0 = POSE[sim.poseFrom], P1 = POSE[sim.poseQ];
    const qb = P0.q().slerp(P1.q(), a);
    const pb = P0.p.clone().lerp(P1.p, a);
    if (m < 0) pb.x *= -1; // sol el: konum aynası (yön önemsiz; pozlar kalibrasyonla öğrenilir)
    let Q = B.Y.clone().multiply(qb);
    let p = pb.applyQuaternion(B.Y);
    // yumruğun dünya dönüşü + konum
    if (sim.punch) {
      const pu = PUNCH[sim.punch.type];
      const k = prof(t - sim.punch.t0, pu.Te / sim.punch.speed) * sim.punch.amp;
      Q = pu.rot(B, k).multiply(Q);
      p = p.add(pu.pos(B, k));
    }
    // ufak el titremesi
    p.add(V(Math.sin(t * 7.3) * 0.004, Math.sin(t * 5.1) * 0.004, Math.sin(t * 6.2) * 0.004));
    return { Q, p };
  }

  sim.step = (dt = 1 / 60) => {
    const t = sim.t, h = 1e-3;
    const a = state(t), b = state(t + h), c = state(t - h);
    const dq = b.Q.clone().multiply(c.Q.clone().invert());
    if (dq.w < 0) { dq.x *= -1; dq.y *= -1; dq.z *= -1; dq.w *= -1; }
    const ang = 2 * Math.acos(Math.min(1, dq.w));
    const sn = Math.sqrt(Math.max(1e-12, 1 - dq.w * dq.w));
    const wW = ang < 1e-9 ? V(0, 0, 0) : V(dq.x / sn, dq.y / sn, dq.z / sn).multiplyScalar(ang / (2 * h));
    const acc = b.p.clone().add(c.p).sub(a.p.clone().multiplyScalar(2)).divideScalar(h * h);
    const D = a.Q.clone().multiply(sim.G);
    const Dinv = D.clone().invert();
    const wd = wW.applyQuaternion(Dinv).multiplyScalar(180 / Math.PI);
    const la = acc.clone().applyQuaternion(Dinv);
    const ag = acc.clone().add(V(0, 9.81, 0)).applyQuaternion(Dinv);
    const n = () => gauss() * noise;
    let rr = { alpha: wd.z + n() * 1.5, beta: wd.x + n() * 1.5, gamma: wd.y + n() * 1.5 };
    if (gmap) rr = gmap(rr);
    const lan = { x: la.x + n() * 0.12, y: la.y + n() * 0.12, z: la.z + n() * 0.12 };
    sim.tracker.feed({
      rotationRate: rr,
      acceleration: { x: lan.x * flip, y: lan.y * flip, z: lan.z * flip },
      accelerationIncludingGravity: { x: (ag.x - la.x + lan.x) * flip, y: (ag.y - la.y + lan.y) * flip, z: (ag.z - la.z + lan.z) * flip },
    }, sim.now);
    sim.t += dt; sim.now += dt * 1000;
  };
  sim.run = (sec) => { for (let i = 0; i < sec * 60; i++) sim.step(); };
  sim.goPose = (p, hold = 1.9) => { sim.poseFrom = sim.poseQ; sim.poseQ = p; sim.poseT0 = sim.t; sim.run(hold); sim.poseFrom = p; };
  sim.throw = (type, { speed = 1, amp = 1, after = 0.75 } = {}) => {
    sim.punch = { type, t0: sim.t, speed, amp };
    sim.run(after);
    sim.punch = null;
  };
  sim.attach = (cb = {}) => {
    sim.tracker = new BoxTracker({
      onPunch: (r) => sim.events.push({ k: 'punch', ...r }),
      onPose: (p) => sim.events.push({ k: 'pose', pose: p, t: sim.t }),
      onReject: (w) => sim.events.push({ k: 'reject', why: w }),
      onQuality: (q) => sim.events.push({ k: 'quality', ...q }),
      onCalStep: (s) => { sim.lastStep = s; },
      onCalDone: (d) => { sim.calDone = d; },
      ...cb,
    }, { hand });
    return sim.tracker;
  };
  sim.calibrate = () => {
    sim.tracker.startCalibration();
    sim.run(1.6);
    for (const p of ['high', 'low', 'left', 'right', 'down', 'high']) sim.goPose(p);
    for (const ty of ['jab', 'hook', 'upper']) {
      for (let i = 0; i < 3; i++) sim.throw(ty, { speed: 0.9 + 0.1 * i, amp: 0.9 + 0.08 * i });
      sim.run(0.4);
    }
    sim.run(0.6);
  };
  sim.punches = () => sim.events.filter((e) => e.k === 'punch');
  sim.clear = () => { sim.events.length = 0; };
  sim.lastPose = () => [...sim.events].reverse().find((e) => e.k === 'pose')?.pose;
  return sim;
}

const GMAP_SWAP = (rr) => ({ alpha: -rr.alpha, beta: rr.gamma, gamma: rr.beta }); // eksenleri karışık bir tarayıcı

test('kalibrasyonsuz varsayılan şablonlar: üç tür ayrışır ve aynalama sol eli verir', () => {
  const R = defaultTemplates('R'), L = defaultTemplates('L');
  for (const k of ['jab', 'hook', 'upper']) assert.equal(classify(R[k], R).type, k);
  assert.ok(R.hook[1] < 0 && L.hook[1] > 0, 'sağ kroşe sola, sol kroşe sağa gider');
  const f = feature([0.6, 0.78, 0], [0, 0, -1.1]);
  assert.equal(classify(f, L).type, 'hook');
});

for (const [name, opt] of [
  ['sağ el', { seed: 1 }],
  ['sol el', { seed: 2, hand: 'L' }],
  ['sağ el, başka tutuş', { seed: 5 }],
  ['sağ el, eksenleri karışık tarayıcı', { seed: 3, gmap: GMAP_SWAP }],
  ['sol el, oyuncu ekrana çapraz duruyor', { seed: 4, hand: 'L', yaw: 0.6 }],
]) {
  test(`kalibrasyon + yumruk sınıflandırma (${name})`, () => {
    localStorage.clear();
    const sim = makeSim(opt);
    const tr = sim.attach();
    sim.run(2.5); // eksen eşlemesi için ısınma: hafif hareket
    for (const p of ['low', 'high']) sim.goPose(p, 1.0);
    sim.calibrate();
    assert.ok(sim.calDone, `kalibrasyon bitmeli; son adım: ${JSON.stringify(sim.lastStep)}`);
    assert.ok(tr.calibrated);
    sim.clear();
    sim.goPose('high', 1.2);
    const want = ['jab', 'hook', 'upper', 'jab', 'upper', 'hook', 'jab'];
    for (const ty of want) { sim.throw(ty, { speed: 1.05, amp: 1 }); sim.run(0.35); }
    const got = sim.punches();
    assert.deepEqual(got.map((p) => p.type), want, JSON.stringify(got.map((p) => [p.type, p.dist, p.f])));
    assert.ok(got.every((p) => p.recognized), 'hepsi tanınmalı');
    assert.ok(got.every((p) => p.power > 0.5 && p.power <= 1.3), JSON.stringify(got.map((p) => p.power)));
  });
}

test('pozlar: gard, alçak gard, sola/sağa eğilme, kol aşağı; yumruk sırasında açık', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 11 });
  sim.attach();
  sim.run(2);
  sim.calibrate();
  assert.ok(sim.calDone);
  for (const p of ['high', 'low', 'left', 'high', 'right', 'down', 'high']) {
    sim.goPose(p, 1.0);
    assert.equal(sim.lastPose(), p, `poz ${p}`);
  }
  sim.clear();
  sim.punch = { type: 'jab', t0: sim.t, speed: 1, amp: 1 };
  sim.run(0.15);
  assert.equal(sim.lastPose(), 'open', 'yumruk atarken açık');
  sim.run(0.5); sim.punch = null; sim.run(0.6);
  assert.equal(sim.lastPose(), 'high', 'geri çekip garda dönünce yeniden gard');
});

test('alçak garddan atılan yumruk gövdeye sayılır', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 12 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.goPose('low', 1.0);
  sim.clear();
  sim.throw('jab');
  const p = sim.punches();
  assert.equal(p.length, 1);
  assert.equal(p[0].body, true);
});

test('geri çekme ikinci yumruk sayılmaz; hızlı ardışık düzler sayılır', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 13 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.goPose('high', 1.0);
  sim.clear();
  sim.throw('jab', { after: 0.55 });
  sim.throw('jab', { after: 0.55 });
  sim.throw('jab', { after: 0.55 });
  assert.equal(sim.punches().length, 3, JSON.stringify(sim.events));
});

test('titreme ve yavaş hareket yumruk sayılmaz', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 14, noise: 3 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.clear();
  sim.goPose('low', 1); sim.goPose('high', 1); sim.goPose('left', 1); sim.goPose('high', 1);
  sim.throw('jab', { speed: 0.25, amp: 0.25 }); // çok yavaş itme
  assert.equal(sim.punches().length, 0, JSON.stringify(sim.punches()));
});

test('yavaş yumruk düşük güç, sert yumruk yüksek güç', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 15 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.goPose('high', 1); sim.clear();
  sim.throw('jab', { speed: 0.6, amp: 0.8 });
  sim.throw('jab', { speed: 1.4, amp: 1 });
  const [a, b] = sim.punches();
  assert.ok(a && b);
  assert.ok(b.power > a.power * 1.6, `${a.power} -> ${b.power}`);
});

test('oyuncu dönerse ileri yön gardda tazelenir', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 16 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.yaw = 0.7; // oyuncu 40° döndü (ekrana çapraz)
  sim.goPose('low', 1); sim.goPose('high', 2.0);
  sim.clear();
  for (const ty of ['hook', 'jab', 'upper']) { sim.throw(ty); sim.run(0.3); }
  assert.deepEqual(sim.punches().map((p) => p.type), ['hook', 'jab', 'upper']);
});

test('kalibrasyon kişiye özel: aynı telefonda başka isim kalibrasyonsuz başlar', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 23 });
  sim.attach(); sim.tracker.setOwner('Ali'); sim.run(2); sim.calibrate();
  assert.ok(sim.calDone);
  assert.ok(new BoxTracker({}, { hand: 'R', owner: 'Ali' }).calibrated, 'Ali kendi kalibrasyonunu bulur');
  const veli = new BoxTracker({}, { hand: 'R', owner: 'Veli' });
  assert.equal(veli.calibrated, false, 'Veli için yeniden kalibrasyon gerekir');
  veli.setOwner('Ali');
  assert.equal(veli.calibrated, true);
});

test('kalibrasyon kaydedilir ve yeni oturumda yüklenir; el değişirse geçersiz', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 17 });
  sim.attach(); sim.run(2); sim.calibrate();
  assert.ok(sim.calDone);
  const t2 = new BoxTracker({}, { hand: 'R' });
  assert.ok(t2.calibrated);
  t2.setHand('L');
  assert.equal(t2.calibrated, false);
});

test('raunt başı gard kontrolü: küçük tutuş kayması düzeltilir', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 21 });
  const tr = sim.attach(); sim.run(2); sim.calibrate();
  sim.goPose('high', 1);
  sim.G = qAxis(V(0.3, 1, 0.2), 0.3).multiply(sim.G); // ~17° kayma
  sim.goPose('low', 1.2); sim.goPose('high', 0.4);
  let res = null;
  sim.attach({ onGuardCheck: (r) => { res = r; } });
  sim.tracker.data = tr.data; sim.tracker.tpl = tr.tpl; sim.tracker.F = tr.F;
  sim.tracker.guardCheck();
  sim.run(1.5);
  assert.equal(res && res.result, 'fixed', JSON.stringify(res));
  for (const p of ['low', 'high', 'left', 'high', 'right', 'high']) { sim.goPose(p, 1.0); assert.equal(sim.lastPose(), p, `düzeltmeden sonra ${p}`); }
});

test('raunt başı gard kontrolü: büyük kayma kalibrasyon önerir', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 22 });
  const tr = sim.attach(); sim.run(2); sim.calibrate();
  sim.G = qAxis(V(1, 0.2, 0), 1.2).multiply(sim.G); // ~70°
  sim.goPose('low', 1.2); sim.goPose('high', 0.4);
  let res = null;
  tr.cb.onGuardCheck = (r) => { res = r; };
  tr.guardCheck();
  sim.run(1.5);
  assert.equal(res && res.result, 'bad', JSON.stringify(res));
  assert.equal(tr.quality.ok, false);
  assert.equal(tr.quality.why, 'pose');
});

test('kalite: tutuş değişince poz uyuşmazlığı fark edilir', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 18 });
  sim.attach(); sim.run(2); sim.calibrate();
  sim.clear();
  sim.goPose('high', 3);
  assert.equal(sim.events.filter((e) => e.k === 'quality').length, 0, 'iyi kalibrasyonda uyarı yok');
  // telefon elde 50° döndü
  sim.G = qAxis(V(0.3, 1, 0.2), 0.9).multiply(sim.G);
  sim.run(1);
  for (let i = 0; i < 4; i++) { sim.goPose('low', 1.6); sim.goPose('high', 2.5); }
  const q = sim.events.filter((e) => e.k === 'quality').pop();
  assert.ok(q && !q.ok && q.why === 'pose', JSON.stringify(q));
});

test('kalibrasyon: gard\'a çok benzeyen poz reddedilir ve tekrar istenir', () => {
  localStorage.clear();
  const sim = makeSim({ seed: 19 });
  sim.attach(); sim.run(2);
  sim.tracker.startCalibration();
  sim.run(1.6);
  sim.goPose('high');
  sim.goPose('high', 0.1); // hareket yok
  sim.poseQ = 'high'; sim.poseFrom = 'high';
  // "alçak gard" adımında gard'da kalınırsa reddedilir: biraz kıpırdat
  sim.goPose('right', 0.15); sim.goPose('high', 2.2);
  assert.equal(sim.lastStep.id, 'low');
  assert.match(sim.lastStep.error || '', /benziyor/);
});
