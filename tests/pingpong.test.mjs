// Masa tenisi: skor, fizik, kurallar, raket açısı, CPU. node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PPScore } from '../js/games/pingpong/scoring.js';
import { PingPongGame, PP, tilt } from '../js/games/pingpong/game.js';
import { makeBall, predict, solveShot, solveServe, stepBall } from '../js/games/pingpong/ball.js';
import { TABLE_H, HALF_L, HALF_W, NET_H, idealFace } from '../js/games/pingpong/constants.js';

/** Tohumlu rastgelelik (seyrek kalan test olmasın) */
function seeded(seed, fn) {
  const orig = Math.random;
  let s = seed >>> 0;
  Math.random = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  try { return fn(); } finally { Math.random = orig; }
}

/* ---------------------------------------------------------------- skor */

test('skor: 11 sayı, 2 fark; servis her 2 sayıda, 10-10 sonrası her sayıda değişir', () => {
  const s = new PPScore('p11', ['A', 'B'], [7, 8]);
  const seq = [];
  for (let i = 0; i < 6; i++) { seq.push(s.serverIndex()); s.award(i % 2); }
  assert.deepEqual(seq, [7, 7, 8, 8, 7, 7]);
  while (s.points[0] < 10) s.award(0);
  while (s.points[1] < 10) s.award(1);
  assert.ok(s.deuce);
  const a = s.serverIndex(); s.award(0);
  const b = s.serverIndex(); s.award(1);
  const c = s.serverIndex();
  assert.notEqual(a, b); assert.notEqual(b, c);
  assert.equal(s.award(0).gameWon, false, '11-10 bitmez');
  const r = s.award(0);
  assert.ok(r.gameWon && r.matchWon);
  assert.equal(s.winner, 0);
});

test('skor: 6 sayılık maç ve 3 oyundan 2; her oyunda ilk servis el değiştirir', () => {
  const s6 = new PPScore('p6', ['A', 'B'], [0, 1]);
  for (let i = 0; i < 5; i++) s6.award(1);
  assert.ok(s6.award(1).matchWon);
  const s = new PPScore('bo3', ['A', 'B'], [0, 1]);
  const first = s.serverIndex();
  for (let i = 0; i < 11; i++) s.award(0);
  assert.deepEqual(s.games, [1, 0]);
  assert.deepEqual(s.points, [0, 0]);
  assert.notEqual(s.serverIndex(), first);
  for (let i = 0; i < 10; i++) s.award(0);
  assert.ok(s.award(0).matchWon);
});

test('skor: çiftlerde servis dönüşü A1→B1, B1→A2, A2→B2, B2→A1', () => {
  const s = new PPScore('p11', ['A', 'B'], [0, 2, 1, 3]); // A1=0, B1=2, A2=1, B2=3
  const pairs = [];
  for (let i = 0; i < 8; i += 2) { pairs.push([s.serverIndex(), s.receiverIndex()]); s.award(0); s.award(1); }
  assert.deepEqual(pairs, [[0, 2], [2, 1], [1, 3], [3, 0]]);
});

/* ---------------------------------------------------------------- fizik */

test('fizik: topspin daha kısa düşer ve sekince hızlanır, kesme uzun süzülür ve yavaşlar', () => {
  const from = { x: 0, y: TABLE_H + 0.3, z: 1.6 };
  const fly = (s) => {
    const p = predict({ ...makeBall(), ...from, vx: 0, vy: 1.4, vz: -6, s }, 2);
    const tb = p.events.filter((e) => e.type === 'table');
    const i = p.path.findIndex((q) => q.tb === 1);
    const after = p.path[i + 3];
    const before = p.path[i - 3];
    return { z: tb[0].z, vAfter: Math.abs(after.z - p.path[i + 2].z), vBefore: Math.abs(before.z - p.path[i - 4].z) };
  };
  const top = fly(0.9), back = fly(-0.9), flat = fly(0);
  assert.ok(top.z > flat.z && flat.z > back.z, `iniş: top ${top.z.toFixed(2)} düz ${flat.z.toFixed(2)} kesme ${back.z.toFixed(2)}`);
  assert.ok(top.vAfter / top.vBefore > back.vAfter / back.vBefore, 'sekmede topspin kesmeden daha az hız kaybeder');
});

