// Yarış: pist, ideal rota, araba fiziği, tur sayımı, nitro, CPU. node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Track } from '../js/games/racing/track.js';
import { buildRacingLine, lineColorClass } from '../js/games/racing/racingline.js';
import { CAR, makeCar, stepCar, worldVel } from '../js/games/racing/car.js';
import { RaceGame, RACE } from '../js/games/racing/game.js';
import { MAPS } from '../js/games/racing/maps.js';

const cpu = (n) => Array.from({ length: n }, (_, i) => ({ name: 'C' + i, color: '#fff', human: false }));
function run(g, maxT, until) { let t = 0; while (t < maxT && !until()) { g.update(1 / 60); t += 1 / 60; } return t; }

test('pist: kare pistin uzunluğu, izdüşüm ve sağ normal', () => {
  const tr = new Track([[0, 0], [100, 0], [100, 100], [0, 100]], 12);
  assert.ok(tr.length > 300 && tr.length < 450, `uzunluk ${tr.length}`);
  const p = tr.point(10, 3);
  const pr = tr.project(p.x, p.z);
  assert.ok(Math.abs(pr.s - 10) < 1.2 && Math.abs(pr.lat - 3) < 0.3, JSON.stringify(pr));
  assert.ok(Math.abs(tr.deltaS(tr.length - 5, 5) - 10) < 1e-6, 'çizgiden geçerken fark sarılır');
});

test('haritalar: kendini kesmeyen, ~1 dk turlu pistler', () => {
  for (const m of MAPS) {
    const tr = new Track(m.points, m.width);
    let md = Infinity;
    for (let i = 0; i < tr.n; i += 3) for (let j = i + 80; j < tr.n - 80 + i && j < tr.n; j += 3) md = Math.min(md, Math.hypot(tr.x[i] - tr.x[j], tr.z[i] - tr.z[j]));
    assert.ok(md > m.width * 2, `${m.id}: yol kendine ${md.toFixed(0)} m yaklaşıyor`);
    const line = buildRacingLine(tr);
    let T = 0; for (let i = 0; i < tr.n; i++) T += tr.ds / line.v[i];
    assert.ok(T > 40 && T < 80, `${m.id}: ideal tur ${T.toFixed(1)} sn`);
  }
});

test('ideal rota: yol içinde kalır, virajda hedef hız düşer', () => {
  const m = MAPS[0];
  const tr = new Track(m.points, m.width);
  const line = buildRacingLine(tr);
  let maxLat = 0, slowAtTight = true;
  for (let i = 0; i < tr.n; i++) {
    maxLat = Math.max(maxLat, Math.abs(line.lat[i]));
    if (Math.abs(line.k[i]) > 0.02 && line.v[i] > 25) slowAtTight = false;
  }
  assert.ok(maxLat <= tr.half - 1.9);
  assert.ok(slowAtTight, 'sıkı virajda (R<50 m) hedef < 90 km/s');
  const vmax = Math.max(...line.v), vmin = Math.min(...line.v);
  assert.ok(vmax > 45 && vmin < 25, `${vmin}..${vmax}`);
  assert.equal(lineColorClass(0.9), 'green');
  assert.equal(lineColorClass(1.1), 'yellow');
  assert.equal(lineColorClass(1.3), 'red');
});

test('araba: 0-100 km/s ~4-8 sn, en yüksek hız ~200-250, 100→0 fren 35-60 m', () => {
  const c = makeCar(0, 0, 0);
  let t = 0;
  while (c.vx < 100 / 3.6 && t < 20) { stepCar(c, { gas: 1 }, 1 / 120); t += 1 / 120; }
  assert.ok(t > 4 && t < 8, `0-100: ${t.toFixed(1)} sn`);
  for (let i = 0; i < 120 * 60; i++) stepCar(c, { gas: 1 }, 1 / 120);
  const top = c.vx * 3.6;
  assert.ok(top > 200 && top < 250, `son hız ${top.toFixed(0)}`);
  const b = makeCar(0, 0, 0); b.vx = 100 / 3.6;
  const x0 = b.x;
  while (b.vx > 0.3) stepCar(b, { brake: 1 }, 1 / 120);
  assert.ok(b.x - x0 > 35 && b.x - x0 < 60, `fren mesafesi ${(b.x - x0).toFixed(1)} m`);
});

test('araba: virajda tam fren savrulmaz (ABS + ESC gibi), araba yine döner', () => {
  // kullanıcı: "frene basıldığında hemen kayıyor" (2026-12-10). Eski kodda 0.15 direksiyonda 38°, 0.35'te 49° kayma.
  for (const steer of [0.15, 0.35, -0.35, 0.6]) {
    const c = makeCar(0, 0, 0); c.vx = 150 / 3.6;
    for (let i = 0; i < 120; i++) stepCar(c, { steer, gas: 1 }, 1 / 120);
    const h0 = c.h;
    let mx = 0;
    for (let i = 0; i < 240; i++) { stepCar(c, { steer, brake: 1 }, 1 / 120); mx = Math.max(mx, c.slip); }
    assert.ok(mx * 180 / Math.PI < 6, `direksiyon ${steer}: en büyük kayma ${(mx * 180 / Math.PI).toFixed(1)}°`);
    assert.ok(Math.sign(c.h - h0) === Math.sign(steer) && Math.abs(c.h - h0) > 0.15, `frende de döner: ${(c.h - h0).toFixed(2)} rad`);
  }
});

