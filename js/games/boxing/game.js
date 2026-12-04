// Boks oyun motoru (render'dan bağımsız, node testlerinde çalışır). İki boksör, raunt + nakavt.
import {
  HP, ROUND_T, BREAK_T, BREAK_MAX, INTRO_T, BREAK_HEAL, TRAVEL, RECOVER, OPEN_AFTER, DAMAGE, BODY_DAMAGE,
  DEF_HEAD, DEF_BODY, COUNTER_WIN, COUNTER_MULT, STUN_T, RESOLVE_DELAY, KD_COUNT, GETUP_BASE, GETUP_PER,
  TKO_KD, GETUP_HP, CPU_LEVEL,
} from './constants.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const POSES = ['high', 'low', 'left', 'right', 'down', 'open'];

/**
 * İki telefonlu boksörde iki elin pozunu tek savunmaya çevirir.
 * Döner: { pose, half } — half: sadece bir el savunmada (blok çarpanı açıkla ortalanır).
 */
export function combinePose(a, b) {
  if (!b) return { pose: a, half: false };
  for (const lean of ['left', 'right']) if (a === lean || b === lean) return { pose: lean, half: false };
  if (a === 'down' || b === 'down') return { pose: 'down', half: false };
  if (a === b) return { pose: a, half: false };
  if (a === 'open' || b === 'open') return { pose: a === 'open' ? b : a, half: true };
  return { pose: 'high', half: true }; // biri yüksek biri alçak
}

/** Savunma çarpanı (alınan hasar oranı) ve sonuç türü */
export function defend(type, body, pose, half = false) {
  let m = body ? DEF_BODY[pose] : DEF_HEAD[pose][type];
  if (half && m < 1) m = (m + 1) / 2;
  const result = m === 0 ? 'dodge' : m <= 0.3 ? 'block' : 'hit'; // gardı kısmen aşan kroşe (0.45) isabet sayılır
  return { mult: m, result };
}

export class BoxingGame {
  /**
   * boxers: [{ name, color, hand: 'R'|'L', phones: 1|2, human, cid }] (tam iki)
   */
  constructor({ boxers, rounds = 3, difficulty = 'normal', roundTime = ROUND_T, rng = Math.random }) {
    this.listeners = {};
    this.rng = rng;
    this.rounds = rounds;
    this.roundTime = roundTime;
    this.cpu = CPU_LEVEL[difficulty] || CPU_LEVEL.normal;
    this.boxers = boxers.map((b, i) => ({
      ...b, idx: i, phones: b.phones || 1, hand: b.hand === 'L' ? 'L' : 'R',
      hp: HP, pose: 'high', half: false, handPose: { L: 'high', R: 'high' },
      poseHist: [{ t: -1, pose: 'high', half: false }],
      hands: { L: { busy: 0 }, R: { busy: 0 } }, nextJab: b.hand === 'L' ? 'R' : 'L',
      stunUntil: 0, counterUntil: 0, kd: 0, kdRound: 0,
      getUp: null,
      stats: { thrown: 0, landed: 0, defended: 0, dmg: 0, kd: 0, best: 0 },
      ai: { next: 1.5 + i * 0.4, defUntil: 0, plan: null },
      seen: { high: 1, low: 0, lean: 0 }, // rakibin poz alışkanlığı (CPU okuması)
    }));
    this.attacks = [];
    this.time = 0;
    this.round = 1;
    this.roundT = roundTime;
    this.phase = 'intro';
    this.phaseT = 0;
    this.down = null;      // yerdeki boksör
    this.waitCal = new Set();
    this.result = null;
    this.emit('round', { round: 1, rounds });
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }

  setPhase(p) { this.phase = p; this.phaseT = 0; this.emit('phase', { phase: p, round: this.round }); }

  opp(b) { return this.boxers[1 - b.idx]; }

  /* --------------------------------------------------------------- poz */

  /** Telefon(lar)dan poz. age: tahmini bir yönlü gecikme (sn) */
  setPose(idx, pose, age = 0, hand = null) {
    const b = this.boxers[idx];
    if (!b || !POSES.includes(pose)) return;
    const t = this.time - clamp(age, 0, 0.35);
    let c;
    if (b.phones === 2) {
      const h = hand === 'L' || hand === 'R' ? hand : b.hand;
      b.handPose[h] = pose;
      c = combinePose(b.handPose.L, b.handPose.R);
    } else c = { pose, half: false };
    b.pose = c.pose; b.half = c.half;
    // geçmiş zaman sırasında kalsın (geç gelen mesaj araya girer)
    let i = b.poseHist.length;
    while (i > 0 && b.poseHist[i - 1].t > t) i--;
    b.poseHist.splice(i, 0, { t, pose: c.pose, half: c.half });
    while (b.poseHist.length > 2 && b.poseHist[1].t < this.time - 4) b.poseHist.shift();
  }

