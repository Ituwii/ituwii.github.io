// Yarış direksiyonu: sentetik yerçekimi verisiyle. node --test
// Dünya: X kullanıcının sağı, Y yukarı, Z kullanıcıya doğru. Telefon yatay tutulur (ekran kullanıcıya bakar),
// ekran geriye `recline` derece yatırılır (90 = yere paralel, ekran yukarı), sonra direksiyon gibi kullanıcıya
// doğru olan yatay eksen (Z) etrafında çevrilir: kullanıcıya göre saat yönü = sağ uç aşağı = sağa.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SteerWheel } from '../js/controller/steer.js';

const G = 9.81;
const DT = 1 / 60;
const R = Math.PI / 180;
const rotX = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
const rotZ = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a), v[2]];

/**
 * Telefonun ivmeölçer değeri (Android kuralı: tepki, ekran yukarı bakınca gz > 0; ios: hepsi ters).
 * top: 'left' (telefonun üstü solda) | 'right' | 'up' (dik). steer: saat yönünde derece (+ = sağa).
 */
function grav(steer, { top = 'left', recline = 30, ios = false } = {}) {
  let x, y, z = [0, 0, 1];
  if (top === 'left') { x = [0, 1, 0]; y = [-1, 0, 0]; } else if (top === 'right') { x = [0, -1, 0]; y = [1, 0, 0]; } else { x = [1, 0, 0]; y = [0, 1, 0]; }
  const rc = -recline * R;
  [x, y, z] = [x, y, z].map((v) => rotX(v, rc));
  const st = -steer * R;
  [x, y, z] = [x, y, z].map((v) => rotZ(v, st));
  const up = [0, 1, 0];
  const d = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const v = [d(x, up) * G, d(y, up) * G, d(z, up) * G];
  return ios ? v.map((k) => -k) : v;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function play(w, path, { noise = 0, rng = mulberry(1), ...pose } = {}) {
  const out = [];
  for (let i = 0; i < path.n; i++) {
    const g = grav(path(i * DT), pose).map((x) => x + (rng() - 0.5) * 2 * noise);
    out.push(w.onMotion(g, null, DT));
  }
  return out;
}
const hold = (deg, sec = 1) => Object.assign(() => deg, { n: Math.round(sec / DT) });
const ramp = (from, to, sec) => Object.assign((t) => from + (to - from) * Math.min(1, t / sec), { n: Math.round((sec + 0.3) / DT) });

for (const top of ['left', 'right']) {
  for (const ios of [false, true]) {
    for (const recline of [0, 35, 65, 82]) {
      test(`direksiyon: üstü ${top === 'left' ? 'solda' : 'sağda'}, ${ios ? 'iOS' : 'Android'}, ekran ${recline}° yatık — saat yönü = sağ`, () => {
        const w = new SteerWheel();
        const pose = { top, ios, recline };
        play(w, hold(0, 0.4), pose);
        w.center();
        const r = play(w, ramp(0, 20, 0.3), pose);
        assert.ok(r.at(-1) > 0.3 && r.at(-1) < 0.5, `20° sağ ≈ %38: ${r.at(-1)}`);
        assert.ok(Math.abs(w.deg - 20) < 1, `ölçülen ${w.deg}`);
        const l = play(w, ramp(20, -45, 0.4), pose);
        assert.equal(l.at(-1), -1, '45° sol = tam kilit');
      });
    }
  }
}

test('direksiyon: ölü bölge ve tam kilit (40°)', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.4));
  w.center();
  assert.equal(play(w, hold(2.5, 0.4)).at(-1), 0, '2.5° sayılmaz');
  assert.ok(play(w, hold(40, 0.4)).at(-1) > 0.995, '40° = tam sağ');
  assert.equal(play(w, hold(65, 0.3)).at(-1), 1, 'fazlası 1 ile sınırlı');
  const v10 = play(w, hold(10, 0.4)).at(-1);
  assert.ok(v10 > 0.08 && v10 < 0.25, `10° küçük: ${v10}`);
});

test('direksiyon: tepki hızlı (100 ms içinde)', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.4));
  w.center();
  const r = play(w, hold(30, 0.3));
  assert.ok(r[5] > 0.5, `6. örnekte (100 ms) ${r[5]}`);
});

test('direksiyon: merkez sonradan alınabilir (eğik tutuş)', () => {
  const w = new SteerWheel();
  play(w, hold(-15, 0.4));
  w.center();
  assert.ok(Math.abs(play(w, hold(-15, 0.3)).at(-1)) < 0.01);
  assert.ok(play(w, hold(5, 0.4)).at(-1) > 0.3, '−15°ten +5°e = 20° sağ');
});

test('direksiyon: ekranı yatırıp dikleştirmek (yalnız ileri-geri) direksiyonu oynatmaz', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.4), { recline: 20 });
  w.center();
  let mx = 0;
  for (let r = 20; r <= 85; r += 2) mx = Math.max(mx, Math.abs(play(w, hold(0, 0.05), { recline: r }).at(-1)));
  assert.ok(mx < 0.01, `en çok ${mx}`);
});

