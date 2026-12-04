// iPad: masa tenisi maçını kurar, olayları HUD'a / seslere / telefon mesajlarına çevirir.
import { sfx } from '../core/audio.js';
import { PingPongGame } from '../games/pingpong/game.js';
import { PingPongRenderer } from '../games/pingpong/render.js';
import { FORMATS } from '../games/pingpong/constants.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SPIN_TR = { top: 'Topspin', back: 'Kesme', flat: 'Düz', smash: 'Smaç' };

export function createPingPong(canvas, opts) {
  const game = new PingPongGame(opts);
  const renderer = new PingPongRenderer(canvas, game);
  return { game, renderer };
}

/** Telefondan gelen `ttswing` → oyun */
export function pingpongMessage(game, idx, msg, age) {
  if (msg.t === 'ttpose') {
    const q = Array.isArray(msg.q) ? msg.q.slice(0, 4).map(Number) : null;
    game.setPaddle(idx, q, msg.g === 'fh' || msg.g === 'bh' ? msg.g : null);
    return;
  }
  if (msg.t !== 'ttswing') return;
  const num = (v, lo, hi) => (v == null || !Number.isFinite(+v) ? null : Math.max(lo, Math.min(hi, +v)));
  game.swing(idx, {
    power: +msg.power || 0.6, spin: msg.spin, face: num(msg.face, -90, 90),
    stroke: msg.stroke, aim: num(msg.aim, -1, 1),
  }, age);
}

export function faceText(f) {
  if (!f) return '';
  const a = (x) => `${Math.abs(x)}° ${x >= 0 ? 'açık' : 'kapalı'}`;
  const v = f.verdict === 'ok' ? '✓' : f.verdict === 'open' ? '↑ çok açık' : '↓ çok kapalı';
  return `Raket ${a(f.face)} · ideal ${a(f.ideal)} ${v}`;
}

/**
 * ctx: {send, memberOf, showCall, showPrompt, alive, rematch, backToLobby, format, mode}
 */
export function wirePingPong(g, R, ctx) {
  const { send, memberOf, showCall, showPrompt } = ctx;
  const renderScore = (sc = g.snapshot()) => renderPPScore(g, sc, ctx);

  g.on('hit', (e) => {
    sfx.hit(0.35 + (e.power || 0.5) * 0.4);
    const p = g.players[e.player];
    if (e.serve) {
      const el = $('#speed');
      el.innerHTML = `Servis: <span>${e.kmh}</span> km/s · ${SPIN_TR[e.spin] || ''}`;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 1800);
    }
    send(memberOf(p), { t: 'result', r: 'hit', q: e.quality, kmh: e.kmh, spin: e.spin, face: e.face || null });
  });
  g.on('bounce', (e) => { if (!e.quiet) sfx.bounce(Math.min(1, e.impact / 4) * 0.6); });
  g.on('net', () => sfx.net());
  g.on('floor', () => sfx.bounce(0.15));
  g.on('toss', () => showPrompt(''));
  g.on('swing', (e) => {
    const p = g.players[e.player];
    if (e.result === 'hit') {
      if (e.smash) R.popup('SMAÇ!', '#fde047', p.x, 1.9, p.z, 1);
      else if (p.human && e.face && e.face.verdict !== 'ok') R.popup(e.face.verdict === 'open' ? 'Raket açık!' : 'Raket kapalı!', '#fca5a5', p.x, 1.85, p.z, 0.8);
      else if (p.human && e.quality > 0.85) R.popup('MÜKEMMEL!', '#bef264', p.x, 1.9, p.z, 0.9);
      if (p.human && e.rel != null) {
        const ms = Math.round(e.rel * 1000);
        send(memberOf(p), { t: 'timing', ms, q: e.quality });
        if (g.training) R.popup(Math.abs(ms) <= 20 ? 'tam zamanında' : `${Math.abs(ms)} ms ${ms < 0 ? 'erken' : 'geç'}`, '#e2e8f0', p.x, 1.7, p.z, 0.65);
      }
      if (g.training) renderScore();
      return;
    }
    sfx.whoosh();
    if (e.result === 'wrongside' && p.human) R.popup(e.need === 'bh' ? 'Backhand gerekiyordu!' : 'Forehand gerekiyordu!', '#fca5a5', p.x, 1.85, p.z, 0.8);
    send(memberOf(p), { t: 'result', r: e.result, need: e.need });
  });
  g.on('cue', (e) => send(memberOf(g.players[e.player]), { t: 'cue', on: e.on, eta: e.eta, side: e.side }));
  g.on('serve_ready', (e) => {
    const s = g.players[e.server];
    renderScore();
    showPrompt(s.human ? `${s.name} servis atıyor — bir salla (top atılır), top düşerken tekrar salla!` : '');
    for (const p of g.players) send(memberOf(p), { t: 'serve', you: p === s, server: s.name, sport: 'pingpong' });
  });
  g.on('call', (e) => showCall(e.text, '', e.short ? 700 : 1300));
  g.on('train_point', (e) => {
    showCall(e.streak ? `Seri: ${e.streak}` : 'Tekrar!', e.streak >= e.best && e.streak > 2 ? 'Yeni rekor!' : `En iyi: ${e.best}`, 1100);
    if (e.streak >= 5) sfx.cheer(0.6);
    renderScore();
    for (const p of g.players) send(memberOf(p), { t: 'point', won: e.streak > 0, text: `Seri: ${e.streak}`, call: `En iyi: ${e.best}` });
  });
  g.on('point', (e) => {
    showPrompt('');
    const big = e.res.gameWon ? e.res.call : e.reasonText;
    showCall(big, e.res.gameWon ? '' : e.res.call, 1700);
    sfx.cheer(e.rally >= 6 ? 1.1 : 0.6);
    renderScore(e.score);
    for (const p of g.players) send(memberOf(p), { t: 'point', won: p.team === e.team, text: e.reasonText, call: e.res.call });
  });
  g.on('match_over', (e) => {
    sfx.fanfare();
    sfx.cheer(1.6);
    showPrompt('');
    renderScore(e.score);
    showOver(g, e, ctx);
    for (const p of g.players) send(memberOf(p), { t: 'over', won: p.team === e.team, winner: e.name });
  });
  // kalibrasyonsuz insan oyuncu varsa maç başlamadan bekler (telefon kalibrasyonu kendisi açar)
  const wait = $('#ppWait');
  ctx.onCal = () => {
    if (!ctx.alive()) return;
    const need = g.players.filter((p) => p.human && p.cid && ctx.calState(p.cid) !== 'ok');
    const waiting = g.phase === 'intro' && need.length > 0 && !g.skipCal;
    g.hold = waiting;
    wait.classList.toggle('hidden', !waiting);
    if (waiting) {
      wait.innerHTML = `<b>⏳ Kalibrasyon bekleniyor</b><span>${need.map((p) => esc(p.name)).join(', ')}: telefondaki 15 sn'lik kalibrasyonu yap (3 forehand + 3 backhand).</span><button class="btn" type="button" data-skipcal>Beklemeden başla</button>`;
    }
  };
  wait.onclick = (e) => {
    if (!e.target.closest('[data-skipcal]')) return;
    g.skipCal = true;
    // kalibrasyonu yarıda bırakan telefonlar oyuna dönsün (sonra ⚙️ / lobiden yapılabilir)
    for (const p of g.players) if (p.human && p.cid && ctx.calState(p.cid) !== 'ok') send(memberOf(p), { t: 'ttcalskip' });
    ctx.onCal();
  };
  ctx.onCal();
  renderScore();
  showIntro(g);
}

