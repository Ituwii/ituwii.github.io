import { createClient } from '../net/transport.js';
import { SwingDetector, requestMotionPermission } from './swing.js';
import { BowlSwing } from './bowl.js';
import { GolfSwing } from './golfswing.js';
import { PaddleSwing } from './pingpong.js';
import { BoxTracker, POSE_NAMES, TYPE_NAMES, CALIBRATION_STEPS } from './boxing.js';
import { SteerWheel } from './steer.js';
import { unlockAudio, sfx } from '../core/audio.js';
import { BUILD, watchVersion, showUpdateBanner } from '../core/version.js';
import { COLORS } from '../games/tennis/constants.js';

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem('salla.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('salla.' + k, JSON.stringify(v)); } catch (e) { /* yok say */ } },
};

// Sekmeye özel kimlik: sayfa yenilenince aynı oyuncu olarak geri döner
const cid = (() => {
  try {
    let id = sessionStorage.getItem('salla.cid');
    if (!id) { id = 'p' + Math.random().toString(36).slice(2, 11); sessionStorage.setItem('salla.cid', id); }
    return id;
  } catch (e) { return 'p' + Math.random().toString(36).slice(2, 11); }
})();
let color = store.get('color', COLORS[(Math.random() * COLORS.length) | 0].hex);
let hand = store.get('hand', 'R');
let client = null;
let me = { name: '', color };
let phase = 'connecting';
let lob = false;
let sport = 'tennis';
let myTurn = false;
let cueTimer = null;

const vibrate = (p) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) { /* yok say */ } };

/* ------------------------------------------------------------ katıl formu */

const params = new URLSearchParams(location.search);
$('#code').value = params.get('room') || store.get('room', '');
$('#name').value = store.get('name', '');

function renderColors() {
  $('#colors').innerHTML = COLORS.map((c) => `<button type="button" data-hex="${c.hex}" aria-label="${c.name}" class="${c.hex === color ? 'on' : ''}" style="background:${c.hex}"></button>`).join('');
}
renderColors();
$('#colors').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  color = b.dataset.hex;
  renderColors();
});
const handSeg = $('#handSeg');
handSeg.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === hand));
handSeg.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  hand = b.dataset.v;
  handSeg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
});

// Yazı yazılan sayfada telefonu sallamak iPhone'da "Geri Al" penceresini açar.
// Bu yüzden form gönderilince yazı alanı olmayan temiz bir sayfaya geçilir.
function carryParams(extra) {
  const u = new URL('play.html', location.href);
  for (const k of ['local', 'mqtt', 'nop2p', 'norelay']) if (params.has(k)) u.searchParams.set(k, params.get(k));
  for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v);
  return u.toString();
}

$('#joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('#code').value.trim();
  const name = $('#name').value.trim();
  if (!/^\d{4}$/.test(code) || !name) return;
  store.set('room', code); store.set('name', name); store.set('color', color); store.set('hand', hand);
  document.activeElement && document.activeElement.blur();
  location.replace(carryParams({ room: code, go: '1' }));
});

const savedName = store.get('name', '');
if (params.get('go') && params.get('room') && savedName) {
  const code = params.get('room');
  $('#joinView').remove(); // yazı alanları belgeden tamamen kalksın
  $('#readyView').classList.remove('hidden');
  $('#readyName').textContent = savedName;
  $('#readyRoom').textContent = `Oda ${code}`;
  $('#readyAv').style.background = color;
  $('#readyAv').textContent = (savedName[0] || '?').toUpperCase();
  $('#editLink').href = carryParams({ room: code });
  $('#readyBtn').addEventListener('click', async () => {
    unlockAudio();
    // iOS: izin isteği doğrudan kullanıcı dokunuşunda yapılmalı
    const granted = await requestMotionPermission();
    me.name = savedName;
    $('#readyView').classList.add('hidden');
    start(code, granted);
  });
}

/* --------------------------------------------------------------- kumanda */

const detector = new SwingDetector({
  onSwing(s) {
    if (!client || sport !== 'tennis') return;
    const msg = { t: 'swing', power: +s.power.toFixed(3), spin: s.spin, lob };
    client.send(msg);
    const pw = Math.round(s.power * 100);
    const spinTxt = lob ? 'Lop' : { top: 'Topspin', slice: 'Slice', flat: 'Düz' }[s.spin];
    $('#lastSwing').textContent = `${spinTxt} · %${pw}`;
  },
  onLevel(v) {
    if (!$('#settings').classList.contains('hidden')) $('#meter').style.width = (v * 100).toFixed(0) + '%';
  },
});
const SPIN_TR = { top: 'Topspin', back: 'Kesme', flat: 'Düz', smash: 'Smaç' };
const angTxt = (x) => `${Math.abs(x)}° ${x >= 0 ? 'açık' : 'kapalı'}`;
const paddle = new PaddleSwing({
  onSwing(s) {
    if (!client || sport !== 'pingpong') return;
    client.send({ t: 'ttswing', power: s.power, spin: s.spin, face: s.fake ? null : s.face, stroke: s.stroke, aim: s.aim });
    const yon = Math.abs(s.aim) < 0.15 ? 'orta' : s.aim > 0 ? `sağa %${Math.round(s.aim * 100)}` : `sola %${Math.round(-s.aim * 100)}`;
    $('#lastSwing').textContent = `${s.stroke === 'bh' ? 'Backhand' : 'Forehand'} · ${SPIN_TR[s.spin]} · %${Math.round(s.power * 100)} · ${yon}${s.fake ? '' : ` · raket ${angTxt(s.face)}`}`;
  },
  onGrip(g) { if (sport === 'pingpong') $('#meNet').dataset.grip = g; },
  onCalStep(st) {
    sendPP({ t: 'ttcalstep', step: st });
    setPad(`🏓 ${st.title}`, `${st.text}\nAlgılanan: ${st.count}/${st.need}${st.error ? `\n⚠️ ${st.error}` : ''}`, 'serve');
    if (st.error) vibrate(120); else if (st.count) vibrate(30);
  },
  onCalDone() {
    sendPPCal();
    setPad('Kalibrasyon tamam ✅', 'Forehand / backhand ve nişan ayarlandı. Bol şans!');
    vibrate([40, 60, 40]);
    paintPPCal();
  },
}, { owner: store.get('name', '') });
function sendPP(msg) { if (client && client.connected !== false) client.send(msg); }
function sendPPCal() {
  const d = paddle.data;
  sendPP({ t: 'ttcal', state: paddle.calib ? 'running' : d ? 'ok' : 'need', at: d ? d.at : null, id: d ? d.id : null });
}
function paintPPCal() {
  $('#ppCalBtn').classList.toggle('hidden', sport !== 'pingpong' || !!paddle.calib || (phase !== 'lobby' && phase !== 'game'));
  $('#ppCalBtn').textContent = paddle.calibrated ? '🏓 Yeniden kalibre et (15 sn)' : '🏓 Raket kalibrasyonu (15 sn)';
}
function startPPCal() { paddle.startCalibration(); sendPPCal(); paintPPCal(); }
$('#ppCalBtn').addEventListener('click', () => { unlockAudio(); startPPCal(); });
// canlı raket yönü: iPad'deki raket telefonu birebir izlesin (saniyede 20)
setInterval(() => {
  if (!client || sport !== 'pingpong' || phase !== 'game' || paddle.calib) return;
  const q = paddle.paddlePose();
  if (q) sendPP({ t: 'ttpose', q: q.map((x) => Math.round(x * 100) / 100), g: paddle.grip });
}, 50);
const sens = store.get('sens', 0.5);
$('#sens').value = sens;
detector.setSensitivity(sens);
paddle.setSensitivity(sens);
$('#sens').addEventListener('input', (e) => { detector.setSensitivity(+e.target.value); paddle.setSensitivity(+e.target.value); bowl.setSensitivity(+e.target.value); golf.setSensitivity(+e.target.value); box.setSensitivity(+e.target.value); store.set('sens', +e.target.value); });