  poseAt(b, t) {
    let e = b.poseHist[0];
    for (const h of b.poseHist) { if (h.t <= t) e = h; else break; }
    return e;
  }

  /** t anında boksör kendi yumruğu yüzünden açık mı */
  punchingAt(b, t) {
    return this.attacks.some((a) => a.from === b.idx && t >= a.t0 && t <= a.tHit + OPEN_AFTER);
  }

  /* ------------------------------------------------------------ yumruk */

  /**
   * Yumruk. { type: 'jab'|'hook'|'upper', power 0..1.3, hand?, body? }. age: gecikme (sn).
   * Döner: saldırı nesnesi ya da { rejected: neden }
   */
  punch(idx, { type, power = 0.7, hand = null, body = false }, age = 0) {
    const b = this.boxers[idx];
    if (!b || !TRAVEL[type]) return { rejected: 'bad' };
    if (this.phase === 'knockdown' && this.down === b && b.getUp) { b.getUp.have++; this.emit('getup_try', { idx, have: b.getUp.have, need: b.getUp.need }); return { rejected: 'down' }; }
    if (this.phase !== 'fight') return { rejected: 'phase' };
    const t0 = this.time - clamp(age, 0, 0.35);
    if (t0 < b.stunUntil) return { rejected: 'stun' };
    let h;
    if (b.phones === 2 && (hand === 'L' || hand === 'R')) h = hand;
    else if (type === 'jab') h = b.nextJab;
    else h = b.hand;
    if (b.hands[h].busy > t0) {
      if (b.phones === 2) return { rejected: 'busy' };
      h = h === 'L' ? 'R' : 'L';
      if (b.hands[h].busy > t0) return { rejected: 'busy' };
    }
    if (type === 'jab' && b.phones !== 2) b.nextJab = h === 'L' ? 'R' : 'L';
    const tHit = t0 + TRAVEL[type];
    b.hands[h].busy = tHit + RECOVER[type];
    const a = {
      id: (this.nextId = (this.nextId || 0) + 1), from: idx, to: 1 - idx, hand: h, type,
      power: clamp(+power || 0, 0.1, 1.3), body: !!body, t0, tHit,
      counter: b.counterUntil >= t0, resolved: false,
    };
    b.stats.thrown++;
    this.attacks.push(a);
    this.emit('punch', a);
    const o = this.opp(b);
    if (!o.human) this.cpuSee(o, a);
    return a;
  }

  resolve(a) {
    a.resolved = true;
    const att = this.boxers[a.from], def = this.boxers[a.to];
    if (this.phase !== 'fight') { a.result = 'void'; return; }
    let pose = 'open', half = false;
    if (def.stunUntil > a.tHit || this.punchingAt(def, a.tHit)) pose = 'open';
    else { const e = this.poseAt(def, a.tHit); pose = e.pose; half = e.half; }
    const d = defend(a.type, a.body, pose, half);
    const base = DAMAGE[a.type] * (a.body ? BODY_DAMAGE : 1) * (0.45 + 0.55 * Math.min(a.power, 1.2));
    const dmg = Math.round(base * d.mult * (a.counter ? COUNTER_MULT : 1) * 10) / 10;
    a.result = d.result; a.dmg = dmg; a.defPose = pose;
    if (d.result !== 'hit') {
      def.stats.defended++;
      def.counterUntil = this.time + COUNTER_WIN;
    }
    if (dmg > 0) {
      def.hp = Math.max(0, Math.round((def.hp - dmg) * 10) / 10);
      att.stats.dmg += dmg;
      att.stats.best = Math.max(att.stats.best, dmg);
      if (d.result === 'hit') att.stats.landed++;
    }
    a.stun = d.result === 'hit' && ((a.type !== 'jab' && a.power > 0.7 && d.mult >= 1) || a.counter);
    if (a.stun) def.stunUntil = this.time + STUN_T + (a.counter ? 0.1 : 0);
    this.emit('impact', a);
    if (def.hp <= 0) this.knockdown(def);
  }

