// iPad tarafı: boks maçının / antrenmanının ağ mesajları, sesleri ve HUD'u.
import { BoxingGame } from '../games/boxing/game.js';
import { PadTraining, TRAIN_T } from '../games/boxing/training.js';
import { BoxingRenderer } from '../games/boxing/render.js';
import { PUNCH_NAMES, POSE_NAMES, HP, KD_COUNT } from '../games/boxing/constants.js';
import { sfx } from '../core/audio.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * boxers: [{ name, color, hand, phones, human, cids: [cid...] }]
 * training: true -> pad antrenmanı (tek boksör)
 */
export function createBoxing(canvas, { boxers, rounds, difficulty, training }) {
  const game = training
    ? new PadTraining({ boxer: boxers[0], duration: TRAIN_T })
    : new BoxingGame({ boxers, rounds, difficulty });
  game.training = !!training;
  const renderer = new BoxingRenderer(canvas, game);
  return { game, renderer };
}

/** Bir boksörün bütün telefonları */
const phonesOf = (b, ctx) => (b.cids || []).map((c) => ctx.member(c)).filter(Boolean);

/**
 * ctx: { send(member, msg), member(cid), showCall(big, small, ms), showPrompt(text), alive(), rematch(), backToLobby(), calState(cid) }
 */