function start(code, granted) {
  $('#joinView')?.classList.add('hidden');
  $('#padView').classList.remove('hidden');
  $('#meName').textContent = me.name;
  paintMe();
  setPad('Bağlanıyor…', `Oda ${code}`);
  if (granted) { detector.enable(); paddle.enable(); bowl.enable(); golf.enable(); box.enable(); }
  else $('#lastSwing').textContent = 'Hareket izni yok — sayfayı yenileyip izin ver';

  setTimeout(() => {
    if (detector.samples === 0 && granted) {
      $('#lastSwing').textContent = 'Sensör verisi yok';
    }
  }, 2500);

  keepAwake();
  let everConnected = false;
  client = createClient(code, {
    onOpen(kind) {
      linkKind = kind;
      everConnected = true;
      $('#meNet').textContent = `Bağlandı · ${linkLabel()}`;
      client.send({ t: 'hello', cid, name: me.name, color, hand, v: BUILD });
      sendBoxCal(); sendPPCal();
    },
    onStage(text) {
      if (!client || !client.connected) { $('#meNet').textContent = text; }
    },
    onMessage: onMsg,
    onClose() { $('#meNet').textContent = 'Bağlantı koptu — yeniden bağlanıyor…'; },
    onError(e) {
      if (client && client.connected) return;
      if (e.type === 'no-room') setPad('Oda bulunamadı', `Kod ${code} doğru mu? iPad'deki oyun sayfası açık olmalı. Tekrar deneniyor…`);
    },
  });
  setTimeout(() => {
    if (!everConnected) setPad('Hâlâ bağlanılamadı', `iPad'de oyun sayfası açık ve oda kodu ${code} mu? Telefonun internete bağlı olduğundan emin ol. Denemeye devam ediyorum…`);
  }, 15000);
}

let linkKind = null;
function linkLabel() {
  return { p2p: 'doğrudan', relay: 'sunucu üzerinden', local: 'yerel' }[linkKind] || '';
}

function paintMe() {
  $('#meAv').style.background = me.color;
  $('#meAv').textContent = (me.name[0] || '?').toUpperCase();
}

function setPad(big, sub = '', cls = null) {
  $('#padBig').textContent = big;
  $('#padSub').textContent = sub;
  const pad = $('#pad');
  pad.classList.toggle('cue', cls === 'cue');
  pad.classList.toggle('serve', cls === 'serve');
}

function flash(kind) {
  const pad = $('#pad');
  pad.classList.remove('flash-hit', 'flash-miss');
  void pad.offsetWidth;
  pad.classList.add(kind === 'hit' ? 'flash-hit' : 'flash-miss');
}

function showButtons() {
  $('#startBtn').classList.toggle('hidden', phase !== 'lobby');
  $('#rematchBtn').classList.toggle('hidden', phase !== 'over');
}

