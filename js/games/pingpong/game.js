// Masa tenisi oyun motoru (render'dan bağımsız, node'da test edilir).
// Tenis motorundan uyarlandı: zamanlama penceresi, her topa tek hak, gecikmeli vuruşu geri sarma, CPU.
// Ek olarak: falso (topspin / kesme) gerçek fizikle uçuşu değiştirir, raket açısı kalkış açısını değiştirir.
import {
  HALF_L, HALF_W, TABLE_H, STEP, teamSign, rightSign, DIFFICULTY, FACE_LEVELS, FACE_GAIN, idealFace,
} from './constants.js';
import { makeBall, stepBall, predict, solveShot, solveServe } from './ball.js';
import { PPScore } from './scoring.js';

const gauss = () => {
  let u = 0, v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const DEG = Math.PI / 180;

// Zamanlama (saniye). Negatif = erken. Ayrıntı docs/oyunlar/masatenisi.md
export const PP = {
  EARLY_WINDOW: 0.24,   // bundan erken: ıska (o topa hakkın yanar)
  LATE_WINDOW: 0.17,    // bundan geç: ıska
  SWING_IGNORE: 0.75,   // temastan bu kadar önceki sallamalar yok sayılır (önceki vuruşun devamı)
  TIMING_SCALE: 0.12,   // bu kadar erken/geç => tam köşe
  MAX_AGE: 0.3,         // en fazla bu kadar gecikmiş vuruş geri sarılarak işlenir
  REACH: 0.7,
  LATE_REACH: 1.3,
  TOSS_VY: 2.4,
  TOSS_IDEAL: 0.45,     // atıştan sonra ideal servis vuruşu anı
  BACK: 0.75,           // oyuncunun masanın arkasındaki bekleme mesafesi
  HUMAN_SPEED: 2.8,     // m/s — insan karakterin koşusu (tutuşa göre yerleşme ancak yetişebildiği kadar)
  GRIP_BIAS: 0.6,       // tutuşun tarafı bu kadar puan avantajlı (yetişebiliyorsa o taraftan vurur)
  AIM_TIMING: 0.25,     // telefon nişanı varken zamanlamanın yöne katkısı
  REPLAN_MIN: 0.14,     // sn — temasa bundan az kala tutuş değişse de yeniden planlanmaz
};

const SPIN_NAMES = { top: 'Topspin', back: 'Kesme', flat: 'Düz', smash: 'Smaç' };

/**
 * players: [{ name, color, hand:'R'|'L', human, team:0|1, slot:0|1, cid }]
 * opts: mode '1v1'|'2v2', format 'p6'|'p11'|'bo3', difficulty, face 'easy'|'normal'|'hard', training
 */
export class PingPongGame {
  constructor({ mode = '1v1', players, format = 'p11', difficulty = 'normal', face = 'normal', training = false }) {
    this.training = training;
    this.mode = mode;
    this.doubles = mode === '2v2' && !training;
    this.skill = (DIFFICULTY[difficulty] || DIFFICULTY.normal).skill;
    this.faceTol = (FACE_LEVELS[face] || FACE_LEVELS.normal).tol;
    this.listeners = {};
    this.time = 0;
    this.acc = 0;
    this.ball = makeBall();
    this.ballVisible = false;

    this.players = players.map((p, i) => {
      const sg = teamSign(p.team);
      const homeX = this.homeXFor(p);
      return {
        ...p, idx: i,
        x: homeX, z: sg * (HALF_L + PP.BACK), vx: 0, vz: 0,
        tx: homeX, tz: sg * (HALF_L + PP.BACK), homeX, homeZ: sg * (HALF_L + PP.BACK),
        speed: p.human ? PP.HUMAN_SPEED : 2.6 + this.skill * 1.2,
        grip: null, paddleQ: null,
        plan: null, pending: null,
        anim: { swingStart: -10, swingType: 'fh', runPhase: 0, moving: 0, celebrate: -10, sad: -10, tossT: null },
      };
    });
    const t0 = this.players.filter((p) => p.team === 0).sort((a, b) => a.slot - b.slot);
    const t1 = this.players.filter((p) => p.team === 1).sort((a, b) => a.slot - b.slot);
    this.teams = [t0, t1];
    this.teamNames = this.teams.map((t) => t.map((p) => p.name).join(' & '));
    const order = training ? [t1[0].idx, t0[0].idx] : this.doubles ? [t0[0], t1[0], t0[1], t1[1]].map((p) => p.idx) : [t0[0].idx, t1[0].idx];
    this.score = new PPScore(format, this.teamNames, order);
    if (training) for (const p of t1) p.speed = 6;

    this.phase = 'intro';
    this.phaseT = 0;
    this.rally = null;
    this.hist = [];
    this.lastKmh = 0;
    this.stats = { rallyLen: 0, longestRally: 0, aces: [0, 0] };
    this.streak = 0;
    this.bestStreak = 0;
  }

  homeXFor(p) {
    if (this.mode !== '2v2' || this.training) return 0;
    return rightSign(p.team) * (p.slot === 0 ? 0.45 : -0.45);
  }

  on(type, fn) { (this.listeners[type] ||= []).push(fn); }
  emit(type, data) { (this.listeners[type] || []).forEach((f) => f(data)); }

  get server() { return this.players[this.score.serverIndex()]; }
  get receiver() { return this.players[this.score.receiverIndex()]; }

  /* ------------------------------------------------------------ dış giriş */

  /** İnsan vuruşu. spin: 'top'|'back'|'flat', face: raket açısı (°, + açık) ya da null. age: gecikme (sn) */
  /**
   * İnsan vuruşu. stroke: telefonla yapılan vuruş türü 'fh'|'bh' (yoksa kontrol edilmez),
   * aim: telefonun ölçtüğü nişan −1 (sol) .. +1 (sağ) (yoksa yön zamanlamadan).
   */
  swing(playerIdx, { power = 0.6, spin = 'flat', face = null, stroke = null, aim = null } = {}, age = 0) {
    const p = this.players[playerIdx];
    if (!p) return;
    const ts = this.time - age;
    const params = {
      power: clamp(+power || 0.6, 0, 1.2), spin: ['top', 'back', 'flat'].includes(spin) ? spin : 'flat',
      face: Number.isFinite(face) ? face : null,
      stroke: stroke === 'fh' || stroke === 'bh' ? stroke : null,
      aim: Number.isFinite(aim) ? clamp(aim, -1, 1) : null,
    };
    if (params.stroke) this.setGrip(playerIdx, params.stroke, { fromSwing: true });

    if (this.phase === 'serve_ready' && p === this.server && !this.training) { this.toss(age); return; }
    if (this.phase === 'toss' && p === this.server) {
      const dt = ts - this.tossT - PP.TOSS_IDEAL;
      if (dt > -0.3 && dt < 0.26 && this.ball.y > TABLE_H + 0.02) this.hitServe(p, { dt, ...params });
      else { this.startSwingAnim(p, 'fh'); this.emit('swing', { player: p.idx, result: 'miss' }); }
      return;
    }
    if (this.phase !== 'rally') { this.startSwingAnim(p, 'fh'); return; }

    const plan = p.plan;
    if (!plan) { this.startSwingAnim(p, 'fh'); this.emit('swing', { player: p.idx, result: 'miss' }); return; }
    const rel = ts - plan.t;
    if (plan.burned) { this.startSwingAnim(p, plan.side); return; }
    if (rel < -PP.SWING_IGNORE) return;
    if (rel < -PP.EARLY_WINDOW) {
      plan.burned = true;
      this.startSwingAnim(p, plan.side);
      this.emit('swing', { player: p.idx, result: 'early' });
      return;
    }
    plan.burned = true;
    // ters tutuş: top backhand'ine geldi ama forehand salladın (ya da tersi) → ıska
    if (params.stroke && plan.side !== 'sm' && params.stroke !== plan.side) {
      this.startSwingAnim(p, params.stroke);
      this.emit('swing', { player: p.idx, result: 'wrongside', need: plan.side });
      return;
    }
    const hp = { rel, ...params };
    if (rel <= 0) {
      if (this.time < plan.t) {
        p.pending = hp;
        this.startSwingAnim(p, plan.side, plan.t - 0.12);
        return;
      }
      if (this.retroHit(p, plan.t, hp)) return;
    } else if (rel <= PP.LATE_WINDOW) {
      if (this.time - ts > 0.02) { if (this.retroHit(p, ts, hp)) return; }
      else if (this.inReach(p, PP.LATE_REACH)) { this.doHit(p, hp); return; }
    }
    this.startSwingAnim(p, plan.side);
    this.emit('swing', { player: p.idx, result: 'late' });
  }

  /** Gecikmeli gelen vuruşu topun geçmiş konumundan uygula, bugüne kadar yeniden simüle et. */
  retroHit(p, at, params) {
    let snap = null;
    for (let i = this.hist.length - 1; i >= 0; i--) { if (this.hist[i].t <= at + 1e-6) { snap = this.hist[i]; break; } }
    if (!snap) return false;
    const cur = this.ball;
    this.ball = { ...snap.b };
    if (!this.inReach(p, PP.LATE_REACH)) { this.ball = cur; return false; }
    const elapsed = this.time - snap.t;
    this.doHit(p, params, null, { skipPlan: true });
    const n = Math.round(elapsed / STEP);
    for (let i = 0; i < n && this.phase === 'rally'; i++) this.advanceBall(STEP);
    if (this.phase === 'rally') this.planReturn();
    return true;
  }

  contactOffset(p, side) {
    const r = rightSign(p.team), sg = teamSign(p.team);
    if (side === 'sm') return { x: (p.hand === 'L' ? -1 : 1) * r * 0.22, z: -sg * 0.3 };
    const hs = p.hand === 'L' ? -1 : 1;
    return { x: (side === 'fh' ? 1 : -1) * hs * r * 0.42, z: -sg * 0.28 };
  }

  inReach(p, reach = PP.REACH) {
    const b = this.ball;
    const side = p.plan ? p.plan.side : 'fh';
    const o = this.contactOffset(p, side);
    return Math.hypot(b.x - (p.x + o.x), b.z - (p.z + o.z)) < reach && b.y > TABLE_H - 0.25 && b.y < TABLE_H + 1.3 && Math.sign(b.z) === teamSign(p.team);
  }

  /* ----------------------------------------------------------- döngü */

  update(dt) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= STEP) { this.acc -= STEP; this.tick(STEP); }
  }

  tick(dt) {
    this.time += dt;
    this.phaseT += dt;
    switch (this.phase) {
      case 'intro':
        // hold: kalibrasyon bekleniyor (host ayarlar)
        if (this.phaseT > 2.0 && !this.hold) this.setupServe();
        break;
      case 'serve_ready': {
        const s = this.server;
        this.holdBall(s);
        if (this.training && this.phaseT > 1.0) { this.feed(); break; }
        if (!s.human && this.phaseT > 1.2) this.toss();
        break;
      }
      case 'toss': {
        stepBall(this.ball, dt, null);
        const s = this.server;
        if (!s.human && !this.cpuServeDone && this.time - this.tossT >= this.cpuServeAt) {
          this.cpuServeDone = true;
          this.hitServe(s, { dt: this.cpuServeAt - PP.TOSS_IDEAL, power: lerp(0.3, 0.9, Math.random()), spin: Math.random() < 0.5 ? 'back' : Math.random() < 0.5 ? 'top' : 'flat', face: null, cpu: true });
          break;
        }
        if (this.ball.vy < 0 && this.ball.y < TABLE_H - 0.05) {
          this.phase = 'serve_ready';
          this.phaseT = 0.5;
          this.emit('call', { text: 'Tekrar at', kind: 'info', short: true });
        }
        break;
      }
      case 'rally':
        this.tickRally(dt);
        break;
      case 'point_over':
        this.tickBallFree(dt);
        if (this.phaseT > this.pointPause) this.afterPoint();
        break;
      case 'match_over':
        this.tickBallFree(dt);
        break;
    }
    this.movePlayers(dt);
  }

  tickBallFree(dt) {
    if (!this.ballVisible) return;
    const ev = [];
    stepBall(this.ball, dt, ev);
    for (const e of ev) this.emitBallEvent(e, true);
  }

  emitBallEvent(e, quiet = false) {
    if (e.type === 'table') this.emit('bounce', { ...e, quiet: quiet && e.n > 3 });
    else if (e.type === 'net') this.emit('net', e);
    else if (e.type === 'floor') this.emit('floor', e);
  }

  /* ------------------------------------------------------------- servis */

  setupServe() {
    const s = this.server;
    const r = this.receiver;
    for (const p of this.players) {
      p.plan = null; p.pending = null;
      p.x = p.tx = p.homeX; p.z = p.tz = p.homeZ; p.vx = p.vz = 0;
    }
    const sg = teamSign(s.team);
    // çiftlerde servis sağ yarıdan atılır, karşılayan da kendi sağında durur
    const sx = this.doubles ? rightSign(s.team) * 0.35 : (s.hand === 'L' ? 1 : -1) * rightSign(s.team) * 0.15;
    s.x = s.tx = sx; s.z = s.tz = sg * (HALF_L + 0.35);
    if (this.doubles) {
      r.x = r.tx = rightSign(r.team) * 0.35;
      for (const p of this.players) {
        if (p !== s && p !== r) { p.x = p.tx = -rightSign(p.team) * 0.7; p.z = p.tz = teamSign(p.team) * (HALF_L + 1.1); }
      }
    }
    this.ballVisible = true;
    this.holdBall(s);
    this.phase = 'serve_ready';
    this.phaseT = 0;
    this.emit('serve_ready', { server: s.idx, receiver: r.idx });
  }

  holdBall(s) {
    const r = rightSign(s.team), hs = s.hand === 'L' ? -1 : 1;
    Object.assign(this.ball, {
      ...makeBall(),
      x: s.x - r * hs * 0.2, y: TABLE_H + 0.18, z: s.z - teamSign(s.team) * 0.22,
    });
  }

  toss(age = 0) {
    if (this.phase !== 'serve_ready') return;
    const s = this.server;
    Object.assign(this.ball, { ...makeBall(), x: this.ball.x, y: TABLE_H + 0.2, z: this.ball.z, vy: PP.TOSS_VY });
    this.phase = 'toss';
    this.phaseT = 0;
    this.tossT = this.time - age;
    for (let t = 0; t < age - 1e-6; t += STEP) stepBall(this.ball, STEP, null);
    this.cpuServeDone = false;
    this.cpuServeAt = PP.TOSS_IDEAL + gauss() * 0.06 * (1 - this.skill);
    s.anim.tossT = this.time;
    this.emit('toss', { server: s.idx });
  }

  /** Servis: dt = ideal andan sapma (sn). Önce kendi yarı sahaya, sonra rakip yarı sahaya. */
  hitServe(s, { dt, power, spin, face, cpu = false }) {
    const quality = clamp(1 - Math.abs(dt) / 0.3, 0, 1);
    const st = s.team, rt = 1 - st, sg = teamSign(st);
    const ownS = spin === 'back' ? -(0.4 + 0.4 * power) : spin === 'top' ? 0.35 + 0.35 * power : 0.05;
    const aimT = clamp(dt / 0.18, -1, 1); // erken => orta, geç => geniş
    let tx, tz;
    if (this.doubles) tx = rightSign(rt) * lerp(0.12, HALF_W - 0.12, (aimT + 1) / 2);
    else tx = (s.hand === 'L' ? -1 : 1) * rightSign(st) * aimT * (HALF_W - 0.15);
    tx += gauss() * (0.04 + (1 - quality) * 0.12);
    tz = -sg * (lerp(0.45, HALF_L - 0.15, clamp(power, 0, 1)) + gauss() * (0.04 + (1 - quality) * 0.1));
    tz = -sg * clamp(Math.abs(tz), 0.3, HALF_L - 0.06);
    tx = clamp(tx, -(HALF_W - 0.05), HALF_W - 0.05);
    if (this.doubles) tx = rightSign(rt) * Math.max(0.06, tx * rightSign(rt));

    let faultP = quality < 0.15 ? 0.25 : quality < 0.4 ? 0.08 : 0.02;
    if (cpu) faultP = 0.03 + (1 - this.skill) * 0.05;
    if (Math.random() < faultP) {
      if (Math.random() < 0.5) tz = -sg * (HALF_L + 0.15 + Math.random() * 0.4);
      else tx = Math.sign(tx || 1) * (HALF_W + 0.08 + Math.random() * 0.3);
    }
    const b = this.ball;
    const from = { x: b.x, y: b.y, z: b.z };
    const z1 = sg * (HALF_L - 0.28);
    const f = (z1 - from.z) / (tz - from.z);
    const x1 = from.x + (tx - from.x) * f;
    let v = solveServe(from, x1, z1, tx, tz, ownS);
    let faceInfo = null;
    if (!cpu && face != null) { faceInfo = this.faceEffect(face, 0, ownS); v = tilt(v, faceInfo.delta); }
    Object.assign(b, { ...makeBall(), ...from, vx: v.vx, vy: v.vy, vz: v.vz, s: ownS });
    this.lastKmh = Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6);
    this.startSwingAnim(s, 'fh', this.time - 0.12);
    s.anim.tossT = null;
    const r = this.receiver;
    const seq = this.doubles ? [s, r, this.partner(s), this.partner(r)] : [s, r];
    this.rally = { lastTeam: st, lastPlayer: s.idx, serve: true, hits: 1, seq: this.training ? null : seq.map((p) => p.idx) };
    this.stats.rallyLen = 1;
    this.phase = 'rally';
    this.phaseT = 0;
    this.hist = [];
    this.emit('hit', { player: s.idx, power, spin, serve: true, kmh: this.lastKmh, quality, face: faceInfo });
    this.emit('swing', { player: s.idx, result: 'hit', quality, face: faceInfo, spin });
    this.planReturn();
  }

  partner(p) { return this.teams[p.team].find((q) => q !== p) || p; }

  /** Antrenman: top makinesi rahat bir top atar */
  feed() {
    const m = this.teams[1][0];
    const tgt = this.teams[0][(Math.random() * this.teams[0].length) | 0];
    const b = this.ball;
    const from = { x: m.x, y: TABLE_H + 0.3, z: -(HALF_L + 0.2) };
    const r = Math.random();
    const s = r < 0.45 ? 0.5 : r < 0.75 ? -0.5 : 0.1;
    const tx = clamp(tgt.homeX * 0.4 + (Math.random() - 0.5) * 1.0, -HALF_W + 0.15, HALF_W - 0.15);
    const tz = 0.75 + Math.random() * 0.45;
    const v = solveShot(from, tx, tz, 4.2 + Math.random() * 1.6, s, 0.05);
    Object.assign(b, { ...makeBall(), ...from, vx: v.vx, vy: v.vy, vz: v.vz, s });
    this.startSwingAnim(m, 'fh', this.time - 0.12);
    this.rally = { lastTeam: 1, lastPlayer: m.idx, serve: false, hits: 1, seq: null };
    this.stats.rallyLen = 0;
    this.hist = [];
    this.phase = 'rally';
    this.phaseT = 0;
    this.emit('hit', { player: m.idx, power: 0.4, spin: s > 0.3 ? 'top' : s < -0.3 ? 'back' : 'flat', quality: 1, kmh: Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6) });
    this.planReturn();
  }

  /* ----------------------------------------------------------- vuruş */

  /** Raket açısının etkisi: tolerans dışındaki sapma kalkış açısını değiştirir */
  faceEffect(face, sIn, sOwn) {
    const ideal = idealFace(sIn, sOwn);
    const err = face - ideal;
    const excess = Math.sign(err) * Math.max(0, Math.abs(err) - this.faceTol);
    return {
      face: Math.round(face), ideal: Math.round(ideal), err: Math.round(err),
      verdict: excess > 0 ? 'open' : excess < 0 ? 'closed' : 'ok',
      delta: FACE_GAIN * excess,
    };
  }

  doHit(p, { rel = 0, power = 0.6, spin = 'flat', face = null, aim: aimIn = null }, cpuAim = null, opts = {}) {
    const plan = p.plan;
    const side = plan ? plan.side : 'fh';
    const b = this.ball;
    const sg = teamSign(p.team);
    let aim, quality;
    if (cpuAim) { aim = cpuAim.aim; quality = cpuAim.quality; }
    else {
      const tn = clamp(rel / PP.TIMING_SCALE, -1, 1);
      const hs = p.hand === 'L' ? -1 : 1;
      const timingAim = tn * (side === 'bh' ? -1 : 1) * hs;
      // telefon nişanı varsa yönü o belirler, zamanlama biraz katkı verir
      aim = aimIn != null ? aimIn * (1 - PP.AIM_TIMING * 0.4) + timingAim * PP.AIM_TIMING : timingAim;
      aim = clamp(aim + gauss() * 0.06, -1, 1);
      quality = clamp(1 - Math.abs(rel) / (rel < 0 ? PP.EARLY_WINDOW : PP.LATE_WINDOW), 0, 1);
    }
    const smash = side === 'sm' && power > 0.55;
    const kind = smash ? 'smash' : spin;
    const pw = clamp(power, 0, 1);
    const sIn = b.s;
    const ownS = kind === 'top' ? 0.45 + 0.5 * pw : kind === 'back' ? -(0.35 + 0.45 * pw) : kind === 'smash' ? 0.15 : 0.08;
    const r = rightSign(p.team);

    let ax = aim * (HALF_W - 0.14) + gauss() * (0.03 + (1 - quality) * 0.12);
    let depth = (kind === 'back' ? 0.35 + 0.6 * pw : 0.45 + 0.8 * pw) + gauss() * (0.04 + (1 - quality) * 0.12);
    ax = clamp(ax, -(HALF_W - 0.05), HALF_W - 0.05);
    depth = clamp(depth, 0.25, HALF_L - 0.06);

    let errP = quality < 0.2 ? 0.25 : quality < 0.45 ? 0.07 : 0.01;
    if (this.training && !p.human) errP = 0;
    if (pw > 0.92 && quality < 0.6) errP += 0.06;
    let errKind = null;
    if (Math.random() < errP) {
      const k = Math.random();
      if (k < 0.4) { depth = HALF_L + 0.12 + Math.random() * 0.4; errKind = 'long'; }
      else if (k < 0.7) { ax = Math.sign(ax || (Math.random() - 0.5)) * (HALF_W + 0.08 + Math.random() * 0.3); errKind = 'wide'; }
      else errKind = 'net';
    }
    const tx = r * ax;
    const tz = -sg * depth;
    const h = kind === 'smash' ? 10 + 4 * pw : kind === 'top' ? 4.5 + 5.5 * pw : kind === 'back' ? 3.2 + 2 * pw : 4.2 + 4.8 * pw;
    let v = solveShot({ x: b.x, y: b.y, z: b.z }, tx, tz, h, ownS, kind === 'smash' ? 0.02 : 0.04 + (1 - pw) * 0.05);
    let faceInfo = null;
    if (!cpuAim && face != null && kind !== 'smash') { faceInfo = this.faceEffect(face, sIn, ownS); v = tilt(v, faceInfo.delta); }
    if (errKind === 'net') v = tilt(v, -14);
    Object.assign(b, { ...makeBall(), x: b.x, y: b.y, z: b.z, vx: v.vx, vy: v.vy, vz: v.vz, s: ownS });

    this.rally.serve = false;
    this.rally.lastTeam = p.team;
    this.rally.lastPlayer = p.idx;
    this.rally.hits++;
    this.stats.rallyLen++;
    if (p.anim.swingStart < this.time - 0.25) this.startSwingAnim(p, smash ? 'sm' : side, this.time - 0.12);
    p.pending = null;
    for (const q of this.players) { q.plan = null; q.pending = null; }
    this.hist = [];
    const kmh = Math.round(Math.hypot(v.vx, v.vy, v.vz) * 3.6);
    this.emit('hit', { player: p.idx, power: pw, spin: kind, quality, smash, kmh, face: faceInfo });
    this.emit('swing', { player: p.idx, result: 'hit', quality, rel: cpuAim ? null : rel, smash, face: faceInfo, spin: kind });
    if (p.human) { this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak); }
    if (!opts.skipPlan) this.planReturn();
  }

  startSwingAnim(p, type, at = this.time) {
    p.anim.swingStart = at;
    p.anim.swingType = type;
  }

  /* ----------------------------------------------------------- ralli */

  tickRally(dt) {
    for (const p of this.players) {
      if (!p.plan) continue;
      if (this.time >= p.plan.t - 1e-6) {
        if (p.human) {
          if (p.pending) {
            if (this.inReach(p)) this.doHit(p, p.pending);
            else { p.pending = null; this.emit('swing', { player: p.idx, result: 'miss' }); }
            return;
          }
          if (this.time > p.plan.t + PP.LATE_WINDOW + PP.MAX_AGE + 0.02) {
            p.plan = null;
            this.emit('cue', { player: p.idx, on: false });
          }
        } else if (!p.plan.cpuMiss) {
          if (this.inReach(p)) { this.cpuHit(p); return; }
          p.plan = null;
        } else {
          this.startSwingAnim(p, p.plan.side);
          p.plan = null;
        }
      }
    }
    this.hist.push({ t: this.time, b: { ...this.ball } });
    if (this.hist.length > 150) this.hist.shift();
    this.advanceBall(dt);
  }

  advanceBall(dt) {
    const ev = [];
    stepBall(this.ball, dt, ev);
    for (const e of ev) {
      this.emitBallEvent(e);
      if (this.phase !== 'rally') continue;
      if (e.type === 'table') this.onTable(e);
      else if (e.type === 'net' && !e.cord) {
        for (const q of this.players) { q.plan = null; q.pending = null; }
        this.endPoint(1 - this.rally.lastTeam, 'net');
      } else if (e.type === 'floor') this.onFloor(e);
    }
    if (this.phase === 'rally' && (this.ball.dead || this.phaseT > 8)) this.endPoint(1 - this.rally.lastTeam, 'out');
  }

  /** Masaya sekme kuralları */
  onTable(e) {
    const R = this.rally;
    const hitter = R.lastTeam, rt = 1 - hitter;
    const n = e.n;
    if (R.serve) {
      if (n === 1) {
        if (e.side !== hitter || (this.doubles && e.x * rightSign(hitter) < -0.01)) { this.fault('serve', e); return; }
        return;
      }
      if (n === 2) {
        if (e.side !== rt || (this.doubles && e.x * rightSign(rt) < -0.01)) { this.fault('serve', e); return; }
        if (this.ball.netTouch) { this.letServe(e); return; }
        this.emit('landing', { x: e.x, z: e.z, in: true });
        return;
      }
      if (e.side === rt) this.endPoint(hitter, 'ace');
      else this.endPoint(rt, 'own');
      return;
    }
    if (n === 1) {
      if (e.side === hitter) { this.emit('landing', { x: e.x, z: e.z, in: false }); this.endPoint(rt, 'own'); return; }
      this.emit('landing', { x: e.x, z: e.z, in: true });
      return;
    }
    // ikinci sekme: karşı taraf vuramadı
    this.endPoint(hitter, 'winner');
  }

  onFloor(e) {
    const R = this.rally, hitter = R.lastTeam, rt = 1 - hitter;
    const b = this.ball;
    const valid = R.serve ? b.tableBounces >= 2 : b.tableBounces >= 1 && b.lastSide === rt;
    if (valid) { this.endPoint(hitter, R.serve ? 'ace' : 'winner'); return; }
    this.emit('landing', { x: e.x, z: e.z, in: false, floor: true });
    this.endPoint(rt, R.serve ? 'serve' : 'out');
  }

  fault(kind, e) {
    if (e) this.emit('landing', { x: e.x, z: e.z, in: false });
    this.endPoint(1 - this.rally.lastTeam, kind);
  }

  letServe() {
    for (const q of this.players) { q.plan = null; q.pending = null; }
    this.phase = 'point_over';
    this.phaseT = 0;
    this.pointPause = 1.4;
    this.pendingResult = null;
    this.emit('call', { text: 'File — tekrar (let)', kind: 'info' });
  }

  endPoint(team, reason) {
    if (this.phase !== 'rally') return;
    for (const q of this.players) {
      if (q.plan) this.emit('cue', { player: q.idx, on: false });
      q.plan = null; q.pending = null;
    }
    if (this.training) {
      const streak = this.streak;
      this.streak = 0;
      this.phase = 'point_over';
      this.phaseT = 0;
      this.pointPause = 1.2;
      this.pendingResult = null;
      this.emit('train_point', { streak, best: this.bestStreak, reason, won: team === 0 });
      return;
    }
    if (reason === 'ace') this.stats.aces[team]++;
    this.stats.longestRally = Math.max(this.stats.longestRally, this.stats.rallyLen);
    const res = this.score.award(team);
    const reasonText = { out: 'Dışarı!', net: 'File!', own: 'Kendi yarı sahana!', serve: 'Servis hatası!', ace: 'Servis sayısı!', winner: 'Sayı!' }[reason] || '';
    for (const p of this.teams[team]) p.anim.celebrate = this.time;
    for (const p of this.teams[1 - team]) p.anim.sad = this.time;
    this.phase = 'point_over';
    this.phaseT = 0;
    this.pointPause = res.matchWon ? 3 : res.gameWon ? 2.8 : 1.9;
    this.pendingResult = res;
    this.emit('point', { team, reason, reasonText, res, rally: this.stats.rallyLen, score: this.snapshot() });
  }

  afterPoint() {
    const res = this.pendingResult;
    if (res && res.matchWon) {
      this.phase = 'match_over';
      this.phaseT = 0;
      for (const p of this.teams[res.team]) p.anim.celebrate = this.time + 0.01;
      this.emit('match_over', { team: res.team, name: this.teamNames[res.team], score: this.snapshot(), stats: this.stats });
      return;
    }
    this.setupServe();
  }

  /* ---------------------------------------------------- planlama / AI */

  /** Sıradaki vurucu (çiftlerde sırayla) */
  nextHitters(rt) {
    const R = this.rally;
    if (R.seq && R.seq.length === 4) return [this.players[R.seq[R.hits % 4]]];
    return this.teams[rt];
  }

  planReturn() {
    const R = this.rally;
    const rt = 1 - R.lastTeam, rs = teamSign(rt);
    const pred = predict(this.ball, 2.5);
    this.pred = null;
    const tb = pred.events.filter((e) => e.type === 'table');
    const need = R.serve ? 2 : 1;
    const land = tb[need - 1];
    const validLand = land && land.side === rt && (!R.serve || (tb[0].side === R.lastTeam)) && !pred.events.some((e) => e.type === 'net' && !e.cord && e.t < land.t);
    if (land && validLand) this.emit('predict', { x: land.x, z: land.z, team: R.lastTeam });
    if (!validLand || (R.serve && this.ball.netTouch)) {
      for (const p of this.players) this.sendHome(p);
      return;
    }
    let best = null;
    for (const p of this.nextHitters(rt)) {
      const c = this.bestCandidate(p, pred.path, rs, land.t);
      this.pred = { path: pred.path, tLand: land.t, rs, t0: this.time };
      if (!c) continue;
      const score = c.late > 0 ? 100 + c.late : c.t;
      if (!best || score < best.score) best = { p, c, score };
    }
    for (const p of this.players) if (!best || p !== best.p) this.sendHome(p);
    if (!best) return;
    const { p, c } = best;
    let cpuMiss = false;
    if (!p.human) {
      const missChance = this.training ? (c.late > 0 ? 1 : 0) : 0.04 + (1 - this.skill) * 0.1 + (c.late > 0 ? 1 : 0);
      cpuMiss = Math.random() < missChance;
    }
    p.plan = { t: this.time + c.t, side: c.side, bx: c.x, by: c.y, bz: c.z, cpuMiss };
    p.tx = c.bodyX;
    p.tz = c.bodyZ;
    if (p.human) this.emit('cue', { player: p.idx, on: true, eta: c.t, side: c.side });
  }

  /**
   * Tutuş değişti (telefondan canlı). İnsan oyuncuya gelen topun planı, temasa yeterince zaman varsa,
   * yeni tutuşun tarafına göre yeniden yapılır (karakter o tarafa yerleşmeye çalışır).
   */
  setGrip(idx, grip, { fromSwing = false } = {}) {
    const p = this.players[idx];
    if (!p || (grip !== 'fh' && grip !== 'bh')) return;
    const was = p.grip;
    p.grip = grip;
    if (fromSwing || was === grip || !p.human || !p.plan || p.plan.burned || !this.pred || this.phase !== 'rally') return;
    if (p.plan.t - this.time < PP.REPLAN_MIN) return;
    const off = this.time - this.pred.t0;
    const path = this.pred.path.filter((q) => q.t > off + 0.02).map((q) => ({ ...q, t: q.t - off }));
    const c = this.bestCandidate(p, path, this.pred.rs, this.pred.tLand - off);
    if (!c || c.side === p.plan.side) return;
    Object.assign(p.plan, { t: this.time + c.t, side: c.side, bx: c.x, by: c.y, bz: c.z });
    p.tx = c.bodyX; p.tz = c.bodyZ;
    this.emit('cue', { player: p.idx, on: true, eta: c.t, side: c.side, replan: true });
  }

  /** Canlı raket yönelimi (oyuncu çerçevesinde; renderer okur) */
  setPaddle(idx, q, grip) {
    const p = this.players[idx];
    if (!p) return;
    if (Array.isArray(q) && q.length === 4 && q.every(Number.isFinite)) { p.paddleQ = q; p.paddleT = this.time; }
    if (grip) this.setGrip(idx, grip);
  }

  bestCandidate(p, path, rs, tLand) {
    const reaction = p.human ? 0.1 : 0.16 - this.skill * 0.08;
    let best = null, bestScore = Infinity, fallback = null, fallbackLate = Infinity;
    for (let i = 0; i < path.length; i += 2) {
      const s = path[i];
      if (s.t <= tLand + 0.02) continue;          // önce kendi tarafına sekmeli
      if (s.net || s.floor) break;
      if (s.tb > (this.rally.serve ? 2 : 1)) break; // ikinci sekme: geç
      if (Math.sign(s.z) !== rs) continue;
      if (Math.abs(s.z) < HALF_L - 0.45) continue;   // masanın üstünde çok içeride: uzanamaz
      const hy = s.y - TABLE_H;
      if (hy < 0.04 || hy > 0.9) continue;
      const high = hy > 0.42 && !this.rally.serve;
      for (const side of high ? ['sm', 'fh', 'bh'] : ['fh', 'bh']) {
        const o = this.contactOffset(p, side);
        const bodyX = clamp(s.x - o.x, -2.4, 2.4);
        let bodyZ = s.z - o.z;
        if (Math.abs(bodyZ) < HALF_L + 0.22) bodyZ = rs * (HALF_L + 0.22);
        const reachErr = Math.hypot(s.x - (bodyX + o.x), s.z - (bodyZ + o.z));
        if (reachErr > PP.REACH * 0.8) continue;
        const dist = Math.hypot(bodyX - p.x, bodyZ - p.z);
        const late = dist / p.speed + reaction - s.t;
        let bias = side === 'fh' ? 0 : side === 'sm' ? -0.15 : 0.12;
        // insan: telefonda tuttuğun tarafa yerleşir (yetişebildiği sürece)
        if (p.human && p.grip && side !== 'sm') bias = side === p.grip ? -PP.GRIP_BIAS : PP.GRIP_BIAS;
        if (late <= 0) {
          // tepe noktasına yakın ve rahat yükseklikte vurmak en iyisi
          const score = Math.abs(hy - 0.28) + Math.abs(s.vy) * 0.05 + s.t * 0.15 + bias + Math.max(0, Math.abs(s.z) - HALF_L - 1.2) * 0.5;
          if (score < bestScore) { bestScore = score; best = { ...s, side, bodyX, bodyZ, late: 0 }; }
        } else if (late < fallbackLate) {
          fallbackLate = late;
          fallback = { ...s, side, bodyX, bodyZ, late };
        }
      }
    }
    return best || fallback;
  }

  cpuHit(p) {
    const b = this.ball;
    if (this.training) {
      this.doHit(p, { rel: 0, power: 0.35 + Math.random() * 0.25, spin: Math.random() < 0.6 ? 'top' : 'back' }, { aim: (Math.random() - 0.5) * 1.2, quality: 1 });
      return;
    }
    const opp = this.teams[1 - p.team];
    const r = rightSign(p.team);
    const oppX = opp.reduce((a, q) => a + q.x, 0) / opp.length;
    let aim = -Math.sign(oppX * r || (Math.random() - 0.5)) * lerp(0.3, 1, Math.random());
    if (Math.random() < 0.35) aim = (Math.random() - 0.5) * 0.9;
    const quality = clamp(this.skill + gauss() * 0.18, 0.1, 1);
    const rnd = Math.random();
    const spin = b.s < -0.3 ? (rnd < 0.45 ? 'back' : 'top') : rnd < 0.6 ? 'top' : rnd < 0.85 ? 'flat' : 'back';
    const power = clamp(lerp(0.3, 0.75, Math.random()) + this.skill * 0.2, 0.2, 1);
    this.doHit(p, { rel: 0, power, spin }, { aim, quality });
  }

  sendHome(p) { p.tx = p.homeX; p.tz = p.homeZ; }

  movePlayers(dt) {
    for (const p of this.players) {
      if (this.phase === 'serve_ready' || this.phase === 'toss' || this.phase === 'intro') {
        p.vx = p.vz = 0;
        p.anim.moving = Math.max(0, p.anim.moving - dt * 4);
        continue;
      }
      const dx = p.tx - p.x, dz = p.tz - p.z;
      const d = Math.hypot(dx, dz);
      let tvx = 0, tvz = 0;
      if (d > 0.02) { const sp = Math.min(p.speed, d * 9); tvx = (dx / d) * sp; tvz = (dz / d) * sp; }
      const a = Math.min(1, dt * 16);
      p.vx += (tvx - p.vx) * a;
      p.vz += (tvz - p.vz) * a;
      p.x += p.vx * dt;
      p.z += p.vz * dt;
      const sg = teamSign(p.team);
      if (p.z * sg < HALF_L + 0.2) p.z = sg * (HALF_L + 0.2);
      const sp = Math.hypot(p.vx, p.vz);
      p.anim.moving = sp / p.speed;
      p.anim.runPhase += sp * dt * 3;
    }
  }

  /* --------------------------------------------------------- görünüm */

  snapshot() {
    const s = this.score;
    const done = s.winner != null;
    return {
      names: this.teamNames,
      games: [...s.games],
      points: [s.points[0], s.points[1]],
      server: done ? null : this.server.idx,
      serverTeam: done ? null : this.server.team,
      winner: s.winner,
      deuce: s.deuce,
    };
  }
}

/** Hız vektörünü düşey düzlemde delta derece yukarı (+) / aşağı (−) çevir (hız büyüklüğü sabit) */
export function tilt(v, deltaDeg) {
  if (!deltaDeg) return v;
  const vh = Math.hypot(v.vx, v.vz);
  const sp = Math.hypot(vh, v.vy);
  const th = Math.atan2(v.vy, vh) + deltaDeg * DEG;
  const nh = Math.cos(th) * sp;
  const k = vh > 1e-6 ? nh / vh : 0;
  return { vx: v.vx * k, vy: Math.sin(th) * sp, vz: v.vz * k };
}

export { SPIN_NAMES };