test('araba: sağa direksiyon sağa (+z) döndürür; nitro hızlandırır', () => {
  const c = makeCar(0, 0, 0); c.vx = 20;
  for (let i = 0; i < 120; i++) stepCar(c, { steer: 1, gas: 0.5 }, 1 / 120);
  assert.ok(c.h > 0.3 && c.z > 1, `h ${c.h} z ${c.z}`);
  const a = makeCar(0, 0, 0), n = makeCar(0, 0, 0); a.vx = n.vx = 30;
  for (let i = 0; i < 240; i++) { stepCar(a, { gas: 1 }, 1 / 120); stepCar(n, { gas: 1, nitro: true }, 1 / 120); }
  assert.ok(n.vx > a.vx + 3, `nitro ${n.vx} vs ${a.vx}`);
});

test('araba: yüksek hızda tam direksiyonda bile savrulup dönmez (yardım)', () => {
  const c = makeCar(0, 0, 0); c.vx = 50;
  let maxSlip = 0;
  for (let i = 0; i < 240; i++) { stepCar(c, { steer: 1, brake: i < 60 ? 1 : 0 }, 1 / 120); maxSlip = Math.max(maxSlip, c.slip); }
  assert.ok(maxSlip < 0.5, `gövde kayma ${maxSlip.toFixed(2)} rad`);
  assert.ok(c.vx > 10);
});

test('yarış: geri sayımda araba kıpırdamaz, sonra BAŞLA', () => {
  const g = new RaceGame({ players: [{ name: 'A', human: true }, ...cpu(1)], laps: 1, seed: 1 });
  const ev = [];
  g.on('countdown', (e) => ev.push(e.n)); g.on('go', () => ev.push('go'));
  const x0 = g.cars[0].car.x;
  g.setInput(0, { s: 0, g: 1 });
  run(g, 3, () => false);
  assert.equal(g.cars[0].car.x, x0);
  run(g, 1, () => false);
  assert.deepEqual(ev, [3, 2, 1, 'go']);
});

test('yarış: tur sayımı — geri gidip yeniden geçmek turu iki kez saymaz', () => {
  const g = new RaceGame({ players: cpu(1), laps: 3, seed: 1 });
  const c = g.cars[0];
  g.phase = 'race';
  const T = g.track;
  const place = (s) => { const p = T.point(s, 0); c.car.x = p.x; c.car.z = p.z; c.car.h = p.heading; c.car.vx = 0; };
  // ızgaradan ilk geçiş turu başlatır (sayılmaz); bir tur sürmüş gibi yap ve çizgiyi ileri geç
  place(T.length - 8); g.driveCar(c, 0);
  c.dist = T.length - 8;
  let laps = 0; g.on('lap', () => laps++);
  for (const s of [T.length - 6, T.length - 2, 3, 6]) { place(s); g.driveCar(c, 0); }
  assert.equal(c.lap, 1); assert.equal(laps, 1);
  // geri dön, tekrar geç
  for (const s of [3, T.length - 3, T.length - 6, T.length - 2, 2, 6]) { place(s); g.driveCar(c, 0); }
  assert.equal(c.lap, 1, 'aynı tur ikinci kez sayılmadı');
});

test('yarış: nitro kutusu çubuğu doldurur, kutu kaybolur ve geri gelir; hız şeridi itiş verir', () => {
  const g = new RaceGame({ players: cpu(1), laps: 1, seed: 1 });
  g.phase = 'race';
  const c = g.cars[0];
  c.nitro = 0;
  const p = g.pickups[0];
  c.car.x = p.x; c.car.z = p.z; c.hint = g.track.project(p.x, p.z).i; c.s = g.track.project(p.x, p.z).s;
  let picked = 0; g.on('pickup', () => picked++);
  g.driveCar(c, 1 / 120);
  assert.equal(picked, 1);
  assert.ok(Math.abs(c.nitro - RACE.NITRO_PICK) < 1e-9);
  assert.equal(p.active, false);
  for (let i = 0; i < RACE.RESPAWN * 120 + 5; i++) g.step(1 / 120);
  assert.equal(p.active, true);
  // şerit
  const pad = g.pads[0];
  const pr = g.track.project(pad.x, pad.z);
  c.car.x = pad.x; c.car.z = pad.z; c.car.h = pad.heading; c.hint = pr.i; c.s = pr.s; c.onPad = false;
  let boost = 0; g.on('boost', () => boost++);
  g.driveCar(c, 1 / 120);
  assert.equal(boost, 1);
  assert.ok(c.padT > 1);
});