function onMsg(msg) {
  switch (msg.t) {
    case 'ping':
      client.send({ t: 'pong', t0: msg.t0 });
      if (msg.rtt) $('#meNet').textContent = `Bağlı (${linkLabel()}) · gecikme ~${Math.round(msg.rtt / 2)} ms`;
      break;
    case 'welcome':
      me.name = msg.name; me.color = msg.color; color = msg.color;
      box.setOwner(msg.name); sendBoxCal(); paintBoxCal();
      paddle.setOwner(msg.name); sendPPCal(); paintPPCal();
      store.set('color', color);
      paintMe();
      break;
    case 'phase':
      phase = msg.phase;
      if (msg.sport) sport = msg.sport;
      setSportView(sport === 'boxing' && (phase === 'lobby' || phase === 'game') ? 'boxing' : phase === 'game' && sport !== 'tennis' && sport !== 'pingpong' ? sport : null);
      $('#lobBtn').classList.toggle('hidden', sport === 'pingpong');
      if (sport === 'pingpong' && phase === 'game' && !paddle.calibrated && !paddle.calib) startPPCal();
      if (phase !== 'game' && phase !== 'lobby' && paddle.calib) { paddle.cancelCalibration(); sendPPCal(); }
      if (sport === 'boxing') onBoxPhase(msg);
      if (phase === 'game' && sport === 'golf') { $('#gBig').textContent = 'Golf başlıyor ⛳'; $('#gSub').textContent = 'Saha hazırlanıyor…'; setGolfEnabled(false); }
      if (phase === 'game' && sport === 'racing') onRacePhase();
      if (phase === 'lobby') setPad('Lobidesin ✅', sport === 'racing' ? 'Herkes katılınca yarışı başlat. Telefonu yan çevirip direksiyon gibi tutacaksın: sağ başparmak GAZ, sol başparmak FREN.' : sport === 'bowling' ? 'Herkes katılınca oyunu başlat. Telefonu top gibi kavra.' : sport === 'golf' ? 'Herkes katılınca oyunu başlat. Telefonu golf sopası gibi iki elinle tut.' : sport === 'pingpong' ? 'Herkes katılınca maçı başlat. Telefonu küçük bir raket gibi alt ucundan tut: ekran raketin yüzü.' : 'Herkes katılınca iPad\'den ya da buradan maçı başlat. Telefonu raket sapı gibi tut.');
      else if (phase === 'game') setPad('Maç başlıyor!', 'Hazır ol…');
      else if (phase === 'spectate') setPad('İzleyicisin', 'Bu maçta yer yok, sonraki maçı bekle.');
      showButtons();
      paintPPCal();
      if (paddle.calib) paddle._calInfo();
      break;
    case 'lobby': {
      if (msg.sport) sport = msg.sport;
      if (msg.sport === 'boxing') {
        if (phase === 'lobby') $('#xSub').textContent = `🥊 Boks · ${msg.players.length} telefon: ${[...new Set(msg.players.map((p) => p.name))].join(', ')}. Kalibrasyonu yap, sonra maçı başlat.`;
        break;
      }
      if (msg.sport === 'golf') {
        $('#padSub').textContent = `⛳ Golf · ${msg.players.length} oyuncu: ${msg.players.map((p) => p.name).join(', ')}. iPad'den ya da buradan oyunu başlat.`;
        break;
      }
      if (msg.sport === 'racing') {
        $('#padSub').textContent = `🏎️ Yarış · ${msg.players.length} sürücü: ${msg.players.map((p) => p.name).join(', ')}. Boş yerlere CPU araba girer. iPad'den ya da buradan başlat.`;
        break;
      }
      if (msg.sport === 'bowling') {
        $('#padSub').textContent = `🎳 Bowling · ${msg.players.length} oyuncu: ${msg.players.map((p) => p.name).join(', ')}. iPad'den ya da buradan oyunu başlat.`;
        break;
      }
      const mates = msg.players.filter((p) => p.team === msg.team).map((p) => p.name).join(' & ');
      $('#padSub').textContent = `${msg.mode === '2v2' ? 'Çiftler' : 'Tekler'} · Takım ${msg.team === 0 ? 'A' : 'B'}: ${mates}. iPad'den ya da buradan maçı başlat.`;
      break;
    }
    case 'serve':
      clearCue();
      if (msg.you) {
        setPad(msg.second ? '2. servis!' : 'Servis sende!', msg.sport === 'pingpong' ? 'Bir kez salla: top havaya atılır. Top düşerken tekrar salla!' : 'Bir kez salla: top havaya atılır. Top tepedeyken tekrar salla!', 'serve');
        vibrate(40);
      } else {
        setPad('Hazır ol', `Servisi ${msg.server} atıyor`);
      }
      break;
    case 'cue':
      if (msg.on) {
        if (sport === 'pingpong' && paddle.calib) break;
        setPad('VUR!', sport === 'pingpong' ? (msg.side === 'bh' ? 'BACKHAND tarafına geliyor' : msg.side === 'sm' ? 'Yüksek top: SMAÇ!' : 'FOREHAND tarafına geliyor') : msg.side === 'bh' ? 'Top geliyor · backhand' : 'Top geliyor · forehand', 'cue');
        vibrate(15);
        clearTimeout(cueTimer);
        cueTimer = setTimeout(clearCue, Math.max(600, (msg.eta || 1) * 1000 + 400));
      } else {
        clearCue();
      }
      break;
    case 'result':
      if (msg.r === 'hit') {
        flash('hit');
        vibrate(msg.kmh > 140 ? 60 : 35);
        sfx.hit(0.7);
        clearCue();
        setPad(msg.q > 0.8 ? 'Mükemmel!' : msg.q > 0.5 ? 'Güzel vuruş' : 'Vurdun', msg.kmh ? `${msg.kmh} km/s${msg.spin ? ' · ' + (SPIN_TR[msg.spin] || '') : ''}` : '');
        if (msg.face) {
          const f = msg.face;
          $('#padSub').textContent += ` · Raket ${angTxt(f.face)} (ideal ${angTxt(f.ideal)})${f.verdict === 'open' ? ' ↑ çok açık: top uzun gider' : f.verdict === 'closed' ? ' ↓ çok kapalı: fileye gider' : ' ✓'}`;
        }
      } else {
        flash('miss');
        const t = msg.r === 'wrongside' ? (msg.need === 'bh' ? 'Ters taraf: backhand gerekiyordu!' : 'Ters taraf: forehand gerekiyordu!') : { early: 'Erken!', late: 'Geç!', miss: 'Iska!' }[msg.r] || 'Iska!';
        if (msg.r === 'wrongside') vibrate([60, 40, 60]);
        $('#lastSwing').textContent = t;
      }
      break;
    case 'timing': {
      const ms = msg.ms;
      const t = Math.abs(ms) <= 25 ? 'tam zamanında' : `${Math.abs(ms)} ms ${ms < 0 ? 'erken' : 'geç'}`;
      $('#lastSwing').textContent = `${msg.q > 0.85 ? 'Mükemmel' : msg.q > 0.5 ? 'İyi' : 'Zayıf'} · ${t}`;
      break;
    }
    case 'point':
      clearCue();
      setPad(msg.won ? 'Sayı senin! 🎉' : 'Sayı rakibin', `${msg.text} ${msg.call}`);
      vibrate(msg.won ? [30, 60, 30] : 120);
      break;
    case 'ttcalskip':
      if (paddle.calib) { paddle.cancelCalibration(); sendPPCal(); paintPPCal(); }
      setPad('Kalibrasyonsuz oynuyorsun', 'İlk vuruşun "düz" sayılır. Maçtan sonra lobide kalibrasyonu yapabilirsin.');
      break;
    case 'bturn': onBowlTurn(msg); break;
    case 'rcstate': onRaceState(msg); break;
    case 'rcev': onRaceEvent(msg); break;
    case 'stale': showUpdateBanner('Bu telefonda eski sürüm açık. Yenile, sonra yeniden bağlan.'); break;
    case 'bxstate': case 'bxguard': case 'bxbreak': case 'bxres': case 'bxhit': case 'bxdown': case 'bxrej': case 'bxcue': case 'bxtres':
      onBoxMsg(msg); break;
    case 'ghole':
      setSportView('golf');
      gTurn = false; setGolfEnabled(false);
      $('#gBig').textContent = `${msg.hole}. Delik · Par ${msg.par}`;
      $('#gSub').textContent = `${msg.length} m · ${msg.course} · ${msg.hole}/${msg.holes}`;
      $('#gDbg').textContent = '';
      break;
    case 'gturn': onGolfTurn(msg); break;
    case 'gclub': gState.club = msg.club; gState.range = msg.range; paintGolfClub(); break;
    case 'gshot': {
      gTurn = false; setGolfEnabled(false);
      $('#gBig').textContent = msg.putt ? 'Putt! ⛳' : `${msg.kmh} km/s 🏌️`;
      break;
    }
    case 'gres': {
      const pen = msg.penalty ? ' (+1 ceza)' : '';
      if (msg.kind === 'holed') { $('#gBig').textContent = `${msg.call} ⛳`; vibrate([40, 60, 40, 60, 120]); }
      else if (msg.kind === 'water') $('#gBig').textContent = 'Suya düştü 💦';
      else if (msg.kind === 'oob') $('#gBig').textContent = 'Saha dışı (OB)';
      else $('#gBig').textContent = `${msg.lie} · ${msg.dist} m`;
      $('#gSub').textContent = msg.kind === 'holed' ? `${msg.strokes} vuruşta deliğe soktun` : `Bayrağa ${msg.toPin} m · ${msg.strokes} vuruş${pen}`;
      break;
    }
    case 'gcard': {
      setGolfEnabled(false);
      const tp = msg.toPar === 0 ? 'E' : msg.toPar > 0 ? `+${msg.toPar}` : msg.toPar;
      $('#gBig').textContent = `${msg.hole}. delik: ${msg.strokes} vuruş (par ${msg.par})`;
      $('#gSub').textContent = `Toplam ${msg.total} (${tp})${msg.last ? '' : ' · “Devam” ile sonraki deliğe geç'}`;
      break;
    }
    case 'bthrow':
      $('#bSub').textContent = `${msg.kmh} km/s · ${Math.abs(msg.spin) > 0.08 ? (msg.spin > 0 ? 'sola falso ↶' : 'sağa falso ↷') : 'düz'}`;
      break;
    case 'bres':
      $('#bBig').textContent = msg.kind === 'count' ? `${msg.knocked} lobut` : msg.call;
      $('#bSub').textContent = `Skorun: ${msg.score}`;
      if (msg.kind === 'strike') vibrate([40, 60, 40, 60, 120]);
      else if (msg.kind === 'spare') vibrate([40, 60, 80]);
      break;
    case 'over':
      phase = 'over';
      setSportView(false);
      clearCue();
      if (sport === 'racing') setPad(msg.place === 1 ? 'KAZANDIN! 🏆' : `${msg.place}. oldun 🏁`, msg.place === 1 ? 'Harika yarıştı!' : `${msg.winner} kazandı. Tekrar?`);
      else if (msg.score != null && sport === 'boxing') setPad('Antrenman bitti 🎯', `${msg.score} puan. Tekrar?`);
      else setPad(msg.won ? 'KAZANDIN! 🏆' : 'Maç bitti', msg.won ? 'Harika maçtı!' : `${msg.winner} kazandı. Rövanş?`);
      boxSt.phase = 'over';
      vibrate(msg.won ? [50, 80, 50, 80, 120] : 200);
      showButtons();
      break;
  }
}

/* ---------------------------------------------------------- bowling */