test('direksiyon: el titremesi (gürültü) değeri oynatmaz', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.4), { noise: 0.4 });
  w.center();
  const r = play(w, hold(0, 2), { noise: 0.4 });
  assert.ok(Math.max(...r.map(Math.abs)) < 0.05, `düz tutarken: ${Math.max(...r.map(Math.abs))}`);
});

test('direksiyon: dikten yana geçince ya da ters yana çevrilince kendiliğinden ortalanır', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5), { top: 'up' });
  assert.ok(w.upright && !w.landscape);
  w.center();
  play(w, hold(0, 1), { top: 'left' });
  assert.ok(w.landscape);
  assert.ok(Math.abs(w.value) < 0.05, `yeni tutuş düz: ${w.value}`);
  assert.ok(play(w, hold(20, 0.4), { top: 'left' }).at(-1) > 0.3, 'sonra sağa çevirmek sağ');
  const n = w.autoCentered;
  play(w, hold(0, 0.4), { top: 'right' });
  assert.ok(w.autoCentered > n);
  assert.ok(Math.abs(w.value) < 0.05);
  assert.ok(play(w, hold(20, 0.4), { top: 'right' }).at(-1) > 0.3);
  const k = w.autoCentered;
  play(w, hold(60, 1), { top: 'right' });
  assert.equal(w.autoCentered, k, 'sert direksiyon (60°) yeniden ortalamaz');
});

test('direksiyon: dik kilitli ekranda kumanda dönüşü (üst solda → 90°, sağda → −90°), iOS ve Android', () => {
  for (const ios of [false, true]) {
    const a = new SteerWheel(); play(a, hold(0, 0.2), { top: 'left', ios, recline: 35 });
    assert.equal(a.uiRot, 90);
    const b = new SteerWheel(); play(b, hold(0, 0.2), { top: 'right', ios, recline: 35 });
    assert.equal(b.uiRot, -90);
  }
});

test('direksiyon: hassasiyet tam kilit açısını değiştirir', () => {
  const w = new SteerWheel();
  w.setSensitivity(1); assert.equal(w.full, 25);
  w.setSensitivity(0); assert.equal(w.full, 55);
  w.setSensitivity(0.5); assert.equal(w.full, 40);
});

test('direksiyon (yarışta kilitli): çok sert çevirmek (85°, 110°) uyarı çıkarmaz, merkezi bozmaz', () => {
  for (const ios of [false, true]) {
    for (const recline of [10, 60]) {
      const w = new SteerWheel();
      const pose = { top: 'left', ios, recline };
      play(w, hold(0, 0.5), pose);
      w.center(); w.lock(true);
      const rot = w.uiRot;
      for (const deg of [85, -85, 110, -110, 70]) {
        const r = play(w, hold(deg, 1.5), pose);
        assert.equal(r.at(-1), Math.sign(deg), `${deg}° tam kilit (${ios}, ${recline}): ${r.at(-1)}`);
        assert.ok(!w.heldUpright, `${deg}°: "yan çevir" uyarısı çıkmamalı`);
        assert.equal(w.uiRot, rot, `${deg}°: kumanda dönmemeli`);
        assert.ok(Math.abs(play(w, hold(0, 0.4), pose).at(-1)) < 0.02, `${deg}° sonrası düz = 0`);
        assert.ok(play(w, hold(20, 0.4), pose).at(-1) > 0.3, `${deg}° sonrası 20° sağ`);
      }
      assert.equal(w.autoCentered, 0);
    }
  }
});

test('direksiyon (yarışta kilitli): geri sayımda dik tutuluyorsa yana çevirince bir kez ortalanır', () => {
  const w = new SteerWheel();
  play(w, hold(0, 1), { top: 'up' });
  w.center(); w.lock(true);
  play(w, hold(0, 0.6), { top: 'right' });
  assert.ok(Math.abs(w.value) < 0.05, `yan tutuş düz: ${w.value}`);
  assert.equal(w.uiRot, -90);
  assert.ok(play(w, hold(20, 0.4), { top: 'right' }).at(-1) > 0.3);
  assert.equal(play(w, hold(100, 1.5), { top: 'right' }).at(-1), 1);
  assert.ok(Math.abs(play(w, hold(0, 0.4), { top: 'right' }).at(-1)) < 0.02);
});

test('direksiyon (yarışta kilitli): Ortala düğmesi ters yana çevrilmiş tutuşu yeniden okur', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5), { top: 'left' });
  w.center(); w.lock(true);
  play(w, hold(0, 0.5), { top: 'right' });
  w.recenter();
  play(w, hold(0, 0.3), { top: 'right' });
  assert.ok(Math.abs(w.value) < 0.02);
  assert.equal(w.uiRot, -90);
  assert.ok(play(w, hold(20, 0.4), { top: 'right' }).at(-1) > 0.3);
});