test('fizik: solveShot hedefe indirir ve fileyi aşar (her falso ve hızda)', () => {
  const from = { x: 0.3, y: TABLE_H + 0.25, z: 1.9 };
  for (const [h, s] of [[3.5, -0.7], [5, 0], [8, 0.8], [12, 0.2]]) {
    const v = solveShot(from, -0.4, -0.9, h, s, 0.03);
    const p = predict({ ...makeBall(), ...from, ...v, s });
    const first = p.events.find((e) => e.type === 'table');
    assert.ok(first, `h=${h} s=${s}: masaya düşmeli`);
    assert.ok(Math.abs(first.z + 0.9) < 0.06 && Math.abs(first.x + 0.4) < 0.06, `h=${h} s=${s}: hedef (−0.4, −0.9), iniş (${first.x.toFixed(2)}, ${first.z.toFixed(2)})`);
    assert.ok(!p.events.some((e) => e.type === 'net' && e.t < first.t), 'fileye değmemeli');
  }
});

test('fizik: servis önce kendi yarı sahaya, sonra rakip yarı sahaya seker', () => {
  const from = { x: 0.2, y: TABLE_H + 0.2, z: HALF_L + 0.12 };
  for (const s of [-0.7, 0, 0.6]) {
    for (const tz of [-0.5, -1.15]) {
      const v = solveServe(from, 0.12, HALF_L - 0.28, -0.3, tz, s);
      const p = predict({ ...makeBall(), ...from, ...v, s });
      const tb = p.events.filter((e) => e.type === 'table');
      assert.ok(tb.length >= 2, `s=${s}: iki sekme olmalı`);
      assert.equal(tb[0].side, 0, 'ilk sekme kendi tarafında');
      assert.equal(tb[1].side, 1, 'ikinci sekme rakip tarafta');
      assert.ok(Math.abs(Math.abs(tb[1].z) - Math.abs(tz)) < 0.15, `s=${s} tz=${tz}: ikinci sekme ${tb[1].z.toFixed(2)}`);
    }
  }
});

test('fizik: fileye çarpan top durur, masanın dışına giden top yere düşer', () => {
  const b = { ...makeBall(), x: 0, y: TABLE_H + 0.08, z: 0.5, vx: 0, vy: 0, vz: -6, s: 0 };
  const ev = [];
  for (let i = 0; i < 240 && !b.dead; i++) stepBall(b, 1 / 240, ev);
  assert.ok(ev.some((e) => e.type === 'net' && !e.cord));
  assert.ok(b.z > 0, 'top kendi tarafında kalır');
  const o = predict({ ...makeBall(), x: 0, y: TABLE_H + 0.3, z: 1.6, vx: 0, vy: 1, vz: -12, s: 0 });
  assert.ok(o.events.some((e) => e.type === 'floor') && !o.events.some((e) => e.type === 'table'));
});

test('tilt: hız büyüklüğü korunur, açı değişir', () => {
  const v = { vx: 1, vy: 1, vz: -6 };
  const t = tilt(v, 10);
  assert.ok(Math.abs(Math.hypot(t.vx, t.vy, t.vz) - Math.hypot(v.vx, v.vy, v.vz)) < 1e-9);
  assert.ok(t.vy > v.vy);
});

/* --------------------------------------------------------------- motor */

function cpuPlayers(mode) {
  const n = mode === '2v2' ? 2 : 1;
  const ps = [];
  for (const t of [0, 1]) for (let i = 0; i < n; i++) ps.push({ name: `T${t}${i}`, color: '#fff', hand: i ? 'L' : 'R', human: false, team: t, slot: i });
  return ps;
}

for (const [mode, fmt] of [['1v1', 'p11'], ['2v2', 'p11'], ['1v1', 'bo3'], ['1v1', 'p6']]) {
  test(`motor: CPU vs CPU ${mode} ${fmt} maçı tamamlanır, ralliler gerçekçi`, () => seeded(7 + fmt.length, () => {
    const g = new PingPongGame({ mode, players: cpuPlayers(mode), format: fmt, difficulty: 'normal' });
    let over = null; const rallies = [];
    g.on('match_over', (e) => { over = e; });
    g.on('point', (e) => rallies.push(e.rally));
    for (let t = 0; t < 1500 && !over; t += 1 / 60) g.update(1 / 60);
    assert.ok(over, 'maç bitmeli');
    const avg = rallies.reduce((a, b) => a + b, 0) / rallies.length;
    assert.ok(avg > 2.5, `ortalama ralli ${avg.toFixed(1)} vuruş`);
  }));
}