  /* ----------------------------------------------------------- nakavt */

  knockdown(b) {
    b.kd++; b.kdRound++; b.stats.kd++;
    this.down = b;
    this.attacks = [];
    if (b.kd >= TKO_KD) {
      this.emit('knockdown', { idx: b.idx, kd: b.kd, tko: true });
      this.finish(this.opp(b), 'tko');
      return;
    }
    b.getUp = { need: GETUP_BASE + GETUP_PER * (b.kd - 1), have: 0, count: 0, at: null };
    if (!b.human) {
      const ok = this.rng() < this.cpu.getup - 0.25 * (b.kd - 1);
      b.getUp.cpuAt = ok ? 3 + Math.floor(this.rng() * 5) : null;
    }
    this.setPhase('knockdown');
    this.emit('knockdown', { idx: b.idx, kd: b.kd, need: b.getUp.need });
  }

  stepKnockdown() {
    const b = this.down, g = b.getUp;
    const n = Math.floor(this.phaseT);
    if (g.at != null) {
      if (this.phaseT - g.at > 1.6) {
        b.getUp = null; this.down = null;
        for (const x of this.boxers) { x.stunUntil = 0; x.hands.L.busy = x.hands.R.busy = 0; }
        this.setPhase('fight');
      }
      return;
    }
    if (n > g.count && n >= 1) {
      g.count = n;
      this.emit('count', { idx: b.idx, n, have: g.have, need: g.need });
      if (n >= KD_COUNT) { this.finish(this.opp(b), 'ko'); return; }
    }
    const up = b.human ? g.have >= g.need && g.count >= 2 : g.cpuAt != null && g.count >= g.cpuAt;
    if (up) {
      g.at = this.phaseT;
      b.hp = GETUP_HP[Math.min(b.kd - 1, GETUP_HP.length - 1)];
      this.emit('getup', { idx: b.idx, hp: b.hp, count: g.count });
    }
  }

  /* --------------------------------------------------------- raunt/son */

  endRound() {
    if (this.round >= this.rounds) {
      const [a, b] = this.boxers;
      const w = a.stats.dmg === b.stats.dmg ? null : a.stats.dmg > b.stats.dmg ? a : b;
      this.finish(w, 'decision');
      return;
    }
    for (const x of this.boxers) { x.hp = Math.min(HP, x.hp + BREAK_HEAL); x.kdRound = 0; }
    this.attacks = [];
    this.setPhase('break');
    this.emit('break', { round: this.round, next: this.round + 1 });
  }

  /** Bir telefon kalibrasyon yapıyor: raunt arası uzar (en fazla BREAK_MAX) */
  /** iPad'den "Beklemeden başla" */
  skipCalibration() { this.calSkipped = true; }

  holdForCalibration(idx, on) {
    if (on) this.waitCal.add(idx); else this.waitCal.delete(idx);
  }

  finish(winner, reason) {
    this.result = {
      winner: winner ? winner.idx : null, reason, round: this.round,
      stats: this.boxers.map((b) => ({ name: b.name, hp: b.hp, ...b.stats })),
    };
    this.setPhase('over');
    this.emit('over', this.result);
  }

  /* ------------------------------------------------------------ döngü */

  update(dt) {
    if (this.phase === 'over') return;
    this.time += dt;
    this.phaseT += dt;
    switch (this.phase) {
      case 'intro':
        // ilk raunttan önce kalibrasyonu olmayan telefon(lar) beklenir (en fazla 90 sn)
        // ilk raunttan önce kalibrasyonu olmayan telefon(lar) beklenir; süre sınırı yok, iPad'den atlanabilir (skipCalibration)
        if (this.round === 1 && this.waitCal.size && !this.calSkipped) { this.waitT = (this.waitT || 0) + dt; this.phaseT = 0; break; }
        if (this.phaseT >= INTRO_T) this.setPhase('fight');
        break;
      case 'fight': {
        this.roundT = Math.max(0, this.roundT - dt);
        for (const a of this.attacks) if (!a.resolved && this.time >= a.tHit + RESOLVE_DELAY) { this.resolve(a); if (this.phase !== 'fight') break; }
        if (this.phase !== 'fight') break;
        this.attacks = this.attacks.filter((a) => !a.resolved || this.time < a.tHit + 1);
        for (const b of this.boxers) if (!b.human) this.cpuThink(b, dt);
        for (const b of this.boxers) this.trackHabit(b, dt);
        if (this.roundT <= 0) this.endRound();
        break;
      }
      case 'knockdown':
        this.stepKnockdown();
        break;
      case 'break': {
        const waiting = this.waitCal.size > 0 && this.phaseT < BREAK_MAX;
        if (this.phaseT >= BREAK_T && !waiting) {
          this.round++;
          this.roundT = this.roundTime;
          this.emit('round', { round: this.round, rounds: this.rounds });
          this.setPhase('intro');
        }
        break;
      }
    }
  }