const bowl = new BowlSwing({
  onArm(a) { if (client && myTurn) client.send({ t: 'arm', a }); },
  onThrow(r) {
    if (!client || !myTurn) return;
    myTurn = false;
    client.send({ t: 'throw', power: r.power, spin: r.spin, dir: r.dir });
    setHoldEnabled(false);
    $('#bBig').textContent = 'Atıldı! 🎳';
    $('#bSub').textContent = `Güç %${Math.round(r.power * 100)}`;
    const pc = (v) => `%${Math.round(Math.abs(v) * 100)}`;
    const side = (v) => (v > 0 ? 'sola ↶' : 'sağa ↷');
    let txt = Math.abs(r.spin) < 0.05 ? 'Falso yok (düz)' : `Falso ${side(r.spin)} ${pc(r.spin)}`;
    if (r.parts) {
      const bits = [];
      if (Math.abs(r.parts.wrist) >= 0.05) bits.push(`bilek ${side(r.parts.wrist)} ${pc(r.parts.wrist)}`);
      if (Math.abs(r.parts.pull) >= 0.05) bits.push(`çekiş ${side(r.parts.pull)} ${pc(r.parts.pull)}`);
      if (bits.length) txt += ` · ${bits.join(', ')}`;
    }
    $('#bDbg').textContent = txt;
    $('#lastSwing').textContent = r.raw ? `ω ${r.raw.ws} · bilek ${r.raw.wr} · yan ${r.raw.wl} · σ${r.raw.sg} · m${r.raw.map}` : '';
    vibrate(30);
  },
  onFail(why) {
    if (!client) return;
    client.send({ t: 'bcancel' });
    $('#bBig').textContent = 'Tekrar dene';
    $('#bSub').textContent = { slow: 'Atış algılanmadı: kolunu daha hızlı salla.', backswing: 'Geriye sallarken bıraktın. İleri sallarken bırak.', nodata: 'Hareket sensörü verisi yok. Sayfayı yenileyip izin ver.' }[why] || '';
    vibrate(120);
  },
});
bowl.setSensitivity(sens);
const paintFlip = () => { $('#flipBtn').textContent = `Bowling falso yönü: ${bowl.flip ? 'TERS' : 'normal'}`; };
paintFlip();
$('#flipBtn').addEventListener('click', () => { bowl.setFlip(!bowl.flip); paintFlip(); });

function setSportView(view) {
  if (view === true) view = 'bowling';
  if (view === false) view = null;
  $('#bowlPad').classList.toggle('hidden', view !== 'bowling');
  $('#golfPad').classList.toggle('hidden', view !== 'golf');
  $('#boxPad').classList.toggle('hidden', view !== 'boxing');
  $('#racePad').classList.toggle('hidden', view !== 'racing');
  document.body.classList.toggle('racing', view === 'racing');
  $('#pad').classList.toggle('hidden', !!view);
  document.querySelector('.ctl-bottom').classList.toggle('hidden', !!view);
}

const aimState = { pos: 0, ang: 0 };
function setHoldEnabled(on) { $('#holdZone').classList.toggle('off', !on); $('#aimBox').style.opacity = on ? 1 : 0.4; }

function onBowlTurn(msg) {
  setSportView(true);
  myTurn = !!msg.you;
  const roll = msg.fresh ? 'ilk atış' : 'yedek atış';
  if (myTurn) {
    $('#bDbg').textContent = '';
    $('#bBig').textContent = 'Sıra sende! 🎳';
    $('#bSub').textContent = `${msg.frame}/${msg.frames}. frame · ${roll}`;
    aimState.pos = msg.pos || 0; aimState.ang = msg.ang || 0;
    paintSlider('#posSl', aimState.pos); paintSlider('#angSl', aimState.ang);
    vibrate([30, 40, 30]);
  } else {
    $('#bBig').textContent = `Sıra ${msg.name}'de`;
    $('#bSub').textContent = `${msg.frame}/${msg.frames}. frame · ${roll}`;
  }
  setHoldEnabled(myTurn);
}

function paintSlider(sel, v) {
  $(sel + ' .knob').style.left = `${8 + (v + 1) / 2 * 84}%`;
}

let aimSentAt = 0, aimTimer = null;
function sendAim() {
  const now = performance.now();
  clearTimeout(aimTimer);
  if (now - aimSentAt < 50) { aimTimer = setTimeout(sendAim, 50); return; }
  aimSentAt = now;
  client && client.send({ t: 'aim', pos: +aimState.pos.toFixed(3), ang: +aimState.ang.toFixed(3) });
}

for (const [sel, key] of [['#posSl', 'pos'], ['#angSl', 'ang']]) {
  const el = $(sel);
  const set = (e) => {
    const r = el.getBoundingClientRect();
    const v = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.08) / 0.84 * 2 - 1));
    aimState[key] = Math.abs(v) < 0.05 ? 0 : v;
    paintSlider(sel, aimState[key]);
    sendAim();
  };
  el.addEventListener('pointerdown', (e) => { if (!myTurn) return; e.preventDefault(); el.setPointerCapture(e.pointerId); set(e); el._drag = true; });
  el.addEventListener('pointermove', (e) => { if (el._drag) set(e); });
  el.addEventListener('pointerup', () => { el._drag = false; });
  el.addEventListener('pointercancel', () => { el._drag = false; });
}
paintSlider('#posSl', 0); paintSlider('#angSl', 0);

const hz = $('#holdZone');
let holding = false;
hz.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  if (!myTurn || holding) return;
  try { hz.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
  holding = true;
  hz.classList.add('on');
  bowl.start();
  client && client.send({ t: 'hold', on: true });
  vibrate(15);
});
const holdEnd = () => {
  if (!holding) return;
  holding = false;
  hz.classList.remove('on');
  client && client.send({ t: 'hold', on: false });
  bowl.release();
};
hz.addEventListener('pointerup', holdEnd);
hz.addEventListener('pointercancel', holdEnd);
hz.addEventListener('contextmenu', (e) => e.preventDefault());

function clearCue() {
  clearTimeout(cueTimer);
  $('#pad').classList.remove('cue');
}

/* ------------------------------------------------------------- düğmeler */

$('#startBtn').addEventListener('click', () => client && client.send({ t: 'start' }));
$('#rematchBtn').addEventListener('click', () => { phase = 'game'; showButtons(); client && client.send({ t: 'rematch' }); });
$('#settingsBtn').addEventListener('click', () => $('#settings').classList.toggle('hidden'));
$('#testSwing').addEventListener('click', () => { if (sport === 'boxing') box.fake(['jab', 'hook', 'upper'][(Math.random() * 3) | 0], 0.8); else if (sport === 'golf') { if (gTurn) golf.fake(0.8, 0, 0); } else if (sport === 'bowling') { if (myTurn) bowl.fake(0.65, 0.45, 0); } else if (sport === 'pingpong') paddle.fake(0.7, 'top'); else detector.fake(0.7, 'top'); });
$('#leaveBtn').addEventListener('click', () => { client && client.close(); location.href = 'play.html'; });

const lobBtn = $('#lobBtn');
const lobOn = (e) => { e.preventDefault(); lob = true; lobBtn.classList.add('on'); };
const lobOff = () => { lob = false; lobBtn.classList.remove('on'); };
lobBtn.addEventListener('pointerdown', lobOn);
lobBtn.addEventListener('pointerup', lobOff);
lobBtn.addEventListener('pointercancel', lobOff);
lobBtn.addEventListener('pointerleave', lobOff);

/* ---------------------------------------------------------- golf */

let gTurn = false;
const gState = { club: 0, clubs: [], aim: 0, putting: false, range: 10, view: false };
let gFlip = store.get('golfFlip', false);
const paintGFlip = () => { $('#gFlipBtn').textContent = `Golf yüz yönü: ${gFlip ? 'TERS' : 'normal'}`; };
paintGFlip();
$('#gFlipBtn').addEventListener('click', () => { gFlip = !gFlip; store.set('golfFlip', gFlip); paintGFlip(); });