test('motor: çiftlerde oyuncular sırayla vurur', () => seeded(3, () => {
  const g = new PingPongGame({ mode: '2v2', players: cpuPlayers('2v2'), format: 'p11' });
  const hitters = [];
  let bad = 0;
  g.on('hit', (e) => { hitters.push(e.player); });
  g.on('point', () => {
    for (let i = 2; i < hitters.length; i++) if (hitters[i] === hitters[i - 2]) bad++;
    hitters.length = 0;
  });
  for (let t = 0; t < 120; t += 1 / 60) g.update(1 / 60);
  assert.equal(bad, 0, 'aynı takımdan aynı oyuncu üst üste vurmamalı');
}));

/** İnsan (takım 0) vs CPU. Topun insana gelmesini bekle. */
function humanGame(opts = {}) {
  const players = [
    { name: 'İnsan', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'CPU', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  const g = new PingPongGame({ mode: '1v1', players, format: 'p11', difficulty: 'hard', ...opts });
  g.players[1].speed = 20; // CPU her topa yetişsin
  return g;
}
function waitForPlan(g, limit = 20) {
  const h = g.players[0];
  for (let t = 0; t < limit; t += 1 / 120) {
    if (g.phase === 'serve_ready' && g.server === h) g.swing(0, { power: 0.5 }, 0);
    if (g.phase === 'toss' && g.server === h && g.time - g.tossT >= PP.TOSS_IDEAL) g.swing(0, { power: 0.5, spin: 'flat', face: 0 }, 0);
    g.update(1 / 120);
    if (h.plan && g.phase === 'rally' && h.plan.t - g.time > 0.05) return h.plan;
  }
  return null;
}
/** Planlı topa tam zamanında vur ve topun ilk düştüğü yeri döndür */
function hitAndSee(g, params) {
  const h = g.players[0];
  const plan = h.plan;
  while (g.time < plan.t - 0.03) g.update(1 / 240);
  g.swing(0, { ...params, face: typeof params.face === 'function' ? params.face(g.ball.s) : params.face }, 0);
  let landing = null, net = false, point = null, hit = null;
  g.on('hit', (e) => { if (e.player === 0) hit = e; });
  g.on('landing', (e) => { if (!landing) landing = e; });
  g.on('net', (e) => { if (!e.cord) net = true; });
  g.on('point', (e) => { point = e; });
  for (let t = 0; t < 2 && !point && !(landing && landing.in && hit); t += 1 / 240) g.update(1 / 240);
  return { landing, net, point, hit };
}

test('motor: zamanında ve doğru açıyla vurulan top rakip yarı sahaya düşer', () => seeded(11, () => {
  let ok = 0;
  for (let i = 0; i < 12; i++) {
    const g = humanGame();
    assert.ok(waitForPlan(g), 'top insana gelmeli');
    for (const spin of ['top']) {
      const own = 0.45 + 0.5 * 0.6;
      const r = hitAndSee(g, { power: 0.6, spin, face: (sIn) => idealFace(sIn, own) });
      if (r.hit && r.landing && r.landing.in && r.landing.z < 0) ok++;
    }
  }
  assert.ok(ok >= 11, `12 vuruştan ${ok} içeride`);
}));

test('motor: raket çok açık → top uzun gider, çok kapalı → fileye takılır', () => seeded(5, () => {
  const out = { open: 0, closed: 0 };
  for (let i = 0; i < 8; i++) {
    for (const [k, off] of [['open', 45], ['closed', -45]]) {
      const g = humanGame({ face: 'normal' });
      assert.ok(waitForPlan(g));
      const r = hitAndSee(g, { power: 0.6, spin: 'flat', face: (sIn) => idealFace(sIn, 0.08) + off });
      assert.ok(r.hit, 'vuruş olmalı');
      assert.equal(r.hit.face.verdict, k);
      if (k === 'open' && r.point && r.point.team === 1 && (r.point.reason === 'out')) out.open++;
      if (k === 'closed' && r.point && r.point.team === 1 && (r.point.reason === 'net' || r.point.reason === 'own')) out.closed++;
    }
  }
  assert.ok(out.open >= 7, `açık yüz dışarı: ${out.open}/8`);
  assert.ok(out.closed >= 7, `kapalı yüz file: ${out.closed}/8`);
}));

test('motor: tolerans içindeki açı sonucu değiştirmez (kolay seviyede ±25°)', () => seeded(9, () => {
  const g = humanGame({ face: 'easy' });
  const fe = g.faceEffect(20, 0, 0);
  assert.equal(fe.verdict, 'ok');
  assert.equal(fe.delta, 0);
  const g2 = humanGame({ face: 'hard' });
  assert.equal(g2.faceEffect(20, 0, 0).verdict, 'open');
  // gerçek kural: topspin gelen topa kapalı yüz, kesme gelen topa açık yüz gerekir
  assert.ok(idealFace(1, 0) < 0 && idealFace(-1, 0) > 0);
}));

test('motor: rastgele sürekli sallayan oyuncu sayı kazanamaz', () => seeded(13, () => {
  const g = humanGame();
  let won = 0, lost = 0;
  g.on('point', (e) => { if (e.team === 0) won++; else lost++; });
  for (let t = 0; t < 120; t += 1 / 60) {
    if (Math.round(t * 60) % 6 === 0) g.swing(0, { power: 0.8, spin: 'top', face: 0 }, 0);
    g.update(1 / 60);
  }
  assert.ok(lost > 5);
  assert.ok(won <= 1, `rastgele sallayan ${won} sayı aldı`);
}));

test('motor: gecikmeli gelen vuruş (180 ms) geri sarılarak işlenir', () => seeded(17, () => {
  const g = humanGame();
  assert.ok(waitForPlan(g));
  const h = g.players[0];
  const plan = h.plan;
  while (g.time < plan.t + 0.15) g.update(1 / 240);
  let hit = null;
  g.on('hit', (e) => { if (e.player === 0) hit = e; });
  g.swing(0, { power: 0.6, spin: 'flat', face: idealFace(0, 0.08) }, 0.18);
  assert.ok(hit, 'vuruş geri sarılarak yapılmalı');
}));

test('kural: servis doğrudan rakip tarafa düşerse hata', () => seeded(1, () => {
  const g = new PingPongGame({ players: cpuPlayers('1v1'), format: 'p11' });
  while (g.phase !== 'rally') g.update(1 / 60);
  const s = g.rally.lastTeam;
  let pt = null;
  g.on('point', (e) => { pt = e; });
  const sg = s === 0 ? 1 : -1;
  Object.assign(g.ball, { ...makeBall(), x: 0, y: TABLE_H + 0.3, z: sg * 1.5, vx: 0, vy: 2, vz: -sg * 6, s: 0 });
  for (const p of g.players) p.plan = null;
  for (let t = 0; t < 2 && !pt; t += 1 / 240) g.update(1 / 240);
  assert.ok(pt);
  assert.equal(pt.team, 1 - s);
  assert.equal(pt.reason, 'serve');
}));

test('kural: fileye değip doğru düşen servis tekrarlanır (let)', () => seeded(2, () => {
  const g = new PingPongGame({ players: cpuPlayers('1v1'), format: 'p11' });
  while (g.phase !== 'rally') g.update(1 / 60);
  let pt = null, call = null;
  g.on('point', (e) => { pt = e; });
  g.on('call', (e) => { call = e; });
  // ikinci sekme anında top fileye sürtmüş say
  g.ball.netTouch = true;
  g.onTable({ type: 'table', side: 1 - g.rally.lastTeam, x: 0, z: -0.5 * (g.rally.lastTeam === 0 ? 1 : -1), n: 2 });
  assert.equal(pt, null);
  assert.ok(call && /let/.test(call.text));
  assert.equal(g.score.pointNo, 0);
}));

test('antrenman: top makinesi sürekli top atar, seri sayılır', () => seeded(4, () => {
  const players = [
    { name: 'İnsan', color: '#fff', hand: 'R', human: true, team: 0, slot: 0 },
    { name: 'Makine', color: '#fff', hand: 'R', human: false, team: 1, slot: 0 },
  ];
  const g = new PingPongGame({ mode: '1v1', players, training: true });
  let best = 0, feeds = 0;
  g.on('train_point', (e) => { best = Math.max(best, e.streak); });
  g.on('hit', (e) => { if (e.player === 1) feeds++; });
  const h = g.players[0];
  for (let t = 0; t < 40; t += 1 / 240) {
    if (h.plan && !h.plan.burned && g.time >= h.plan.t - 0.02) g.swing(0, { power: 0.5, spin: 'top', face: idealFace(g.ball.s, 0.7) }, 0);
    g.update(1 / 240);
  }
  assert.ok(feeds > 10, `makine ${feeds} top attı`);
  assert.ok(best >= 3, `en iyi seri ${best}`);
}));

void HALF_W; void NET_H;

/* -------------------------------------------- tutuş ve nişan (2. tur) */

test('tutuş: ters tarafla sallamak ıska; doğru tarafla vurulur', () => seeded(31, () => {
  let wrong = 0, ok = 0;
  for (let i = 0; i < 10; i++) {
    const g = humanGame();
    assert.ok(waitForPlan(g));
    const h = g.players[0];
    const need = h.plan.side;
    if (need === 'sm') continue;
    const other = need === 'fh' ? 'bh' : 'fh';
    let res = null;
    g.on('swing', (e) => { if (e.player === 0) res = e; });
    while (g.time < h.plan.t - 0.03) g.update(1 / 240);
    g.swing(0, { power: 0.6, spin: 'flat', face: 0, stroke: other }, 0);
    if (res && res.result === 'wrongside' && res.need === need) wrong++;
    const g3 = humanGame();
    assert.ok(waitForPlan(g3));
    const r = hitAndSee(g3, { power: 0.6, spin: 'flat', face: (sIn) => idealFace(sIn, 0.08), stroke: g3.players[0].plan.side });
    if (r.hit) ok++;
  }
  assert.ok(wrong >= 9, `ters taraf ıska: ${wrong}`);
  assert.ok(ok >= 9, `doğru taraf vuruş: ${ok}`);
}));

test('tutuş: karakter telefondaki tutuşun tarafına yerleşir (yetişebildiğinde)', () => seeded(41, () => {
  const count = { fh: 0, bh: 0 };
  for (const grip of ['fh', 'bh']) {
    for (let i = 0; i < 12; i++) {
      const g = humanGame();
      g.setGrip(0, grip);
      if (waitForPlan(g) && g.players[0].plan.side === grip) count[grip]++;
    }
  }
  assert.ok(count.fh >= 9, `forehand tutuşta forehand'den: ${count.fh}/12`);
  assert.ok(count.bh >= 9, `backhand tutuşta backhand'den: ${count.bh}/12`);
}));

test('tutuş: top gelirken tutuşu değiştirince plan yeni tarafa geçer', () => seeded(43, () => {
  let switched = 0, tried = 0;
  for (let i = 0; i < 10; i++) {
    const g = humanGame();
    g.setGrip(0, 'fh');
    const plan = waitForPlan(g);
    if (!plan || plan.t - g.time < 0.3 || plan.side !== 'fh') continue;
    tried++;
    g.setGrip(0, 'bh');
    if (g.players[0].plan.side === 'bh') switched++;
  }
  assert.ok(tried >= 5);
  assert.ok(switched >= tried - 1, `${switched}/${tried}`);
}));

test('nişan: telefon sağa nişan alırsa top rakibin sağına (vuranın sağına), sola alırsa soluna düşer', () => seeded(47, () => {
  const xs = { r: [], l: [] };
  for (let i = 0; i < 8; i++) {
    for (const [k, aim] of [['r', 0.9], ['l', -0.9]]) {
      const g = humanGame();
      assert.ok(waitForPlan(g));
      const r = hitAndSee(g, { power: 0.6, spin: 'flat', face: (sIn) => idealFace(sIn, 0.08), aim });
      if (r.landing && r.landing.in) xs[k].push(r.landing.x);
    }
  }
  // takım 0 için sağ = +x
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  assert.ok(xs.r.length >= 6 && xs.l.length >= 6);
  assert.ok(avg(xs.r) > 0.3, `sağ ortalama x ${avg(xs.r).toFixed(2)}`);
  assert.ok(avg(xs.l) < -0.3, `sol ortalama x ${avg(xs.l).toFixed(2)}`);
}));
