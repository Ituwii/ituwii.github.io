// iPad: yarışı kurar; olayları HUD'a, seslere ve telefon mesajlarına çevirir.
import { sfx } from '../core/audio.js';
import { RaceGame } from '../games/racing/game.js';
import { RaceRenderer } from '../games/racing/render.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmtTime = (t) => {
  if (t == null) return '—';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
};
const ORD = (n) => `${n}.`;

export function createRacing(canvas, opts) {
  const game = new RaceGame(opts);
  // ekranı bölen oyuncular: telefonu olanlar (en fazla 4); hiç yoksa ilk araba izlenir
  let viewers = game.cars.filter((c) => c.cid).map((c) => c.idx).slice(0, 4);
  if (!viewers.length) viewers = [0];
  const renderer = new RaceRenderer(canvas, game, { viewers });
  return { game, renderer };
}

/** Telefondan gelen `rcin` → oyun */
export function racingMessage(game, idx, msg) {
  if (msg.t !== 'rcin') return;
  game.setInput(idx, { s: Number.isFinite(+msg.s) ? +msg.s : 0, g: msg.g ? 1 : 0, b: msg.b ? 1 : 0, n: !!msg.n });
}

/**
 * ctx: {send, memberOf, showCall, alive, rematch, backToLobby}
 * Döner: { stop() }
 */