const describe = (r) => {
  const f = gFlip ? -r.face : r.face, pa = gFlip ? -r.path : r.path;
  const face = Math.abs(f) < 1 ? 'yüz düz' : `yüz ${Math.abs(f).toFixed(0)}° ${f > 0 ? 'kapalı (sola)' : 'açık (sağa)'}`;
  const path = Math.abs(pa) < 1.5 ? 'yol düz' : `yol ${Math.abs(pa).toFixed(0)}° ${pa > 0 ? 'sola' : 'sağa'}`;
  return `${face} · ${path}`;
};

const golf = new GolfSwing({
  onMeter(m) {
    const v = Math.max(0, Math.min(1.15, m.f != null ? m.f : m.a / (gState.putting ? 30 : 200)));
    const bar = $('#gMeterBar');
    bar.style.width = `${(m.done ? 0 : v / 1.15) * 100}%`;
    if (client && gTurn) client.send(m.done ? { t: 'gmeter', a: 0, done: true } : { t: 'gmeter', a: m.a, f: m.f, hold: !!m.hold });
  },
  onSwing(r) {
    if (!client || !gTurn) return;
    gTurn = false;
    setGolfEnabled(false);
    const face = gFlip ? -r.face : r.face, path = gFlip ? -r.path : r.path;
    client.send({ t: 'gswing', power: r.power, face, path });
    $('#gBig').textContent = r.power > 1 ? `Güç %${Math.round(r.power * 100)} — fazla sert!` : `Güç %${Math.round(r.power * 100)}`;
    $('#gDbg').textContent = r.fake ? 'test vuruşu' : describe(r);
    $('#lastSwing').textContent = `ω ${r.speed}°/s · geri ${r.back}°`;
    vibrate(r.power > 1 ? [30, 40, 60] : 35);
  },
  onPractice(r) {
    if (r.power < 0.06) return;
    if (client && gTurn) client.send({ t: 'gpractice', power: r.power });
    if (sport === 'golf') {
      $('#gDbg').textContent = `Deneme: %${Math.round(r.power * 100)} · ${describe(r)}`;
    }
    vibrate(10);
  },
  onCancel() {
    if (sport !== 'golf') return;
    $('#gDbg').textContent = 'Sallarken TUT\'u bıraktın: vuruş iptal. Tekrar dene.';
    vibrate(120);
  },
});
golf.setSensitivity(sens);

function setGolfEnabled(on) {
  $('#gHold').classList.toggle('off', !on);
  for (const id of ['#gClubBox', '#gAimBox', '#gViewBtn']) $(id).classList.toggle('gpad-off', !on);
}

function paintGolfClub() {
  const c = gState.clubs[gState.club];
  gState.putting = !!(c && c.putter);
  golf.setPutter(gState.putting);
  if (!c) return;
  $('#gClubName').textContent = c.putter ? 'Putter' : c.id;
  $('#gClubInfo').textContent = c.putter ? `Menzil ${gState.range} m` : `${c.name} · ${c.carry} m`;
  $('#gHoldTxt').innerHTML = c.putter
    ? 'Putter: TUT\'a basılı tut, sarkaç gibi geri çek ve sabit tempoyla ileri salla. Mesafeyi geri çekme belirler: çubuk ne kadar dolarsa o kadar gider.'
    : 'Telefonu sopa gibi iki elinle kavra. Başparmağınla burada basılı tut, geriye kaldır ve salla.<br>Basmadan sallarsan deneme vuruşu olur.';
}

function paintGolfAim() {
  const lim = gState.putting ? 30 : 60;
  const a = gState.aim;
  $('#gAimTxt').textContent = Math.abs(a) < 0.25 ? 'düz (hedefe)' : `${Math.abs(a).toFixed(1)}° ${a > 0 ? 'sola' : 'sağa'}`;
  $('#gAimSl .knob').style.left = `${8 + (-a / lim + 1) / 2 * 84}%`;
}

let gAimSentAt = 0, gAimTimer = null;
function sendGolfAim() {
  const now = performance.now();
  clearTimeout(gAimTimer);
  if (now - gAimSentAt < 60) { gAimTimer = setTimeout(sendGolfAim, 60); return; }
  gAimSentAt = now;
  client && client.send({ t: 'gaim', a: +gState.aim.toFixed(2) });
}

function onGolfTurn(msg) {
  setSportView('golf');
  gTurn = !!msg.you;
  if (msg.clubs) gState.clubs = msg.clubs;
  gState.club = msg.club;
  gState.range = msg.range;
  gState.aim = 0;
  gState.view = false;
  $('#gViewBtn').classList.remove('on');
  paintGolfClub();
  paintGolfAim();
  const d = msg.dist < 10 ? msg.dist.toFixed(1) : Math.round(msg.dist);
  const w = msg.wind && msg.wind.speed >= 0.5 ? ` · rüzgâr ${msg.wind.speed} m/s` : '';
  if (gTurn) {
    $('#gBig').textContent = `Sıra sende! ${msg.stroke}. vuruş`;
    $('#gSub').textContent = `${msg.hole}. delik · Par ${msg.par} · bayrağa ${d} m · ${msg.lieName}${w}`;
    // otomatik sopa seçimi açıklaması: tee dışında uzak mesafede en uzun yer sopası 3W
    const c3 = gState.clubs && gState.clubs[1];
    $('#gDbg').textContent = msg.club === 1 && msg.lie !== 7 && c3 && msg.dist > c3.carry
      ? 'Yerden en uzun sopa 3W seçildi (Driver yerden %7 güç kaybeder). İstersen ◀ ile Driver\'a geç.'
      : '';
    vibrate([30, 40, 30]);
  } else {
    $('#gBig').textContent = `Sıra ${msg.name}'de`;
    $('#gSub').textContent = `${msg.hole}. delik · bayrağa ${d} m`;
  }
  setGolfEnabled(gTurn);
  if (!gTurn && gHolding) { gHolding = false; gh.classList.remove('on'); golf.hold(false); }
  // sıra gelmeden önce TUT'a basılmış ve hâlâ basılıysa şimdi etkinleştir (yeni adres alınır)
  if (gTurn && gFinger && !gHolding) gHoldStart();
}

$('#gClubPrev').addEventListener('click', () => { if (!gTurn) return; gState.club = Math.max(0, gState.club - 1); paintGolfClub(); paintGolfAim(); client && client.send({ t: 'gclub', club: gState.club }); vibrate(8); });
$('#gClubNext').addEventListener('click', () => { if (!gTurn) return; gState.club = Math.min(gState.clubs.length - 1, gState.club + 1); paintGolfClub(); paintGolfAim(); client && client.send({ t: 'gclub', club: gState.club }); vibrate(8); });
const stepAim = (dir) => {
  if (!gTurn) return;
  const lim = gState.putting ? 30 : 60;
  gState.aim = Math.max(-lim, Math.min(lim, gState.aim + dir * (gState.putting ? 0.5 : 1.5)));
  paintGolfAim(); sendGolfAim(); vibrate(5);
};
$('#gAimL').addEventListener('click', () => stepAim(1));
$('#gAimR').addEventListener('click', () => stepAim(-1));
{
  const el = $('#gAimSl');
  const set = (e) => {
    const r = el.getBoundingClientRect();
    const v = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width - 0.08) / 0.84 * 2 - 1));
    const lim = gState.putting ? 30 : 60;
    let a = -v * lim;
    if (Math.abs(a) < lim * 0.03) a = 0;
    gState.aim = Math.round(a * 2) / 2;
    paintGolfAim(); sendGolfAim();
  };
  el.addEventListener('pointerdown', (e) => { if (!gTurn) return; e.preventDefault(); el.setPointerCapture(e.pointerId); set(e); el._drag = true; });
  el.addEventListener('pointermove', (e) => { if (el._drag) set(e); });
  el.addEventListener('pointerup', () => { el._drag = false; });
  el.addEventListener('pointercancel', () => { el._drag = false; });
}
$('#gViewBtn').addEventListener('click', () => {
  if (!gTurn) return;
  gState.view = !gState.view;
  $('#gViewBtn').classList.toggle('on', gState.view);
  client && client.send({ t: 'gview', on: gState.view });
});
$('#gNextBtn').addEventListener('click', () => { client && client.send({ t: 'gnext' }); });

