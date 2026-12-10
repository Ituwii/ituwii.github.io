// Yarış direksiyonu: sentetik yerçekimi + jiroskop verisiyle. node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SteerWheel } from '../js/controller/steer.js';

const G = 9.81;
const DT = 1 / 60;
/**
 * Ekrana bakan kişiye göre saat yönünün tersine θ (°) döndürülmüş telefonun ivme değeri.
 * base: telefonun ilk tutuş açısı (90 = yatay-sol, -90 = yatay-sağ, 0 = dikey).
 * ios: tüm eksenler ters (eski iOS Safari). tilt: ekranın geriye yatıklığı (°).
 */
function grav(thetaDeg, { ios = false, tilt = 20 } = {}) {
  const t = thetaDeg * Math.PI / 180;
  const c = Math.cos(tilt * Math.PI / 180);
  const v = [G * c * Math.sin(t), G * c * Math.cos(t), G * Math.sin(tilt * Math.PI / 180)];
  return ios ? v.map((x) => -x) : v;
}

/** θ(t) yolunu oynatır; gyro: 'ok' | 'flip' | 'none' | 'wrongaxis' */
function play(w, path, { base = 90, ios = false, gyro = 'ok', noise = 0, rng = mulberry(1) } = {}) {
  let prev = path(0);
  const out = [];
  for (let i = 0; i < path.n; i++) {
    const th = path(i * DT);
    const rate = (th - prev) / DT; // °/s, saat yönünün tersi +
    prev = th;
    const n = () => (rng() - 0.5) * 2 * noise;
    const g = grav(base + th, { ios }).map((x) => x + n());
    const rz = gyro === 'none' ? null : gyro === 'flip' ? -rate : gyro === 'wrongaxis' ? 0.5 * Math.sin(i) : rate;
    out.push(w.onMotion(g, rz, DT));
  }
  return out;
}

function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const hold = (deg, sec = 1) => Object.assign(() => deg, { n: Math.round(sec / DT) });
const ramp = (from, to, sec) => Object.assign((t) => from + (to - from) * Math.min(1, t / sec), { n: Math.round((sec + 0.6) / DT) });

for (const base of [90, -90]) {
  for (const ios of [false, true]) {
    test(`direksiyon: ${base > 0 ? 'yatay-sol' : 'yatay-sağ'} tutuş, ${ios ? 'iOS (ters işaret)' : 'Android'} — saat yönü = sağ`, () => {
      const w = new SteerWheel();
      play(w, hold(0, 0.5), { base, ios });
      w.center();
      // saat yönünde 20° (ekrana bakana göre) = θ −20
      const r = play(w, ramp(0, -20, 0.4), { base, ios });
      assert.ok(r.at(-1) > 0.3 && r.at(-1) < 0.6, `20° sağ ≈ yarım: ${r.at(-1)}`);
      const l = play(w, ramp(-20, 45, 0.5), { base, ios });
      assert.equal(l.at(-1), -1, '45° sol = tam kilit');
    });
  }
}

test('direksiyon: ölü bölge ve tam kilit (40°)', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5));
  w.center();
  assert.equal(play(w, hold(-2.5, 0.6)).at(-1), 0, '2.5° sayılmaz');
  assert.ok(play(w, hold(-40, 0.8)).at(-1) > 0.995, '40° = tam sağ');
  assert.equal(play(w, hold(-70, 0.6)).at(-1), 1, 'fazlası 1 ile sınırlı');
  const v10 = play(w, hold(-10, 0.6)).at(-1);
  assert.ok(v10 > 0.08 && v10 < 0.25, `10° küçük: ${v10}`);
});

test('direksiyon: merkez sonradan alınabilir (eğik tutuş)', () => {
  const w = new SteerWheel();
  play(w, hold(15, 0.5));
  w.center();
  assert.ok(Math.abs(play(w, hold(15, 0.3)).at(-1)) < 0.01);
  assert.ok(play(w, hold(-5, 0.6)).at(-1) > 0.3, '15°ten −5°e = 20° sağ');
});

test('direksiyon: jiroskop gecikmeyi azaltır; ters işaretli jiroskop öğrenilir', () => {
  const lagFor = (gyro) => {
    const w = new SteerWheel();
    // önce birkaç hızlı sağ-sol (öğrenme)
    const wig = Object.assign((t) => 30 * Math.sin(t * 6), { n: 120 });
    play(w, wig, { gyro });
    play(w, hold(0, 0.6), { gyro });
    w.center();
    const r = play(w, ramp(0, -30, 0.15), { gyro });
    return { first: r.findIndex((v) => v > 0.5), w };
  };
  const ok = lagFor('ok'), flip = lagFor('flip'), none = lagFor('none'), bad = lagFor('wrongaxis');
  assert.equal(ok.w.gyroSign, 1);
  assert.equal(flip.w.gyroSign, -1);
  assert.ok(ok.first > 0 && ok.first <= none.first, `jiroskoplu daha erken: ${ok.first} vs ${none.first}`);
  assert.ok(flip.first > 0 && flip.first <= none.first + 1, `ters jiroskop da çalışır: ${flip.first}`);
  assert.ok(bad.first > 0, 'yanlış eksen bozmaz');
});

test('direksiyon: el titremesi (gürültü) değeri oynatmaz', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5), { noise: 0.4 });
  w.center();
  const r = play(w, hold(0, 2), { noise: 0.4 });
  assert.ok(Math.max(...r.map(Math.abs)) < 0.05, `düz tutarken: ${Math.max(...r.map(Math.abs))}`);
});

test('direksiyon: yere paralel tutulursa son değer korunur; yatay/dikey algısı', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5));
  w.center();
  play(w, hold(-25, 0.6));
  const before = w.value;
  w.onMotion([0.3, 0.2, 9.8], 0, DT);
  assert.ok(w.flat);
  assert.equal(w.value, before);
  assert.ok(w.landscape);
  const p = new SteerWheel();
  p.onMotion(grav(0), 0, DT);
  assert.equal(p.landscape, false, 'dikey tutuş');
});

test('direksiyon: hassasiyet tam kilit açısını değiştirir', () => {
  const w = new SteerWheel();
  w.setSensitivity(1); assert.equal(w.full, 25);
  w.setSensitivity(0); assert.equal(w.full, 55);
  w.setSensitivity(0.5); assert.equal(w.full, 40);
});

test('direksiyon: dikeyde ortalanıp sonra yan çevrilirse kendiliğinden yeniden ortalanır', () => {
  const w = new SteerWheel();
  play(w, hold(0, 0.5), { base: 0 }); // dikey tutuş
  w.center();
  play(w, hold(0, 1), { base: 90 }); // yan çevirdi
  assert.ok(w.autoCentered >= 1);
  assert.ok(Math.abs(w.value) < 0.05, `yeni tutuş düz: ${w.value}`);
  assert.ok(play(w, hold(-20, 0.6), { base: 90 }).at(-1) > 0.3, 'sonra sağa çevirmek sağ');
  // normal sert direksiyon (40-60°) yeniden ortalamaz
  const n = w.autoCentered;
  play(w, hold(-60, 1), { base: 90 });
  assert.equal(w.autoCentered, n);
});