export function wireRacing(g, R, ctx) {
  const { send, showCall, alive } = ctx;
  const memberOfCar = (c) => (c.cid ? ctx.memberOf({ cid: c.cid }) : null);
  const tell = (c, msg) => { const m = memberOfCar(c); if (m) send(m, msg); };
  const hud = $('#raceHud');
  hud.classList.remove('hidden');
  hud.classList.toggle('solo', R.viewers.length === 1);
  hud.classList.toggle('quad', R.viewers.length > 2);
  const views = R.viewers;
  const rects = R.viewRects();
  hud.innerHTML = views.map((ci, k) => {
    const r = rects[k];
    const c = g.cars[ci];
    return `<div class="rc-view" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%">
      <div class="rc-tl"><b class="rc-pos" id="rcPos${k}">1/6</b><span class="rc-name" style="--c:${c.color}">${esc(c.name)}</span><span class="rc-lap" id="rcLap${k}">Tur 1/${g.laps}</span></div>
      <div class="rc-tr"><span id="rcTime${k}">0:00.00</span><small id="rcBest${k}">En iyi —</small></div>
      <div class="rc-msg" id="rcMsg${k}"></div>
      <div class="rc-br"><b id="rcKmh${k}">0</b><small>km/s</small><i class="rc-gear" id="rcGear${k}">1</i></div>
      <div class="rc-nitro"><span>NİTRO</span><div class="bar"><i id="rcNitro${k}"></i></div></div>
    </div>`;
  }).join('') + `<svg class="rc-map" id="rcMap" viewBox="0 0 100 100"></svg><div class="rc-board" id="rcBoard"></div>`;

  // mini harita
  const T = g.track;
  let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
  for (let i = 0; i < T.n; i++) { minx = Math.min(minx, T.x[i]); maxx = Math.max(maxx, T.x[i]); minz = Math.min(minz, T.z[i]); maxz = Math.max(maxz, T.z[i]); }
  const sc = 88 / Math.max(maxx - minx, maxz - minz);
  const ox = 50 - (minx + maxx) / 2 * sc, oz = 50 - (minz + maxz) / 2 * sc;
  // haritayı arabanın ilk yönü yukarı bakacak şekilde değil, kuşbakışı (x sağ, z aşağı) çiziyoruz
  const mp = (x, z) => [(x * sc + ox).toFixed(1), (z * sc + oz).toFixed(1)];
  let d = '';
  for (let i = 0; i < T.n; i += 6) { const [a, b] = mp(T.x[i], T.z[i]); d += `${i ? 'L' : 'M'}${a} ${b}`; }
  const [sx, sz] = mp(T.x[0], T.z[0]);
  $('#rcMap').innerHTML = `<path d="${d}Z" class="road"/><circle cx="${sx}" cy="${sz}" r="2.2" class="start"/>`
    + g.cars.map((c) => `<circle r="${c.cid ? 3 : 2.2}" id="rcDot${c.idx}" fill="${c.color}" stroke="#fff" stroke-width="${c.cid ? 1 : 0.5}"/>`).join('');

  const msgTimers = [];
  const viewMsg = (ci, text, cls = '', ms = 1800) => {
    const k = views.indexOf(ci);
    if (k < 0) return;
    const el = $('#rcMsg' + k);
    if (!el) return;
    el.textContent = text;
    el.className = 'rc-msg show ' + cls;
    clearTimeout(msgTimers[k]);
    if (ms) msgTimers[k] = setTimeout(() => { el.className = 'rc-msg'; }, ms);
  };

  g.on('countdown', (e) => {
    sfx.beep(false);
    showCall(String(e.n), '', 900);
    for (const c of g.cars) tell(c, { t: 'rcev', k: 'cd', n: e.n });
  });
  g.on('go', () => {
    sfx.beep(true);
    showCall('BAŞLA!', '', 900);
    for (const c of g.cars) tell(c, { t: 'rcev', k: 'go' });
  });
  g.on('lap', (e) => {
    const c = g.cars[e.idx];
    if (views.includes(e.idx)) sfx.blip(true);
    viewMsg(e.idx, `${e.final ? 'SON TUR!' : `Tur ${e.lap}/${e.laps}`} · ${fmtTime(e.time)}${e.best ? ' ⭐' : ''}`, e.best ? 'best' : '', 2600);
    tell(c, { t: 'rcev', k: 'lap', lap: e.lap, laps: e.laps, time: e.time, best: e.best, final: e.final });
  });
  g.on('pickup', (e) => {
    if (views.includes(e.idx)) sfx.pickup();
    viewMsg(e.idx, '+ NİTRO', 'nitro', 900);
    tell(g.cars[e.idx], { t: 'rcev', k: 'pick', nitro: e.nitro });
  });
  g.on('boost', (e) => {
    if (views.includes(e.idx)) sfx.boost();
    tell(g.cars[e.idx], { t: 'rcev', k: 'boost' });
  });
  g.on('wall', (e) => {
    if (views.includes(e.idx)) sfx.scrape(Math.min(1, e.impact / 12));
    tell(g.cars[e.idx], { t: 'rcev', k: 'hit', v: Math.min(1, e.impact / 12) });
  });
  g.on('bump', (e) => {
    if (views.includes(e.a) || views.includes(e.b)) sfx.scrape(Math.min(1, e.impact / 10));
    for (const i of [e.a, e.b]) tell(g.cars[i], { t: 'rcev', k: 'hit', v: Math.min(1, e.impact / 10) });
  });
  g.on('wrongway', (e) => {
    const k = views.indexOf(e.idx);
    if (k >= 0) { const el = $('#rcMsg' + k); if (e.on) viewMsg(e.idx, '⚠️ TERS YÖN', 'wrong', 0); else if (el.classList.contains('wrong')) el.className = 'rc-msg'; }
    tell(g.cars[e.idx], { t: 'rcev', k: 'wrong', on: e.on });
  });
  g.on('finish', (e) => {
    const c = g.cars[e.idx];
    if (views.includes(e.idx)) { if (e.place === 1) sfx.fanfare(); else sfx.blip(true); }
    viewMsg(e.idx, `🏁 ${ORD(e.place)} oldun · ${fmtTime(e.time)}`, 'fin', 0);
    tell(c, { t: 'rcev', k: 'fin', place: e.place, n: g.cars.length, time: e.time, best: e.best });
  });

  let nitroWas = g.cars.map(() => false);
  const tick = () => {
    if (!alive()) return;
    views.forEach((ci, k) => {
      const c = g.cars[ci];
      $('#rcPos' + k).textContent = `${c.place}/${g.cars.length}`;
      $('#rcLap' + k).textContent = c.finished ? 'Bitti 🏁' : `Tur ${Math.min(g.laps, c.lap + 1)}/${g.laps}`;
      const lt = g.phase === 'countdown' ? 0 : c.finished ? c.finishTime : g.raceTime;
      $('#rcTime' + k).textContent = fmtTime(lt);
      $('#rcBest' + k).textContent = `En iyi ${fmtTime(c.best)}`;
      $('#rcKmh' + k).textContent = c.kmh;
      $('#rcGear' + k).textContent = c.car.gear === 0 ? 'G' : c.car.gear;
      const nb = $('#rcNitro' + k);
      nb.style.width = `${Math.round(c.nitro * 100)}%`;
      nb.parentElement.classList.toggle('on', c.nitroOn);
      if (c.nitroOn && !nitroWas[ci]) sfx.nitro();
    });
    g.cars.forEach((c, i) => { nitroWas[i] = c.nitroOn; });
    for (const c of g.cars) {
      const el = $('#rcDot' + c.idx);
      if (el) { const [x, z] = mp(c.car.x, c.car.z); el.setAttribute('cx', x); el.setAttribute('cy', z); }
    }
    // sıralama tablosu (kısa)
    $('#rcBoard').innerHTML = g.order.map((i) => {
      const c = g.cars[i];
      return `<div class="${c.cid ? 'me' : ''}"><b>${c.place}</b><i style="background:${c.color}"></i>${esc(c.name)}${c.finished ? ' 🏁' : ''}</div>`;
    }).join('');
    sfx.engines(views.map((ci) => {
      const c = g.cars[ci];
      return { rpm: g.phase === 'countdown' ? 0.15 + c.input.gas * 0.5 : c.car.rpm, load: Math.max(c.input.gas || 0, c.nitroOn ? 1 : 0, c.human ? 0 : 0.7), nitro: c.nitroOn };
    }));
  };
  const hudTimer = setInterval(tick, 100);
  const phoneTimer = setInterval(() => {
    if (!alive()) return;
    for (const c of g.cars) if (c.cid) tell(c, g.stateFor(c.idx));
  }, 250);

  g.on('over', (e) => {
    sfx.engines(null);
    const ov = $('#overlay');
    const rows = e.results.map((r) => `<tr class="${r.human ? 'me' : ''}"><td><b>${r.place}</b></td><td><i style="background:${r.color}"></i>${esc(r.name)}</td><td>${r.finished ? fmtTime(r.time) : `Tur ${r.lap}/${g.laps}`}</td><td>${fmtTime(r.best)}</td></tr>`).join('');
    const win = e.results[0];
    ov.innerHTML = `<div class="card panel rc-result">
      <div class="trophy">🏁</div>
      <h2>${esc(win.name)} kazandı!</h2>
      <table><thead><tr><th>#</th><th>Sürücü</th><th>Süre</th><th>En iyi tur</th></tr></thead><tbody>${rows}</tbody></table>
      <div style="display:flex;gap:12px;flex-wrap:wrap;justify-content:center">
        <button class="btn primary" id="rematchBtn">↻ Tekrar yarış</button>
        <button class="btn" id="lobbyBtn">Lobiye dön</button>
      </div>
    </div>`;
    ov.classList.remove('hidden');
    $('#rematchBtn').onclick = () => ctx.rematch();
    $('#lobbyBtn').onclick = () => ctx.backToLobby();
    for (const r of e.results) {
      const c = g.cars[r.idx];
      tell(c, { t: 'over', won: r.place === 1, winner: win.name, place: r.place, n: g.cars.length, sport: 'racing' });
    }
  });

  return {
    stop() { clearInterval(hudTimer); clearInterval(phoneTimer); sfx.engines(null); hud.classList.add('hidden'); hud.innerHTML = ''; },
    sendStateTo(cid) {
      const c = g.cars.find((x) => x.cid === cid);
      if (c) tell(c, g.stateFor(c.idx));
    },
  };
}