const gh = $('#gHold');
let gHolding = false; // vuruş için TUT etkin
let gFinger = false; // parmak fiziksel olarak TUT alanında (sıra gelmeden basılmış olabilir)
const gHoldStart = () => {
  gFinger = true;
  if (!gTurn) { if (sport === 'golf') $('#gDbg').textContent = 'Sıra sende değil — sıra gelince TUT etkinleşir'; return; }
  if (gHolding) return;
  gHolding = true;
  gh.classList.add('on');
  golf.hold(true);
  vibrate(12);
};
const gHoldEnd = () => {
  gFinger = false;
  if (!gHolding) return;
  gHolding = false;
  gh.classList.remove('on');
  golf.hold(false);
};
if ('ontouchstart' in window) {
  // dokunmatik: touch olayları (iOS'ta pointercancel ile basılı tutmanın yarıda kesilmesini önler)
  gh.addEventListener('touchstart', (e) => { e.preventDefault(); gHoldStart(); }, { passive: false });
  const tEnd = (e) => {
    e.preventDefault();
    // alanda hâlâ başka bir parmak varsa basılı say
    for (const t of e.touches) { const el = document.elementFromPoint(t.clientX, t.clientY); if (el && gh.contains(el)) return; }
    gHoldEnd();
  };
  gh.addEventListener('touchend', tEnd, { passive: false });
  gh.addEventListener('touchcancel', tEnd, { passive: false });
  gh.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
} else {
  gh.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { gh.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
    gHoldStart();
  });
  gh.addEventListener('pointerup', gHoldEnd);
  gh.addEventListener('pointercancel', gHoldEnd);
}
gh.addEventListener('contextmenu', (e) => e.preventDefault());

/* ---------------------------------------------------------- boks */

const box = new BoxTracker({
  onPunch(r) {
    if (sport !== 'boxing') return;
    const pw = Math.round(r.power * 100);
    $('#xLast').textContent = r.recognized ? `${TYPE_NAMES[r.type]}${r.body ? ' (gövde)' : ''} · %${pw}` : `? ${TYPE_NAMES[r.type]} gibi · %${pw}`;
    $('#xLast').classList.toggle('bad', !r.recognized);
    if (client && phase === 'game') client.send({ t: 'bxpunch', type: r.type, power: r.power, body: r.body, ok: r.recognized, conf: r.conf });
    vibrate(r.recognized ? 12 : [8, 30, 8]);
  },
  onPose(p) {
    if (sport !== 'boxing') return;
    paintPose(p);
    if (client && phase === 'game') client.send({ t: 'bxpose', pose: p });
  },
  onQuality() { sendBoxCal(); paintBoxCal(); },
  onCalStep(st) {
    paintCalStep(st);
    // iPad'de resimli talimat: adım / sayaç / hata değişince ya da tutma çubuğu %10 ilerleyince gönder
    const h = Math.round((st.hold || 0) * 10);
    const key = `${st.idx}|${st.count}|${st.error || ''}|${h}`;
    if (client && key !== lastCalKey) { lastCalKey = key; client.send({ t: 'bxcalstep', step: { idx: st.idx, n: st.n, id: st.id, kind: st.kind, title: st.title, text: st.text, count: st.count, need: st.need, hold: h / 10, error: st.error } }); }
  },
  onCalDone() {
    $('#xCalErr').textContent = '';
    vibrate([40, 60, 40]);
    sendBoxCal();
    paintBoxCal();
    $('#xDbg').textContent = 'Kalibrasyon tamam ✅ Şimdi deneyebilirsin: pozlar ve yumruklar aşağıda görünür.';
  },
  onGuardCheck(r) {
    if (r.result === 'fixed') $('#xDbg').textContent = `Gard açısı ${r.angle}° kaymıştı, düzeltildi.`;
    else if (r.result === 'bad') $('#xDbg').textContent = 'Telefonu farklı tutuyorsun: raunt arasında yeniden kalibre et.';
  },
}, { hand, owner: savedName });
box.setSensitivity(sens);

const boxSt = { phase: null, training: false };
let lastCalKey = '';
const calState = () => (box.calib ? 'running' : box.calibrated ? 'ok' : 'need');
function sendBoxCal() { if (client && client.connected !== false) client.send({ t: 'bxcal', state: calState(), why: box.quality.why, id: box.data ? box.data.id || String(box.data.t) : null, at: box.data ? box.data.t : null, owner: box.owner }); }

// poz çipleri
$('#xPoses').innerHTML = ['high', 'low', 'left', 'right', 'down', 'open'].map((p) => `<span data-p="${p}">${POSE_NAMES[p]}</span>`).join('');
function paintPose(p) { for (const el of $('#xPoses').children) el.classList.toggle('on', el.dataset.p === p); }
paintPose('open');

function paintHand() { $('#xHandSeg').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.v === hand)); }
paintHand();
$('#xHandSeg').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || box.calib) return;
  if (boxSt.phase && boxSt.phase !== 'over' && phase === 'game') return; // maç sırasında el değişmez
  hand = b.dataset.v;
  store.set('hand', hand);
  box.setHand(hand);
  paintHand();
  client && client.send({ t: 'bxhand', hand });
  sendBoxCal();
  paintBoxCal();
});

const QUAL_TXT = { pose: 'Gard duruşun kalibrasyondakinden farklı görünüyor (telefonu farklı tutuyor olabilirsin).', punch: 'Son yumrukların çoğu tanınmadı.' };

