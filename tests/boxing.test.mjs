// Boks kuralları: savunma tablosu, gecikme telafisi, nakavt, raunt, CPU, antrenman.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BoxingGame, combinePose, defend } from '../js/games/boxing/game.js';
import { PadTraining } from '../js/games/boxing/training.js';
import { TRAVEL, RESOLVE_DELAY, INTRO_T, BREAK_T, HP } from '../js/games/boxing/constants.js';

const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const H = (name, extra = {}) => ({ name, color: '#f00', hand: 'R', phones: 1, human: true, cid: name, ...extra });
const C = (name) => ({ name, color: '#00f', hand: 'R', phones: 1, human: false, cid: null });

function fight(opts = {}) {
  const g = new BoxingGame({ boxers: [H('A'), H('B')], rng: seeded(3), ...opts });
  const ev = [];
  for (const e of ['impact', 'knockdown', 'count', 'getup', 'over', 'break', 'round', 'phase', 'punch']) g.on(e, (d) => ev.push({ e, ...d }));
  g.update(INTRO_T + 0.01);
  assert.equal(g.phase, 'fight');
  return { g, ev };
}
const run = (g, sec, dt = 1 / 60) => { for (let i = 0; i < sec / dt; i++) g.update(dt); };

test('savunma tablosu: taş-kağıt-makas', () => {
  assert.equal(defend('jab', false, 'high').result, 'block');
  assert.equal(defend('jab', false, 'left').result, 'dodge');
  assert.equal(defend('hook', false, 'right').result, 'dodge');
  assert.equal(defend('hook', false, 'high').result, 'hit'); // gardı kısmen aşar
  assert.ok(defend('hook', false, 'high').mult < 0.5);
  assert.equal(defend('upper', false, 'high').result, 'hit');
  assert.equal(defend('upper', false, 'left').result, 'hit');
  assert.equal(defend('upper', false, 'low').result, 'block');
  assert.equal(defend('jab', true, 'low').result, 'block');
  assert.equal(defend('jab', true, 'high').result, 'hit');
  assert.ok(defend('jab', false, 'down').mult > 1);
  // her saldırının bir savunması, her savunmanın bir zaafı var
  for (const t of ['jab', 'hook', 'upper']) assert.ok(['high', 'low', 'left'].some((p) => defend(t, false, p).mult < 0.5));
  for (const p of ['high', 'low', 'left']) assert.ok(['jab', 'hook', 'upper'].some((t) => defend(t, false, p).mult >= 1) || defend('jab', true, p).mult >= 0.8);
});

test('iki telefon: eller birleşir', () => {
  assert.deepEqual(combinePose('high', 'high'), { pose: 'high', half: false });
  assert.deepEqual(combinePose('high', 'open'), { pose: 'high', half: true });
  assert.equal(combinePose('left', 'high').pose, 'left');
  assert.equal(combinePose('low', 'low').pose, 'low');
  assert.ok(defend('jab', false, 'high', true).mult > defend('jab', false, 'high').mult, 'tek elle blok daha zayıf');
});

test('yumruk yol süresi sonunda savunanın o anki pozuna göre çözülür', () => {
  const { g, ev } = fight();
  g.setPose(1, 'open');
  g.punch(0, { type: 'jab', power: 1 });
  run(g, TRAVEL.jab * 0.5);
  g.setPose(1, 'high'); // yarı yolda gard aldı: blok
  run(g, TRAVEL.jab + RESOLVE_DELAY);
  const im = ev.filter((e) => e.e === 'impact');
  assert.equal(im.length, 1);
  assert.equal(im[0].result, 'block');
  assert.ok(g.boxers[1].hp > HP - 2);
});

test('gecikme telafisi: geç gelen poz mesajı gerçek zamanına yerleşir', () => {
  const { g, ev } = fight();
  g.setPose(1, 'open');
  g.punch(0, { type: 'hook', power: 1 });
  run(g, TRAVEL.hook + 0.03); // isabet anı geçti ama çözüm bekliyor
  g.setPose(1, 'left', 0.12); // 120 ms önce eğilmişti
  run(g, 0.2);
  const im = ev.find((e) => e.e === 'impact');
  assert.equal(im.result, 'dodge');
  assert.equal(g.boxers[1].hp, HP);
});