export function renderPPScore(g, sc, ctx) {
  const el = $('#scoreboard');
  if (g.training) {
    el.innerHTML = `<div class="sb-row" style="grid-template-columns:1fr auto"><span class="nm">🎯 Seri</span><span class="p" style="padding:2px 10px">${g.streak}</span></div>
      <div class="sb-row" style="grid-template-columns:1fr auto"><span class="nm">🏅 En iyi</span><span class="g">${g.bestStreak}</span></div>
      <div class="sb-foot">Antrenman · top karakterine gelince salla</div>`;
    return;
  }
  const rows = [0, 1].map((t) => {
    const dots = g.teams[t].map((p) => `<i style="background:${p.color}"></i>`).join('');
    return `<div class="sb-row ${sc.serverTeam === t ? 'serving' : ''}">
      <span class="srv"></span><span class="nm">${dots}${esc(sc.names[t])}</span>
      <span class="g">${sc.games[t]}</span><span class="p">${sc.points[t]}</span></div>`;
  }).join('');
  const f = FORMATS[ctx.format] || FORMATS.p11;
  el.innerHTML = rows + `<div class="sb-foot">🏓 ${f.label} · ${g.doubles ? 'Çiftler' : 'Tekler'}${sc.deuce ? ' · eşitlik bölgesi' : ''}</div>`;
}

function showIntro(g) {
  const el = $('#introVs');
  const side = (t) => g.teams[t].map((p) => `<span style="color:${p.color}">${esc(p.name)}</span>`).join('<br>');
  el.innerHTML = `<div style="text-align:right">${side(0)}</div><div class="vs">VS</div><div>${side(1)}</div>`;
  el.style.opacity = 1;
  sfx.whistle();
  setTimeout(() => { el.style.opacity = 0; }, 1800);
}

function showOver(g, e, ctx) {
  const ov = $('#overlay');
  const multi = (FORMATS[ctx.format] || FORMATS.p11).gamesToWin > 1;
  ov.innerHTML = `<div class="card panel">
    <div class="trophy">🏆</div>
    <h2>${esc(e.name)} kazandı!</h2>
    <div class="muted">${multi ? `Oyunlar ${e.score.games[0]} – ${e.score.games[1]}` : 'Masa tenisi'}</div>
    <div class="stats">
      <div class="stat"><b>${e.stats.longestRally}</b>En uzun ralli</div>
      <div class="stat"><b>${e.stats.aces[0]} – ${e.stats.aces[1]}</b>Servis sayısı</div>
    </div>
    <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
      <button class="btn primary" id="rematchBtn">↻ Rövanş</button>
      <button class="btn" id="lobbyBtn">Lobiye dön</button>
    </div>
  </div>`;
  ov.classList.remove('hidden');
  $('#rematchBtn').onclick = () => ctx.rematch();
  $('#lobbyBtn').onclick = () => ctx.backToLobby();
}