test('yarış: duvara çarpmak hızı düşürür ve arabayı yolda tutar', () => {
  const g = new RaceGame({ players: [{ name: 'A', human: true }], laps: 1, seed: 1 });
  g.phase = 'race';
  const c = g.cars[0];
  const p = g.track.point(100, 0);
  c.car.x = p.x; c.car.z = p.z; c.car.h = p.heading + 0.6; c.car.vx = 40; // sağ duvara doğru
  c.hint = g.track.project(p.x, p.z).i; c.s = 100;
  let hit = 0; g.on('wall', () => hit++);
  for (let i = 0; i < 120; i++) { g.setInput(0, { s: 0, g: 1 }); g.driveCar(c, 1 / 120); g.time += 1 / 120; }
  assert.ok(hit >= 1);
  assert.ok(Math.abs(c.lat) <= g.track.half);
  const [wx, wz] = worldVel(c.car);
  assert.ok(Math.hypot(wx, wz) < 40);
});

test('yarış: 6 CPU 3 turu bitirir, sıralama bitiş sürelerine göre', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const g = new RaceGame({ players: cpu(6), laps: 3, difficulty, seed: 7 });
    let over = null; g.on('over', (e) => { over = e; });
    run(g, 400, () => over);
    assert.ok(over, `${difficulty}: yarış bitti`);
    const fin = over.results.filter((r) => r.finished);
    assert.equal(fin.length, 6, `${difficulty}: herkes bitirdi`);
    for (let i = 1; i < fin.length; i++) assert.ok(fin[i].time >= fin[i - 1].time);
    assert.deepEqual(over.results.map((r) => r.place), [1, 2, 3, 4, 5, 6]);
  }
});

test('yarış: zor CPU kolaydan hızlı; insan bitirince yarış biter', () => {
  const best = (d) => {
    const g = new RaceGame({ players: cpu(1), laps: 1, difficulty: d, seed: 3 });
    let over = null; g.on('over', (e) => { over = e; });
    run(g, 200, () => over);
    return over.results[0].time;
  };
  assert.ok(best('hard') < best('easy') - 3);
  // insanı CPU sürücüsüyle sür: insan bitirince birkaç sn sonra biter
  const g = new RaceGame({ players: [{ name: 'İnsan', human: true }, ...cpu(5)], laps: 1, difficulty: 'easy', seed: 3 });
  let over = null; g.on('over', (e) => { over = e; });
  const h = g.cars[0];
  let t = 0;
  while (!over && t < 200) {
    const inp = g.aiInput(h, 1.1);
    g.setInput(0, { s: inp.steer, g: inp.gas > 0.5 ? 1 : 0, b: inp.brake > 0 ? 1 : 0, n: inp.nitro });
    g.update(1 / 60); t += 1 / 60;
  }
  assert.ok(over && h.finished);
  assert.ok(over.results.some((r) => !r.finished), 'diğerleri bitirmeden sonuç geldi');
});

test('yarış: telefondan komut gelmezse araba gazı bırakır', () => {
  const g = new RaceGame({ players: [{ name: 'A', human: true }], laps: 1, seed: 1 });
  run(g, RACE.COUNTDOWN + 0.1, () => false);
  g.setInput(0, { s: 0, g: 1 });
  run(g, 1, () => false);
  const v1 = g.cars[0].car.vx;
  run(g, 4, () => false); // komut yok
  assert.ok(g.cars[0].car.vx < v1, 'yavaşladı');
});

test('yayın kamerası: bina görüşü kesiyorsa başka açıya kaçar', async () => {
  const { segHitsBox, pickTvSpot } = await import('../js/games/racing/camclear.js');
  const box = { x: 20, z: 0, w: 10, d: 10, h: 50, rot: 0.3 };
  assert.ok(segHitsBox([0, 1, 0], [40, 32, 0], box), 'binanın içinden');
  assert.ok(!segHitsBox([0, 1, 0], [40, 200, 0], box, 0), 'üstünden geçer');
  assert.ok(!segHitsBox([0, 1, 0], [0, 32, 40], box), 'yanından');
  // asıl açı (+x yönü) kapalı → başka açı ya da yükseklik, seçilen konum açık
  const pick = pickTvSpot([0, 1, 0], 0, 40, { dA: 0, y: 32 }, [box]);
  assert.ok(!pick.baseOpen && (pick.dA !== 0 || pick.y > 32));
  const p = [Math.cos(pick.dA) * 40, pick.y, Math.sin(pick.dA) * 40];
  assert.ok(!segHitsBox([0, 1, 0], p, box), 'seçilen yer açık');
  assert.equal(pickTvSpot([0, 1, 0], Math.PI, 40, { dA: 0, y: 32 }, [box]).dA, 0, 'açıksa asıl açı');
});