/** Kalibrasyon kartı: ne zaman görünür? Lobide her zaman; maçta sadece raunt arasında, öneri varsa ya da kalibrasyonsuzsa. */
function paintBoxCal() {
  const inFight = phase === 'game' && boxSt.phase && boxSt.phase !== 'break' && boxSt.phase !== 'over' && !(boxSt.phase === 'intro' && !box.calibrated);
  const show = !!box.calib || (sport === 'boxing' && (phase === 'lobby' || !box.calibrated || (boxSt.phase === 'break' && !box.quality.ok)));
  $('#xCal').classList.toggle('hidden', !show || (inFight && !box.calib && box.calibrated));
  $('#xRecal').classList.toggle('hidden', !!box.calib || !box.calibrated || inFight);
  $('#xStartBtn').classList.toggle('hidden', phase !== 'lobby' || !!box.calib);
  $('#xHandBox').classList.toggle('hidden', !!box.calib || (phase === 'game' && boxSt.phase !== 'over'));
  if (box.calib) return;
  $('#xCalBar').style.width = '0%';
  $('#xCalDots').innerHTML = '';
  $('#xCalCancel').classList.add('hidden');
  $('#xCalBtn').classList.remove('hidden');
  if (!box.calibrated) {
    $('#xCalTitle').textContent = 'Kalibrasyon gerekli';
    $('#xCalStep').textContent = '~25 sn';
    $('#xCalText').innerHTML = 'Telefonu yumruğunda, maçtaki gibi sıkıca tut. Başlatınca <b>iPad ekranında resimli talimat</b> çıkar: sadece oraya bakıp figürü taklit et. Her adım bitince telefon titrer.';
    $('#xCalErr').textContent = '';
    $('#xCalBtn').textContent = 'Kalibrasyonu başlat';
  } else if (!box.quality.ok) {
    $('#xCalTitle').textContent = 'Kalibrasyon önerilir';
    $('#xCalStep').textContent = '';
    $('#xCalText').textContent = QUAL_TXT[box.quality.why] || '';
    $('#xCalErr').textContent = '';
    $('#xCalBtn').textContent = 'Şimdi kalibre et (~25 sn)';
  } else {
    $('#xCalTitle').textContent = `Kalibre edildi ✅ ${box.owner ? '· ' + box.owner : ''}`;
    $('#xCalStep').textContent = box.data && box.data.t ? new Date(box.data.t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
    $('#xCalText').textContent = 'Denemek için gard al, eğil, yumruk at: aşağıda neyin algılandığını görürsün. Telefonu farklı tutarsan yeniden kalibre et.';
    $('#xCalErr').textContent = '';
    $('#xCalBtn').classList.add('hidden');
  }
}

let lastStepIdx = -1;
function paintCalStep(st) {
  $('#xCal').classList.remove('hidden');
  $('#xCalBtn').classList.add('hidden');
  $('#xCalCancel').classList.remove('hidden');
  $('#xRecal').classList.add('hidden');
  $('#xStartBtn').classList.add('hidden');
  $('#xHandBox').classList.add('hidden');
  $('#xCalTitle').textContent = st.title;
  $('#xCalStep').textContent = `${st.idx + 1}/${st.n}`;
  $('#xCalText').textContent = st.text;
  $('#xCalErr').textContent = st.error || '';
  $('#xCalDots').innerHTML = CALIBRATION_STEPS.map((s, i) => `<i class="${i < st.idx ? 'done' : i === st.idx ? 'cur' : ''}"></i>`).join('');
  const f = st.kind === 'punch' ? st.count / st.need : st.hold || 0;
  $('#xCalBar').style.width = `${Math.round(f * 100)}%`;
  if (st.idx !== lastStepIdx) { if (lastStepIdx >= 0) vibrate([30, 50, 30]); lastStepIdx = st.idx; }
  else if (st.kind === 'punch' && st.count) vibrate(15);
  if (st.error) vibrate(150);
}

$('#xCalBtn').addEventListener('click', () => {
  if (phase === 'game' && boxSt.phase && !['break', 'intro', 'over'].includes(boxSt.phase)) return;
  lastStepIdx = -1;
  lastCalKey = '';
  box.startCalibration();
  sendBoxCal();
});
$('#xRecal').addEventListener('click', () => $('#xCalBtn').click());
$('#xCalCancel').addEventListener('click', () => { box.cancelCalibration(); sendBoxCal(); paintBoxCal(); });
$('#xStartBtn').addEventListener('click', () => client && client.send({ t: 'start' }));

function setHp(me, op, opName) {
  $('#xHp').classList.remove('hidden');
  if (me != null) $('#xHpMe').style.width = `${me}%`;
  if (op != null) $('#xHpOp').style.width = `${op}%`;
  if (opName) $('#xOpName').textContent = opName;
}

function onBoxPhase(msg) {
  if (phase === 'lobby') {
    boxSt.phase = null;
    $('#xBig').textContent = 'Boks 🥊';
    $('#xSub').textContent = 'Kalibrasyonu yap, sonra maçı başlat.';
    $('#xHp').classList.add('hidden');
    $('#xDbg').textContent = '';
  } else if (phase === 'game') {
    boxSt.training = !!msg.training;
    boxSt.phase = 'intro';
    $('#xBig').textContent = boxSt.training ? 'Pad antrenmanı 🎯' : 'Maç başlıyor 🥊';
    $('#xSub').textContent = box.calibrated ? 'Gard al!' : 'Önce kalibrasyonu tamamla: maç seni bekliyor.';
    $('#xHp').classList.toggle('hidden', boxSt.training);
  }
  sendBoxCal();
  paintBoxCal();
}

function onBoxMsg(msg) {
  setSportView('boxing');
  switch (msg.t) {
    case 'bxstate':
      boxSt.phase = msg.phase;
      if (msg.training) { boxSt.training = true; break; }
      setHp(msg.hp, msg.ophp, msg.op);
      if (msg.phase === 'intro') { $('#xBig').textContent = `${msg.round}. raunt · GARD AL!`; $('#xSub').textContent = `Rakip: ${msg.op}`; }
      else if (msg.phase === 'fight') { $('#xBig').textContent = 'BOKS! 🥊'; $('#xSub').textContent = `${msg.round}/${msg.rounds}. raunt · rakip ${msg.op}`; }
      else if (msg.phase === 'break') { $('#xBig').textContent = 'Raunt arası'; $('#xSub').textContent = box.quality.ok ? 'Nefeslen, kol aşağı değil gard yukarı 😉' : 'Kalibrasyon önerilir: aşağıdan yapabilirsin, maç seni bekler.'; }
      paintBoxCal();
      break;
    case 'bxguard':
      box.guardCheck(2.5);
      $('#xBig').textContent = 'GARD AL!';
      vibrate(30);
      break;
    case 'bxbreak':
      boxSt.phase = 'break';
      $('#xBig').textContent = `${msg.round}. raunt bitti`;
      $('#xSub').textContent = box.quality.ok ? `${msg.next}. raunt birazdan` : 'Kalibrasyon önerilir: aşağıdan yapabilirsin, maç seni bekler.';
      paintBoxCal();
      break;
    case 'bxres': {
      const what = TYPE_NAMES[msg.type] + (msg.body ? ' (gövde)' : '');
      const r = { hit: `İSABET${msg.counter ? ' · KARŞI!' : ''} −${Math.round(msg.dmg)}`, block: 'bloklandı', dodge: 'rakip sıyrıldı' }[msg.result];
      $('#xDbg').textContent = `${what}: ${r}`;
      if (msg.result === 'hit') vibrate(msg.counter ? [20, 30, 40] : 20);
      break;
    }
    case 'bxhit': {
      if (msg.result === 'hit') { vibrate(msg.dmg >= 10 ? [80, 40, 80] : 60); $('#xDbg').textContent = `Yedin: ${TYPE_NAMES[msg.type]} −${Math.round(msg.dmg)}`; }
      else $('#xDbg').textContent = msg.result === 'block' ? `${TYPE_NAMES[msg.type]} blokladın 🛡️` : `${TYPE_NAMES[msg.type]}tan sıyrıldın! Şimdi KARŞI vur!`;
      if (msg.hp != null) setHp(msg.hp, null);
      break;
    }
    case 'bxdown':
      if (msg.tko) { $('#xBig').textContent = msg.you ? 'TKO 😵' : 'Rakip TKO! 🏆'; break; }
      if (msg.you) { $('#xBig').textContent = `YERDESİN! ${msg.n || ''}`; $('#xSub').textContent = `Kalkmak için yumruk at: ${msg.have}/${msg.need}`; vibrate(msg.n ? 40 : [100, 50, 100]); }
      else { $('#xBig').textContent = `Rakip yerde! ${msg.n || ''}`; $('#xSub').textContent = 'Nötr köşede bekle…'; }
      break;
    case 'bxrej':
      $('#xDbg').textContent = { busy: 'Kol toparlanıyor: yumrukları biraz aralıklı at.', stun: 'Sersemledin! Bir an bekle.', phase: '' }[msg.why] || '';
      break;
    case 'bxcue':
      $('#xBig').textContent = msg.text;
      $('#xSub').textContent = msg.kind === 'attack' ? 'Yumruk at!' : 'Savun!';
      vibrate(15);
      break;
    case 'bxtres':
      $('#xBig').textContent = msg.ok ? `✅ +${msg.pts}` : '❌';
      $('#xSub').textContent = `Puan ${msg.score} · seri ${msg.streak}`;
      $('#xDbg').textContent = msg.ok ? (msg.react != null ? `Tepki ${msg.react} ms` : 'Doğru savunma')
        : msg.late ? 'Süre doldu: daha hızlı yumruk at' : msg.early ? `Savunma istendi, yumruk attın (${msg.got})` : `Algılanan: ${msg.got || '—'}`;
      if (!msg.ok) vibrate(120);
      break;
  }
}

/* ------------------------------------------------------------ yarış */

const wheel = new SteerWheel();
wheel.setSensitivity(sens);
// iOS ivmeölçeri yerçekimini ters işaretle verir (ekran yukarıyken z < 0); kumanda döndürme yönü için ilk tahmin
wheel.conv = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? -1 : 1;
$('#sens').addEventListener('input', (e) => wheel.setSensitivity(+e.target.value));
let wheelLast = 0;
window.addEventListener('devicemotion', (e) => {
  if (sport !== 'racing') return;
  const g = e.accelerationIncludingGravity;
  if (!g || g.x == null) return;
  const now = performance.now();
  const dt = wheelLast ? Math.min(0.1, (now - wheelLast) / 1000) : 1 / 60;
  wheelLast = now;
  const rr = e.rotationRate;
  wheel.onMotion([g.x, g.y, g.z || 0], rr && rr.alpha != null ? rr.alpha : null, dt);
});
const rc = { gas: false, brake: false, nitro: false, sent: '', sentAt: 0, started: false };
// çoklu dokunma: her düğme kendi parmaklarını sayar.
// Dokunmatikte touch olayları (golfteki ders: iOS pointercancel basılı tutmayı yarıda kesebiliyor).
function holdBtn(el, key) {
  const set = (on) => {
    if (on === rc[key]) return;
    rc[key] = on; el.classList.toggle('on', on);
    if (on && key !== 'brake') vibrate(8);
    sendRace(true);
  };
  if ('ontouchstart' in window) {
    const upd = (e) => { e.preventDefault(); set(e.targetTouches.length > 0); };
    for (const ev of ['touchstart', 'touchend', 'touchcancel']) el.addEventListener(ev, upd, { passive: false });
    el.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  } else {
    const ids = new Set();
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); ids.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch (x) { /* yok say */ } set(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, (e) => { ids.delete(e.pointerId); set(ids.size > 0); });
  }
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
holdBtn($('#rpGas'), 'gas');
holdBtn($('#rpBrake'), 'brake');
holdBtn($('#rpNitro'), 'nitro');
$('#rpCenter').addEventListener('click', () => { wheel.recenter(); vibrate(20); $('#rpBig').textContent = 'Direksiyon ortalandı ✅'; });
function sendRace(force = false) {
  if (!client || sport !== 'racing' || phase !== 'game') return;
  const msg = { t: 'rcin', s: Math.round(wheel.value * 100) / 100, g: rc.gas ? 1 : 0, b: rc.brake ? 1 : 0, n: rc.nitro ? 1 : 0 };
  const key = `${msg.s}|${msg.g}|${msg.b}|${msg.n}`;
  const now = performance.now();
  if (!force && key === rc.sent && now - rc.sentAt < 100) return;
  rc.sent = key; rc.sentAt = now;
  if (client.connected !== false) client.send(msg);
}
setInterval(() => {
  if (sport !== 'racing' || phase !== 'game') { if (wheel.locked) wheel.lock(false); return; }
  sendRace();
  const d = Math.max(-60, Math.min(60, wheel.deg));
  $('#rpWheel').style.transform = `rotate(${d.toFixed(1)}deg)`;
  $('#rpDeg').textContent = wheel.samples ? `${Math.round(wheel.value * 100)}%` : 'sensör yok';
  layoutRacePad();
}, 33);
// Ekran dik kilitliyse (iPhone yön kilidi) sayfa dikey kalır: telefon yan tutulduğunda kumandayı
// kendimiz 90° döndürürüz, FREN solda GAZ sağda olur. Dokunmalar CSS dönüşüyle doğru düğmeye gider.
let padRot = 0;
function layoutRacePad() {
  const pad = $('#racePad');
  const portrait = window.innerHeight > window.innerWidth;
  const heldUpright = wheel.heldUpright;
  const side = wheel.locked ? wheel.lockSide : wheel.side;
  const rot = portrait && wheel.samples > 10 && !heldUpright && side ? wheel.uiRot : 0;
  if (rot !== padRot) {
    padRot = rot;
    pad.classList.toggle('turned', rot !== 0);
    pad.style.setProperty('--rot', `${rot}deg`);
  }
  if (rot) { pad.style.width = `${window.innerHeight}px`; pad.style.height = `${window.innerWidth}px`; } else { pad.style.width = ''; pad.style.height = ''; }
  $('#rpRotate').classList.toggle('show', wheel.samples > 10 && heldUpright);
}
function onRacePhase() {
  rc.started = false;
  $('#rpBig').textContent = 'Telefonu yan çevir, düz tut';
  $('#rpPos').textContent = '–/6'; $('#rpLap').textContent = 'Tur –'; $('#rpKmh').textContent = '0 km/s';
  try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* yok say */ }
  // yarışta tutuş kilitlenir: sert direksiyon uyarı çıkarmaz, merkezi bozmaz
  setTimeout(() => { wheel.center(); wheel.lock(true); }, 300);
}
function onRaceState(msg) {
  if (sport !== 'racing') return;
  $('#rpPos').textContent = `${msg.pos}/${msg.n}`;
  $('#rpLap').textContent = msg.fin ? 'Bitti 🏁' : `Tur ${msg.lap}/${msg.laps}`;
  $('#rpKmh').textContent = `${msg.kmh} km/s`;
  $('#rpNitroBar').style.width = `${Math.round((msg.nitro || 0) * 100)}%`;
  $('#rpNitro').classList.toggle('empty', !(msg.nitro > 0.01));
}
const fmtT = (t) => { const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
function onRaceEvent(msg) {
  if (sport !== 'racing') return;
  const big = $('#rpBig');
  switch (msg.k) {
    case 'cd':
      if (msg.n === 3) wheel.recenter(); // geri sayım başında düz tutuşu merkez al
      big.textContent = String(msg.n); vibrate(30); break;
    case 'go': big.textContent = 'BAŞLA! 🏁'; vibrate(120); break;
    case 'lap': big.textContent = `${msg.final ? 'SON TUR!' : `Tur ${msg.lap}/${msg.laps}`} · ${fmtT(msg.time)}${msg.best ? ' ⭐' : ''}`; vibrate([30, 40, 30]); break;
    case 'pick': big.textContent = '+ NİTRO 🔥'; vibrate(25); break;
    case 'boost': vibrate(40); break;
    case 'hit': vibrate(Math.round(30 + msg.v * 90)); break;
    case 'wrong': if (msg.on) { big.textContent = '⚠️ TERS YÖN'; vibrate([80, 60, 80]); } else big.textContent = ''; break;
    case 'fin': big.textContent = `🏁 ${msg.place}. oldun · ${fmtT(msg.time)}`; vibrate([50, 80, 50, 80, 120]); break;
  }
}

/* --------------------------------------------------- ekran açık kalsın */
let wakeLock = null;
async function keepAwake() {
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* desteklenmiyor */ }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && client) keepAwake(); });

watchVersion(() => showUpdateBanner('Yeni sürüm yayınlandı: yenile, sonra yeniden bağlan.'));