  /* --------------------------------------------------------------- CPU */

  /** Rakibin poz alışkanlığı (CPU hangi yumruğu seçeceğini buna göre "okur") */
  trackHabit(b, dt) {
    const k = Math.exp(-dt / 6);
    for (const key in b.seen) b.seen[key] *= k;
    const p = b.pose;
    const key = p === 'left' || p === 'right' ? 'lean' : p === 'low' ? 'low' : p === 'high' ? 'high' : null;
    if (key) b.seen[key] += dt;
  }

  /** CPU gelen yumruğu görür: tepki süresi sonra (olasılıkla) doğru savunmayı seçer */
  cpuSee(b, a) {
    const L = this.cpu;
    const tReact = a.t0 + L.react * (0.8 + 0.4 * this.rng());
    if (tReact >= a.tHit) return;
    let pose;
    if (this.rng() < L.defend * (b.hp < 30 ? 1.1 : 1)) {
      b.ai.next = Math.max(b.ai.next, a.tHit + 0.12); // gelen yumruğa karşı saldırıya kalkma
      if (a.body || a.type === 'upper') pose = 'low';
      else if (a.type === 'hook') pose = this.rng() < 0.5 ? 'left' : 'right';
      else pose = this.rng() < 0.55 ? 'high' : this.rng() < 0.5 ? 'left' : 'right';
    } else {
      pose = ['high', 'high', 'low', 'left'][Math.floor(this.rng() * 4)];
    }
    b.ai.plan = { at: tReact, pose, until: a.tHit + 0.3 };
  }

  cpuThink(b, dt) {
    void dt;
    const L = this.cpu, ai = b.ai, o = this.opp(b);
    // savunma planı
    if (ai.plan && this.time >= ai.plan.at) {
      this.setPose(b.idx, ai.plan.pose);
      ai.defUntil = ai.plan.until;
      ai.plan = null;
    }
    if (!ai.plan && ai.defUntil && this.time >= ai.defUntil) {
      ai.defUntil = 0;
      this.setPose(b.idx, 'high');
    }
    if (this.time < b.stunUntil) return;
    // karşı yumruk
    const counterNow = b.counterUntil > this.time && this.rng() < L.read * 0.08;
    if (this.time < ai.next && !counterNow) return;
    if (ai.defUntil && !counterNow) { ai.next = this.time + 0.2; return; }
    const type = this.cpuPick(o);
    const body = type !== 'upper' && this.rng() < (o.pose === 'high' ? 0.35 : 0.12);
    const power = clamp(L.power * (0.75 + 0.45 * this.rng()), 0.3, 1.2);
    const r = this.punch(b.idx, { type, power, body });
    const combo = !r.rejected && this.rng() < L.combo;
    ai.next = this.time + (combo ? 0.35 : L.rate * (0.6 + 0.8 * this.rng()) * (b.hp < 30 ? 1.3 : 1));
  }

  /** Rakibin alışkanlığına göre yumruk seç (okuma olasılığıyla), yoksa rastgele */
  cpuPick(o) {
    const L = this.cpu;
    if (this.rng() < L.read) {
      const s = o.seen;
      const top = s.lean > s.high && s.lean > s.low ? 'lean' : s.low > s.high ? 'low' : 'high';
      if (top === 'high') return this.rng() < 0.6 ? 'upper' : 'hook';
      if (top === 'low') return this.rng() < 0.5 ? 'jab' : 'hook';
      return 'upper';
    }
    const r = this.rng();
    return r < 0.5 ? 'jab' : r < 0.8 ? 'hook' : 'upper';
  }

  /** Görüntü / HUD için özet */
  snapshot() {
    return {
      phase: this.phase, round: this.round, rounds: this.rounds, roundT: this.roundT,
      boxers: this.boxers.map((b) => ({ name: b.name, color: b.color, hp: b.hp, pose: b.pose, kd: b.kd, stats: { ...b.stats } })),
    };
  }
}