export function wireBoxing(game, renderer, ctx) {
  const hud = $('#boxHud');
  hud.classList.remove('hidden');
  const toBoxer = (b, msg) => { for (const m of phonesOf(b, ctx)) ctx.send(m, msg); };

  if (game.training) return wireTraining(game, renderer, ctx, toBoxer);

  const boxers = game.boxers;
  const state = (b) => {
    const o = game.opp(b);
    return { t: 'bxstate', phase: game.phase, round: game.round, rounds: game.rounds, hp: Math.round(b.hp), ophp: Math.round(o.hp), op: o.name, kd: b.kd };
  };
  const sendState = () => { for (const b of boxers) toBoxer(b, state(b)); };
  ctx.sendStateTo = (cid) => { const b = boxers.find((x) => (x.cids || []).includes(cid)); if (b) ctx.send(ctx.member(cid), state(b)); };

  // kalibrasyonu olmayan telefonlar varsa ilk "GARD AL" bekler
  const gate = () => {
    for (const b of boxers) {
      const need = b.human && phonesOf(b, ctx).some((m) => ctx.calState(m.cid) !== 'ok');
      game.holdForCalibration(b.idx, need);
    }
  };
  gate();
  ctx.onCal = () => { gate(); renderHud(true); };

  game.on('phase', (e) => {
    sendState();
    if (e.phase === 'intro') {
      ctx.showCall(`${game.round}. RAUNT`, 'Gard al!', 1800);
      for (const b of boxers) toBoxer(b, { t: 'bxguard' });
    }
    if (e.phase === 'fight') { sfx.bell(1); ctx.showCall('BOKS!', '', 800); }
  });
  game.on('break', (e) => {
    sfx.bell(3);
    ctx.showCall(`${e.round}. raunt bitti`, `Ara · ${e.next}. raunt geliyor`, 2200);
    for (const b of boxers) toBoxer(b, { t: 'bxbreak', round: e.round, next: e.next });
  });
  game.on('punch', (a) => { renderer.onPunch(a); sfx.whoosh(); });
  game.on('impact', (a) => {
    renderer.onImpact(a);
    const att = boxers[a.from], def = boxers[a.to];
    if (a.result === 'hit') {
      if (a.body) sfx.thud(); else sfx.hit(Math.min(1, 0.4 + a.dmg / 14));
      if (a.counter) renderer.popup('KARŞI!', '#fde047', a.to);
      else if (a.dmg >= 10) renderer.popup(`${PUNCH_NAMES[a.type]}!`, '#fb923c', a.to);
      if (a.dmg >= 12) sfx.cheer(0.7);
    } else if (a.result === 'block') { sfx.thud(); renderer.popup('BLOK', '#93c5fd', a.to); }
    else { renderer.popup('SIYRILDI', '#bef264', a.to); }
    toBoxer(att, { t: 'bxres', type: a.type, result: a.result, dmg: a.dmg, counter: a.counter, body: a.body });
    toBoxer(def, { t: 'bxhit', type: a.type, result: a.result, dmg: a.dmg, body: a.body, hp: Math.round(def.hp) });
    if (a.dmg >= 4) sendState();
  });
  game.on('knockdown', (e) => {
    sfx.crash(1); sfx.cheer(1.6);
    const b = boxers[e.idx];
    ctx.showCall('YERE DÜŞTÜ!', e.tko ? 'Üçüncü düşüş: TKO' : b.human ? `${b.name}: kalkmak için yumruk at!` : '', 1800);
    for (const x of boxers) toBoxer(x, { t: 'bxdown', you: x === b, need: e.need || 0, have: 0, n: 0, tko: !!e.tko });
  });
  game.on('count', (e) => {
    sfx.blip(e.n < 9);
    ctx.showCall(String(e.n), boxers[e.idx].human ? `Kalk! ${e.have}/${e.need}` : '', 900);
    for (const x of boxers) toBoxer(x, { t: 'bxdown', you: x.idx === e.idx, need: e.need, have: e.have, n: e.n });
  });
  game.on('getup_try', (e) => { toBoxer(boxers[e.idx], { t: 'bxdown', you: true, need: e.need, have: e.have, n: boxers[e.idx].getUp ? boxers[e.idx].getUp.count : 0 }); });
  game.on('getup', (e) => { sfx.cheer(1.2); ctx.showCall('KALKTI!', `${boxers[e.idx].name} devam ediyor`, 1400); });
  game.on('over', (r) => {
    sfx.bell(3); sfx.cheer(2);
    setTimeout(() => sfx.fanfare(), 1000);
    ctx.showPrompt('');
    const w = r.winner != null ? boxers[r.winner] : null;
    for (const b of boxers) toBoxer(b, { t: 'over', won: w === b, winner: w ? w.name : 'Berabere' });
    // sonuç kartı, kazananın sevinci ve yerdeki boksör görüldükten sonra açılır
    setTimeout(() => showOver(game, r, ctx), r.reason === 'decision' ? 2200 : 3400);
  });

  // HUD
  let lastHud = '';
  function renderHud(force = false) {
    const t = Math.ceil(game.roundT);
    const waiting = game.phase === 'intro' && game.waitCal.size && !game.calSkipped;
    const sig = [game.phase, game.round, t, ...boxers.map((b) => Math.round(b.hp) + b.pose + b.kd), waiting].join('|');
    if (!force && sig === lastHud) return;
    lastHud = sig;
    const bar = (b, side) => `<div class="bx-side ${side}">
        <div class="bx-name"><i style="background:${b.color}"></i>${esc(b.name)}${b.phones === 2 ? ' <small>🥊🥊</small>' : ''}<span class="bx-kd">${'★'.repeat(b.kd)}</span></div>
        <div class="bx-bar"><i style="width:${(b.hp / HP) * 100}%;background:${b.hp < 30 ? '#ef4444' : b.hp < 60 ? '#f59e0b' : '#22c55e'}"></i></div>
        <div class="bx-pose">${POSE_NAMES[b.pose] || ''}</div>
      </div>`;
    const mid = `<div class="bx-mid"><b>${game.phase === 'break' ? 'ARA' : `${game.round}/${game.rounds}`}</b><span>${game.phase === 'break' ? '' : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`}</span></div>`;
    const who = waiting ? boxers.filter((b) => game.waitCal.has(b.idx)).map((b) => esc(b.name)).join(', ') : '';
    hud.innerHTML = `<div class="bx-top">${bar(boxers[0], 'l')}${mid}${bar(boxers[1], 'r')}</div>`
      + (waiting ? `<div class="bx-wait card"><b>⏳ Kalibrasyon bekleniyor</b><span>${who}: telefonda kalibrasyonu tamamla. Maç herkes hazır olunca başlar.</span><button class="btn" type="button" data-skipcal>Beklemeden başla</button></div>` : '');
    if (waiting) ctx.showPrompt(''); else if (game.phase === 'break' && game.waitCal.size) ctx.showPrompt('Kalibrasyon bekleniyor… (en fazla 60 sn)');
    else ctx.showPrompt('');
  }
  hud.onclick = (e) => { if (e.target.closest('[data-skipcal]')) { game.skipCalibration(); renderHud(true); } };
  const tick = () => {
    if (ctx.alive && !ctx.alive()) return;
    renderHud();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  renderHud(true);
  sendState();
  return {};
}

function wireTraining(game, renderer, ctx, toBoxer) {
  const b = game.boxer;
  const hud = $('#boxHud');
  ctx.sendStateTo = (cid) => ctx.send(ctx.member(cid), { t: 'bxstate', phase: game.phase === 'run' ? 'fight' : game.phase, training: true, score: game.score });
  game.on('phase', () => { sfx.bell(1); ctx.showCall('BAŞLA!', '', 800); toBoxer(b, { t: 'bxstate', phase: 'fight', training: true, score: 0 }); });
  game.on('cue', (c) => {
    renderer.onCue(c);
    sfx.blip(true);
    toBoxer(b, { t: 'bxcue', key: c.key, text: c.text, kind: c.kind });
  });
  game.on('result', (r) => {
    renderer.onTrainResult(r);
    if (r.ok) { sfx.hit(0.8); if (r.streak >= 5 && r.streak % 5 === 0) sfx.cheer(0.8); } else sfx.groan();
    const got = r.got == null ? null : (PUNCH_NAMES[r.got] || (r.got === 'body' ? 'Gövdeye' : POSE_NAMES[r.got]) || r.got);
    toBoxer(b, { t: 'bxtres', ok: r.ok, pts: r.pts, score: r.score, streak: r.streak, got, late: r.why === 'late', early: r.why === 'early', react: r.react != null ? Math.round(r.react * 1000) : null });
  });
  game.on('over', (r) => {
    sfx.fanfare();
    toBoxer(b, { t: 'over', won: true, winner: b.name, score: r.score });
    showTrainOver(game, r, ctx);
  });
  const gate = () => game.holdForCalibration(0, (b.cids || []).some((c) => ctx.member(c) && ctx.calState(c) !== 'ok'));
  gate();
  ctx.onCal = gate;
  const tick = () => {
    if (ctx.alive && !ctx.alive()) return;
    const t = Math.ceil(game.left);
    hud.innerHTML = `<div class="bx-top train"><div class="bx-side l"><div class="bx-name"><i style="background:${b.color}"></i>${esc(b.name)} · Pad antrenmanı</div>
      <div class="bx-pose">Seri ${game.streak} · En iyi ${game.best}</div></div>
      <div class="bx-mid"><b>${game.score}</b><span>${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}</span></div>
      <div class="bx-side r"><div class="bx-pose">Duruşun: ${POSE_NAMES[b.pose] || ''}</div></div></div>`;
    ctx.showPrompt(game.phase === 'intro' && game.waitCal.size ? `${b.name}: telefonda kalibrasyonu tamamla` : '');
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  ctx.showCall('PAD ANTRENMANI', 'Ekrandaki komutu yap', 2400);
  return {};
}

/** Telefon mesajları. idx: boksör, hand: telefonun eli, age: tahmini gecikme (sn) */
export function boxingMessage(game, idx, msg, { hand, age }) {
  switch (msg.t) {
    case 'bxpunch': {
      const type = msg.type;
      let power = +msg.power || 0.6;
      if (msg.ok === false) power *= 0.6; // tanınmayan hareket: zayıf
      return game.punch(idx, { type, power, hand, body: !!msg.body }, age);
    }
    case 'bxpose': game.setPose(idx, String(msg.pose), age, hand); break;
  }
  return null;
}

function showOver(game, r, ctx) {
  const ov = $('#overlay');
  const w = r.winner != null ? game.boxers[r.winner] : null;
  const how = { ko: 'NAKAVT', tko: 'TEKNİK NAKAVT', decision: 'Hakem kararı (en çok hasar)' }[r.reason];
  const st = r.stats;
  const row = (label, f) => `<tr><td>${f(st[0])}</td><th>${label}</th><td>${f(st[1])}</td></tr>`;
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">🥊</div>
    <h2>${w ? `${esc(w.name)} kazandı!` : 'Berabere!'}</h2>
    <div class="muted">${how} · ${r.round}. raunt</div>
    <table class="bx-stats">
      <tr><td><b>${esc(st[0].name)}</b></td><th></th><td><b>${esc(st[1].name)}</b></td></tr>
      ${row('Verilen hasar', (s) => Math.round(s.dmg))}
      ${row('İsabet / atılan', (s) => `${s.landed}/${s.thrown}`)}
      ${row('Blok + sıyrılma', (s) => s.defended)}
      ${row('En sert yumruk', (s) => Math.round(s.best))}
      ${row('Düşme', (s) => s.kd)}
    </table>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="rematchBtn">↻ Rövanş</button>
      <button class="btn" id="lobbyBtn">Lobiye dön</button>
    </div>
  </div>`;
  ov.classList.remove('hidden');
  $('#rematchBtn').onclick = () => ctx.rematch();
  $('#lobbyBtn').onclick = () => ctx.backToLobby();
}

function showTrainOver(game, r, ctx) {
  const ov = $('#overlay');
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">🎯</div>
    <h2>${r.score} puan</h2>
    <div class="stats">
      <div class="stat"><b>${r.ok}/${r.total}</b>Doğru</div>
      <div class="stat"><b>${r.best}</b>En uzun seri</div>
      <div class="stat"><b>${r.avgReact != null ? Math.round(r.avgReact * 1000) + ' ms' : '—'}</b>Ort. tepki</div>
    </div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="rematchBtn">↻ Tekrar</button>
      <button class="btn" id="lobbyBtn">Lobiye dön</button>
    </div>
  </div>`;
  ov.classList.remove('hidden');
  $('#rematchBtn').onclick = () => ctx.rematch();
  $('#lobbyBtn').onclick = () => ctx.backToLobby();
  void game;
}

export { KD_COUNT };