test('yumruk atarken açık kalınır; başarılı savunma karşı yumruk açar', () => {
  const { g, ev } = fight();
  g.setPose(1, 'high');
  g.punch(1, { type: 'jab', power: 0.6 }); // B yumruk atıyor -> açık
  g.punch(0, { type: 'jab', power: 1 });
  run(g, 0.5);
  const im = ev.filter((e) => e.e === 'impact' && e.from === 0);
  assert.equal(im[0].result, 'hit', 'yumruk atan gardlı sayılmaz');
  // karşı yumruk: A eğilip B'nin düzünü boşa çıkarır, hemen vurur
  ev.length = 0;
  run(g, 1);
  g.setPose(0, 'left'); g.setPose(1, 'open');
  g.punch(1, { type: 'jab', power: 0.8 });
  run(g, TRAVEL.jab + RESOLVE_DELAY + 0.02);
  assert.equal(ev.find((e) => e.e === 'impact').result, 'dodge');
  g.setPose(0, 'high');
  const a = g.punch(0, { type: 'hook', power: 1 });
  assert.equal(a.counter, true);
  run(g, 0.6);
  const hit = ev.filter((e) => e.e === 'impact' && e.from === 0).pop();
  assert.ok(hit.dmg > 10, `karşı kroşe güçlü: ${hit.dmg}`);
  assert.equal(hit.stun, true);
});

test('tek telefon: düzler iki el arasında sırayla, meşgul el beklenmez', () => {
  const { g } = fight();
  const a1 = g.punch(0, { type: 'jab' });
  const a2 = g.punch(0, { type: 'jab' });
  const a3 = g.punch(0, { type: 'jab' });
  assert.notEqual(a1.hand, a2.hand);
  assert.equal(a3.rejected, 'busy', 'iki el de meşgul: spam işe yaramaz');
});

test('iki telefon: her el kendi yumruğunu atar', () => {
  const g = new BoxingGame({ boxers: [H('A', { phones: 2 }), H('B')], rng: seeded(4) });
  g.update(INTRO_T + 0.01);
  const a = g.punch(0, { type: 'hook', hand: 'L' });
  const b = g.punch(0, { type: 'hook', hand: 'L' });
  const c = g.punch(0, { type: 'jab', hand: 'R' });
  assert.equal(a.hand, 'L');
  assert.equal(b.rejected, 'busy');
  assert.equal(c.hand, 'R');
});

test('nakavt: can biter, sayım başlar, yumrukla kalkılır', () => {
  const { g, ev } = fight();
  g.boxers[1].hp = 3;
  g.setPose(1, 'open');
  g.punch(0, { type: 'upper', power: 1 });
  run(g, 0.6);
  assert.equal(g.phase, 'knockdown');
  const need = ev.find((e) => e.e === 'knockdown').need;
  assert.equal(need, 6);
  for (let i = 0; i < need; i++) g.punch(1, { type: 'jab' });
  run(g, 4);
  assert.ok(ev.some((e) => e.e === 'getup'));
  run(g, 2);
  assert.equal(g.phase, 'fight');
  assert.equal(g.boxers[1].hp, 40);
});

test('nakavt: kalkamazsa 10 sayıda maç biter (KO); 3. düşüş TKO', () => {
  const { g, ev } = fight();
  g.boxers[1].hp = 1; g.setPose(1, 'open');
  g.punch(0, { type: 'jab', power: 1 });
  run(g, 12);
  const over = ev.find((e) => e.e === 'over');
  assert.equal(over.winner, 0);
  assert.equal(over.reason, 'ko');

  const f2 = fight();
  f2.g.boxers[1].kd = 2; f2.g.boxers[1].hp = 1; f2.g.setPose(1, 'open');
  f2.g.punch(0, { type: 'jab', power: 1 });
  run(f2.g, 1);
  assert.equal(f2.ev.find((e) => e.e === 'over').reason, 'tko');
});

test('raunt süresi biter, ara verilir, can artar; son rauntta karar', () => {
  const { g, ev } = fight({ rounds: 2, roundTime: 5 });
  g.setPose(1, 'open');
  g.punch(0, { type: 'hook', power: 1 });
  run(g, 5.2);
  assert.equal(g.phase, 'break');
  const hp = g.boxers[1].hp;
  assert.ok(hp >= HP - 0.001 || hp > 90);
  run(g, BREAK_T + INTRO_T + 0.2);
  assert.equal(g.round, 2);
  assert.equal(g.phase, 'fight');
  run(g, 5.2);
  const over = ev.find((e) => e.e === 'over');
  assert.equal(over.reason, 'decision');
  assert.equal(over.winner, 0);
});

test('raunt arası kalibrasyon için uzar (en fazla 60 sn)', () => {
  const { g } = fight({ rounds: 2, roundTime: 2 });
  run(g, 2.1);
  assert.equal(g.phase, 'break');
  g.holdForCalibration(1, true);
  run(g, BREAK_T + 5);
  assert.equal(g.phase, 'break', 'kalibrasyon bitene kadar bekler');
  g.holdForCalibration(1, false);
  run(g, 0.2);
  assert.equal(g.phase, 'intro');
});

test('ilk raunt kalibrasyonu olmayan oyuncuyu süre sınırı olmadan bekler; iPad atlayabilir', () => {
  const g = new BoxingGame({ boxers: [H('A'), H('B')], rng: seeded(9) });
  g.holdForCalibration(0, true);
  run(g, 20);
  assert.equal(g.phase, 'intro');
  g.holdForCalibration(0, false);
  run(g, INTRO_T + 0.1);
  assert.equal(g.phase, 'fight');
  const g2 = new BoxingGame({ boxers: [H('A'), H('B')], rng: seeded(9) });
  g2.holdForCalibration(1, true);
  run(g2, 200, 1 / 10);
  assert.equal(g2.phase, 'intro', 'kendiliğinden başlamaz (eskiden 90 sn sonra başlıyordu)');
  g2.skipCalibration();
  run(g2, INTRO_T + 0.2);
  assert.equal(g2.phase, 'fight');
});

test('CPU: savunur, saldırır ve maç bir şekilde biter', () => {
  for (const lv of ['easy', 'normal', 'hard']) {
    const g = new BoxingGame({ boxers: [C('X'), C('Y')], difficulty: lv, rng: seeded(lv.length + 7), roundTime: 60 });
    const ev = [];
    g.on('impact', (a) => ev.push(a));
    g.on('over', (r) => ev.push({ over: r }));
    run(g, 3 * 60 + 3 * 8 + 40, 1 / 30);
    const over = ev.find((e) => e.over);
    assert.ok(over, `${lv}: maç bitmeli`);
    const imp = ev.filter((e) => !e.over);
    assert.ok(imp.length > 20, `${lv}: yumruk atılmalı (${imp.length})`);
    assert.ok(imp.some((a) => a.result !== 'hit'), `${lv}: savunma da olmalı`);
  }
});

test('CPU zorluk: zor CPU daha çok savunur', () => {
  const rate = (lv) => {
    let def = 0, n = 0;
    for (let s = 1; s <= 6; s++) {
      const g = new BoxingGame({ boxers: [H('A'), C('Y')], difficulty: lv, rng: seeded(s * 11) });
      g.on('impact', (a) => { if (a.from === 0) { n++; if (a.result !== 'hit') def++; } });
      g.update(INTRO_T + 0.01);
      for (let i = 0; i < 25; i++) { g.punch(0, { type: ['jab', 'hook', 'upper'][i % 3], power: 0.8 }); run(g, 0.9, 1 / 30); }
    }
    return def / n;
  };
  const e = rate('easy'), h = rate('hard');
  assert.ok(h > e + 0.15, `kolay ${e.toFixed(2)} / zor ${h.toFixed(2)}`);
});

test('antrenman: doğru yumruk puan, yanlış sıfırlar; savunma komutu poza göre', () => {
  const tr = new PadTraining({ boxer: H('A'), duration: 20, rng: seeded(5) });
  const res = [];
  tr.on('result', (r) => res.push(r));
  let cue = null;
  tr.on('cue', (c) => { cue = c; });
  run(tr, 3.4);
  let n = 0;
  while (tr.phase === 'run' && n < 40) {
    if (cue && !cue.done) {
      n++;
      const good = n % 4 !== 0;
      if (cue.kind === 'attack') {
        const body = cue.key === 'body';
        const type = body ? 'jab' : cue.key;
        tr.punch(0, good ? { type, body, power: 1 } : { type: type === 'jab' ? 'hook' : 'jab', power: 1 });
      } else tr.setPose(0, good ? cue.need[0] : 'open');
    }
    run(tr, 1.3);
    tr.setPose(0, 'high');
  }
  run(tr, 3);
  assert.equal(tr.phase, 'over');
  assert.ok(res.filter((r) => r.ok).length >= 5);
  assert.ok(res.some((r) => !r.ok));
  assert.ok(tr.score > 0);
  assert.ok(res.filter((r) => !r.ok).every((r) => r.pts === 0));
});

test('antrenman kalibrasyonu olmayan telefonu bekler', () => {
  const tr = new PadTraining({ boxer: H('A'), duration: 20, rng: seeded(6) });
  tr.holdForCalibration(0, true);
  run(tr, 120, 1 / 10);
  assert.equal(tr.phase, 'intro');
  tr.holdForCalibration(0, false);
  run(tr, 3.2);
  assert.equal(tr.phase, 'run');
});

test('kalibrasyon resimleri: her adım için figür, sol el aynalanır', async () => {
  const { calFigure, CAL_STEP_IDS } = await import('../js/host/boxcal.js');
  const { CALIBRATION_STEPS } = await import('../js/controller/boxing.js').catch(() => ({ CALIBRATION_STEPS: null }));
  if (CALIBRATION_STEPS) assert.deepEqual(CAL_STEP_IDS, CALIBRATION_STEPS.map((s) => s.id), 'telefon ve iPad adımları aynı sırada');
  for (const id of CAL_STEP_IDS) {
    const r = calFigure(id, 'R'), l = calFigure(id, 'L');
    assert.match(r, /<svg[\s\S]*class="phone"/, id);
    if (['jab', 'hook', 'upper'].includes(id)) assert.notEqual(r, l, `${id}: sol el farklı çizilir`);
  }
});
