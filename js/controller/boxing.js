// Boks hareket analizi (telefonda çalışır, iPad'e sadece küçük olay mesajları gider).
//
// 1) Yönelim izleyici: jiroskop integrali (gövde çerçevesi) + işletim sisteminin verdiği yerçekimi
//    yönüyle eğim düzeltmesi. Böylece ivme "dünya" çerçevesine çevrilir (yukarı = +y).
// 2) Pozlar (gard / alçak gard / sola eğil / sağa eğil / kol aşağı): telefonun kendi çerçevesindeki
//    yerçekimi yönü, kalibrasyonda kaydedilen poz yönleriyle karşılaştırılır (en yakın açı).
// 3) Yumruk: doğrusal ivme eşiği aşılınca en yüksek hız vektörü (ivme integrali) ve toplam dönüş
//    (jiroskop integrali) ölçülür, oyuncunun gövde tabanına (F ileri, R sağ, U yukarı) çevrilir ve
//    6 boyutlu özellik vektörü kalibrasyondaki kişisel şablonlarla karşılaştırılır.
// 4) İleri yön F: kalibrasyondaki düz yumruklardan öğrenilir, telefonun gard pozundaki yönüne göre
//    saklanır (fDev). Oyunda gard pozunda dururken yeniden hesaplanır: jiroskop kayması ve oyuncunun
//    dönmesi kendiliğinden düzelir.
// 5) Kalite izleme: tanınmayan yumruklar ya da hiçbir poza uymayan duruşlar çoğalırsa
//    "kalibrasyon önerilir" der (iPad bunu sadece raunt arasında gösterir).

import { MotionCal, DEG, dot, sub, add, scale, norm, unit, cross, clamp, qstep, qrot, qconj, qmul, qnorm, store } from './motion.js';

export const POSES = ['high', 'low', 'left', 'right', 'down'];
export const TYPES = ['jab', 'hook', 'upper'];
export const POSE_NAMES = { high: 'Gard', low: 'Alçak gard', left: 'Sola eğil', right: 'Sağa eğil', down: 'Kol aşağı', open: 'Açık' };
export const TYPE_NAMES = { jab: 'Düz', hook: 'Kroşe', upper: 'Aparkat' };

const UP = [0, 1, 0];
const CAL_VERSION = 1;

// Ayar sabitleri (docs/HAREKET.md → Boks)
export const BOX = {
  restW: 0.6,        // rad/s — "sabit" sayılan en yüksek dönüş hızı
  restA: 1.2,        // m/s² — "sabit" sayılan en yüksek doğrusal ivme
  poseW: 2.5,        // rad/s — poz bu hızın altında güncellenir
  poseA: 4,          // m/s²
  poseHold: 0.05,    // sn — yeni poz bu kadar kararlı kalmalı
  recover: 0.25,     // sn — yumruktan sonra en az bu kadar "açık"
  preRoll: 0.06,     // sn — eşikten önceki örnekler de integrale katılır
  maxPunchT: 0.28,   // sn — yumruk penceresi üst sınırı
  vMin: 0.8,         // m/s — bundan yavaşı yumruk sayılmaz
  vMinRel: 0.45,     // kalibrasyondan sonra: kişisel ortanca yumruk hızının bu oranı
  rearm: 0.06,       // sn — ivme düştükten sonra yeniden kurulma
  rotW: [0.15, 0.5, 0.5], // özellik vektöründe dönüş ağırlıkları (F, R, U)
  defMaxDist: 0.75,  // kalibrasyonsuz tanıma sınırı
  defVRef: 3.0,      // m/s — kalibrasyonsuz %100 hız
  gcMin: 5,          // ° — raunt başı gard kontrolünde bu kadar kayma düzeltilir
  gcMax: 35,         // ° — bundan fazlası: kalibrasyon önerilir
};

/** Gövde tabanındaki hız yönü (d) ve toplam dönüş (r, rad) -> özellik vektörü */
export const feature = (d, r) => [d[0], d[1], d[2], BOX.rotW[0] * r[0], BOX.rotW[1] * r[1], BOX.rotW[2] * r[2]];
/** Sağ el <-> sol el aynalaması (R ekseni ters; dönüş psödovektör) */
export const mirror = (f) => [f[0], -f[1], f[2], -f[3], f[4], -f[5]];
const fdist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3], a[4] - b[4], a[5] - b[5]);

/** Kalibrasyonsuz (fizikten türetilmiş) şablonlar */
export function defaultTemplates(hand = 'R') {
  const t = {
    jab: [0.97, 0, 0.15, 0, 0, 0],
    hook: [0.5, -0.82, 0.05, 0, 0, 0.55],
    upper: [0.42, 0, 0.9, 0, 0.35, 0],
  };
  if (hand === 'L') for (const k of TYPES) t[k] = mirror(t[k]);
  return t;
}

/** En yakın şablon */
export function classify(f, tpl, maxDist = BOX.defMaxDist) {
  let best = null, bd = Infinity, sd = Infinity;
  for (const k of TYPES) {
    const d = fdist(f, tpl[k]);
    if (d < bd) { sd = bd; bd = d; best = k; } else if (d < sd) sd = d;
  }
  return { type: best, dist: bd, conf: sd > 0 ? clamp(1 - bd / sd, 0, 1) : 1, recognized: bd <= maxDist };
}

const angle = (a, b) => Math.acos(clamp(dot(unit(a), unit(b)), -1, 1)) / DEG;
const horiz = (v) => { const h = [v[0], 0, v[2]]; return norm(h) > 1e-6 ? unit(h) : null; };
function fromTo(a, b) {
  const c = cross(a, b), d = dot(a, b);
  if (d < -0.9999) return [0, 1, 0, 0];
  return qnorm([1 + d, c[0], c[1], c[2]]);
}

const CAL_STEPS = [
  { id: 'high', kind: 'pose', title: 'Gard', text: 'Telefonu tutan yumruğunu çenene getir, gard al ve sabit dur.' },
  { id: 'low', kind: 'pose', title: 'Alçak gard', text: 'Yumruğunu karnının önüne indir (gövdeni koru) ve sabit dur.' },
  { id: 'left', kind: 'pose', title: 'Sola eğil', text: 'Gard yukarıda kalsın, gövdenle SOLA eğil ve sabit dur.' },
  { id: 'right', kind: 'pose', title: 'Sağa eğil', text: 'Gard yukarıda kalsın, gövdenle SAĞA eğil ve sabit dur.' },
  { id: 'down', kind: 'pose', title: 'Kol aşağı', text: 'Kolunu serbest bırak, yanına sarkıt ve sabit dur.' },
  { id: 'jab', kind: 'punch', n: 3, title: '3 düz yumruk', text: 'Gard al, ekrana doğru 3 DÜZ yumruk at. Her yumruktan sonra garda dön.' },
  { id: 'hook', kind: 'punch', n: 3, title: '3 kroşe', text: '3 KROŞE at: yumruğu yandan, yatay bir yay çizerek savur.' },
  { id: 'upper', kind: 'punch', n: 3, title: '3 aparkat', text: '3 APARKAT at: yumruğu aşağıdan yukarı, çeneye doğru kaldır.' },
];
export const CALIBRATION_STEPS = CAL_STEPS;

const HINTS = {
  jab: 'Düz yumruğu ekrana doğru, dümdüz ileri at.',
  hook: 'Kroşeyi daha yandan, dirsek bükük ve yatay yay çizerek at.',
  upper: 'Aparkatı daha aşağıdan başlat ve yukarı doğru kaldır.',
};

export class BoxTracker {
  /**
   * cb: onPunch({type, power, conf, recognized, speed, body}), onPose(pose), onReject(why),
   *     onQuality({ok, why}), onCalStep(info), onCalDone(cal)
   */
  constructor(cb = {}, { hand = 'R', owner = '' } = {}) {
    this.owner = owner;
    this.cb = cb;
    this.cal = new MotionCal();
    this.hand = hand;
    this.sens = 0.5;
    this.q = null;           // cihaz -> dünya
    this.upLP = null;        // cihaz çerçevesinde yukarı (alçak geçiren)
    this.F = null;           // dünya çerçevesinde yatay ileri
    this.buf = [];
    this.pState = 'idle';
    this.armed = true; this.armedT = 0;
    this.coolUntil = 0; this.recoverUntil = 0;
    this.pose = 'open'; this.cand = null; this.candT = 0;
    this.stablePose = 'high';
    this.lastT = 0;
    this.samples = 0;
    this.calib = null;
    this._h = (e) => this.feed(e, performance.now());
    this.data = null;
    this.setHand(hand);
    this._resetQuality();
  }

  get aOn() { return 11 - 5 * this.sens; } // m/s² — yumruk başlangıç eşiği (ortada 8.5)

  setSensitivity(v) { this.sens = clamp(v, 0, 1); }

  /** Kalibrasyon kişiye özel: oyuncu adıyla saklanır (aynı telefonu başkası alırsa yeniden istenir) */
  get calKey() { return calKey(this.owner); }

  setOwner(name) {
    const n = String(name || '');
    if (n === this.owner) return;
    this.owner = n;
    this.setHand(this.hand);
  }

  setHand(hand) {
    this.hand = hand === 'L' ? 'L' : 'R';
    const d = store.get(this.calKey, null);
    this.data = d && d.v === CAL_VERSION && d.hand === this.hand ? d : null;
    this.tpl = this.data ? this.data.tpl : defaultTemplates(this.hand);
    this._resetQuality();
  }

  get calibrated() { return !!this.data; }

  enable() { window.addEventListener('devicemotion', this._h); }
  disable() { window.removeEventListener('devicemotion', this._h); }

  /* ---------------------------------------------------------- örnek işleme */

  feed(e, now) {
    // boksta telefon yumrukta: "ekrana bakıyor" varsayımıyla ivme işareti öğrenilmez (kayıtlı değer kullanılır)
    const c = this.cal.feed(e, now, { learnSigma: false });
    if (!c) return;
    this.samples++;
    const t = now / 1000;
    const dt = this.lastT ? clamp(t - this.lastT, 0.002, 0.05) : 0.016;
    this.lastT = t;
    const sg = this.cal.sigma;
    const ag = e.accelerationIncludingGravity, la = e.acceleration;
    if (!ag || ag.x == null) return;
    const agv = [ag.x * sg, ag.y * sg, ag.z * sg];
    const hasLa = la && la.x != null;
    let gDev;
    if (hasLa) gDev = sub(agv, [la.x * sg, la.y * sg, la.z * sg]);
    else gDev = this.upLP ? scale(this.upLP, 9.81) : agv;
    const up = unit(gDev);
    const kLP = clamp(dt / 0.12, 0, 1);
    this.upLP = this.upLP ? unit(add(scale(this.upLP, 1 - kLP), scale(up, kLP))) : up;
    const laDev = hasLa ? [la.x * sg, la.y * sg, la.z * sg] : sub(agv, scale(this.upLP, 9.81));
    const wDev = scale(c.w, DEG);

    // yönelim
    if (!this.q) this.q = fromTo(up, UP);
    else {
      this.q = qstep(this.q, wDev, dt);
      const err = cross(qrot(this.q, up), UP);
      const k = (hasLa ? 4 : Math.abs(c.n - 9.81) < 1.5 ? 2 : 0) * dt;
      const h = scale(err, k * 0.5);
      this.q = qnorm(qmul([1, h[0], h[1], h[2]], this.q));
    }
    const s = { t, dt, a: qrot(this.q, laDev), w: qrot(this.q, wDev) };
    s.an = norm(s.a); s.wn = norm(wDev);
    this.buf.push(s);
    while (this.buf.length && this.buf[0].t < t - 0.4) this.buf.shift();

    const rest = s.wn < BOX.restW && s.an < BOX.restA;
    this._punchStep(s);
    this._poseStep(s, rest);
    if (this.calib) this._calStep(s, rest);
    else { this._qualityStep(s, rest); if (this.gc) this._gcStep(s, rest); }
  }

  /* ----------------------------------------------------------------- yumruk */

  _integrate(b) {
    this.v = add(this.v, scale(b.a, b.dt));
    this.rot = add(this.rot, scale(b.w, b.dt));
    const vn = norm(this.v);
    if (vn > this.vmaxN) { this.vmaxN = vn; this.vmax = this.v.slice(); }
  }

  _punchStep(s) {
    if (this.pState === 'idle') {
      if (!this.armed) {
        if (s.an < this.aOn * 0.6) { if (!this.armedT) this.armedT = s.t; if (s.t - this.armedT >= BOX.rearm) this.armed = true; }
        else this.armedT = 0;
        return;
      }
      if (s.t < this.coolUntil || s.an < this.aOn) return;
      this.pState = 'punch';
      this.tOn = s.t;
      this.poseAtOnset = this.stablePose;
      this.upAtOnset = this.upLP.slice();
      this.v = [0, 0, 0]; this.rot = [0, 0, 0]; this.vmax = [0, 0, 0]; this.vmaxN = 0;
      for (const b of this.buf) if (b !== s && b.t >= s.t - BOX.preRoll) this._integrate(b);
      this._integrate(s);
      return;
    }
    this._integrate(s);
    const vn = norm(this.v);
    if ((s.t - this.tOn > 0.06 && this.vmaxN > 0.3 && vn < 0.55 * this.vmaxN) || s.t - this.tOn > BOX.maxPunchT) this._endPunch(s.t);
  }

  _basis(vmax) {
    const F = this.F || horiz(vmax) || [0, 0, -1];
    return { F, R: cross(F, UP), U: UP };
  }

  _endPunch(t) {
    this.pState = 'idle';
    this.armed = false; this.armedT = 0;
    this.coolUntil = t + 0.12;
    this.recoverUntil = t + BOX.recover;
    const speed = this.vmaxN;
    // en az hız: kişisel yumruk hızının %45'i (poz geçişleri yavaş bir aparkata benzemesin)
    const vMin = this.data && !this.calib ? Math.max(BOX.vMin, BOX.vMinRel * this.data.vMed) : BOX.vMin;
    if (speed < vMin) { this.cb.onReject && this.cb.onReject('weak'); return; }
    const raw = { vW: this.vmax.slice(), rotW: this.rot.slice(), speed, t };
    if (this.calib) { this._calPunch(raw); return; }
    const f = this._feat(raw);
    // ileri ya da yukarı gitmeyen hareket (geri çekme, gard indirme, yana açma) yumruk değildir
    if (f[0] < 0.15 && f[2] < 0.45) { this.cb.onReject && this.cb.onReject('back'); return; }
    const vRef = this.data ? this.data.vRef : BOX.defVRef;
    const maxDist = this.data ? this.data.maxDist : BOX.defMaxDist;
    const r = classify(f, this.tpl, maxDist);
    const out = {
      type: r.type, conf: +r.conf.toFixed(2), recognized: r.recognized, dist: +r.dist.toFixed(2),
      power: +clamp(speed / vRef, 0.15, 1.3).toFixed(2), speed: +speed.toFixed(2),
      body: this.poseAtOnset === 'low', f: f.map((x) => +x.toFixed(2)),
    };
    this._qualPunch(r.recognized);
    this.cb.onPunch && this.cb.onPunch(out);
  }

  _feat(raw, B = this._basis(raw.vW)) {
    const d = unit(raw.vW);
    return feature([dot(d, B.F), dot(d, B.R), dot(d, B.U)], [dot(raw.rotW, B.F), dot(raw.rotW, B.R), dot(raw.rotW, B.U)]);
  }

  /* ------------------------------------------------------------------- poz */

  _poseStep(s, rest) {
    let next = this.pose;
    if (this.pState === 'punch' || s.t < this.recoverUntil) next = 'open';
    else if (s.wn < BOX.poseW && s.an < BOX.poseA) {
      const m = this.matchPose();
      next = m ? m.pose : (this.data ? 'open' : 'high');
    }
    if (next !== this.pose) {
      if (next === 'open') { this.cand = null; this._setPose('open', s.t); }
      else if (this.cand !== next) { this.cand = next; this.candT = s.t; }
      else if (s.t - this.candT >= BOX.poseHold) this._setPose(next, s.t);
    } else this.cand = null;

    // ileri yönü gard pozunda tazele (jiroskop kayması / oyuncunun dönmesi)
    if (this.data && this.pose === 'high' && rest && !this.calib) {
      const fw = horiz(qrot(this.q, this.data.fDev));
      if (fw) this.F = this.F ? unit(add(scale(this.F, 1 - Math.min(1, s.dt * 2)), scale(fw, Math.min(1, s.dt * 2)))) : fw;
    }
  }

  _setPose(p, t) {
    this.pose = p; this.cand = null;
    if (p !== 'open') this.stablePose = p;
    this.poseT = t;
    this.cb.onPose && this.cb.onPose(p);
  }

  /** Şu anki duruşa en yakın kalibre poz (eşik içinde değilse null) */
  matchPose() {
    if (!this.data || !this.upLP) return null;
    let best = null, ba = Infinity;
    for (const k of POSES) {
      const a = angle(this.upLP, this.data.poses[k]);
      if (a < ba) { ba = a; best = k; }
    }
    return ba <= this.data.thr[best] ? { pose: best, angle: ba } : null;
  }

  /* ------------------------------------------------------------ kalite */

  _resetQuality() {
    this.qPunch = [];
    this.restT = 0; this.misT = 0; this.leanT = 0;
    this.quality = { ok: true, why: null };
    this.gcBad = false;
  }

  _qualPunch(ok) {
    this.qPunch.push(ok);
    if (this.qPunch.length > 12) this.qPunch.shift();
    this._qualEval();
  }

  _qualityStep(s, rest) {
    if (!this.data) return;
    const k = Math.exp(-s.dt / 30);
    this.restT *= k; this.misT *= k; this.leanT *= k;
    if (rest) {
      this.restT += s.dt;
      const m = this.matchPose();
      if (!m) this.misT += s.dt;
      else if (m.pose === 'left' || m.pose === 'right' || m.pose === 'down') this.leanT += s.dt;
    }
    this._qualEval();
  }

  _qualEval() {
    let why = null;
    if (!this.data) why = 'none';
    else if (this.qPunch.filter((x) => !x).length >= 5) why = 'punch';
    else if (this.restT > 6 && this.misT / this.restT > 0.5) why = 'pose';
    // boksta en çok gardda durulur; dinlenmenin çoğu eğilme / kol aşağı görünüyorsa tutuş değişmiş olabilir
    else if (this.restT > 8 && (this.misT + this.leanT) / this.restT > 0.6) why = 'pose';
    else if (this.gcBad) why = 'pose';
    const ok = !why;
    if (ok !== this.quality.ok || why !== this.quality.why) {
      this.quality = { ok, why };
      this.cb.onQuality && this.cb.onQuality(this.quality);
    }
  }

  /* ------------------------------------------- raunt başı gard kontrolü */

  /** "GARD AL" anında çağrılır: sec içinde 0.6 sn sabit durulursa gard açısı yeniden ölçülür. */
  guardCheck(sec = 2.5) {
    if (!this.data || this.calib) return;
    this.gc = { until: null, dur: sec, restT: 0 };
  }

  _gcStep(s, rest) {
    const gc = this.gc;
    if (gc.until == null) gc.until = s.t + gc.dur;
    if (s.t > gc.until) { this.gc = null; this.cb.onGuardCheck && this.cb.onGuardCheck({ result: 'none' }); return; }
    gc.restT = rest ? gc.restT + s.dt : 0;
    if (gc.restT < 0.6) return;
    this.gc = null;
    const a = angle(this.upLP, this.data.poses.high);
    let result = 'ok';
    if (a > BOX.gcMax) { result = 'bad'; this.gcBad = true; }
    else if (a >= BOX.gcMin) {
      // tüm pozları ve ileri yönü en kısa dönüşle yeni garda taşı (tutuş biraz kaymış)
      const qc = fromTo(unit(this.data.poses.high), unit(this.upLP));
      for (const k of POSES) this.data.poses[k] = qrot(qc, this.data.poses[k]);
      this.data.fDev = qrot(qc, this.data.fDev);
      store.set(this.calKey, this.data);
      result = 'fixed';
      this.gcBad = false;
    } else this.gcBad = false;
    this._qualEval();
    this.cb.onGuardCheck && this.cb.onGuardCheck({ result, angle: +a.toFixed(1) });
  }

  /* -------------------------------------------------------- kalibrasyon */

  startCalibration() {
    this.calib = { idx: 0, stepT: null, restT: 0, moved: false, poses: {}, punches: { jab: [], hook: [], upper: [] }, qHigh: null, error: null };
    this._calEmit();
  }

  cancelCalibration() { this.calib = null; }

  _calEmit(extra = {}) {
    const c = this.calib;
    const st = CAL_STEPS[c.idx];
    this.cb.onCalStep && this.cb.onCalStep({
      idx: c.idx, n: CAL_STEPS.length, id: st.id, kind: st.kind, title: st.title, text: st.text,
      count: st.kind === 'punch' ? c.punches[st.id].length : 0, need: st.n || 0, error: c.error, ...extra,
    });
  }

  _calNext() {
    const c = this.calib;
    c.idx++; c.stepT = null; c.restT = 0; c.moved = false; c.error = null;
    if (c.idx >= CAL_STEPS.length) return this._calFinish();
    this._calEmit();
  }

  _calStep(s, rest) {
    const c = this.calib;
    const st = CAL_STEPS[c.idx];
    if (c.stepT == null) c.stepT = s.t;
    if (st.kind !== 'pose') return;
    const prev = c.idx > 0 ? c.poses[CAL_STEPS[c.idx - 1].id] : null;
    if (!c.moved && (!prev || s.wn > 1.0 || angle(this.upLP, prev) > 5)) c.moved = true;
    if (!rest || !c.moved || s.t - c.stepT < 0.7) { c.restT = 0; return; }
    c.restT += s.dt;
    this._calEmit({ hold: clamp(c.restT / 0.9, 0, 1) });
    if (c.restT < 0.9) return;
    const g = this.upLP.slice();
    if (st.id !== 'high') {
      const a = angle(g, c.poses.high);
      if (a < 8) {
        c.error = `Bu duruş gard'a çok benziyor (${a.toFixed(0)}°). Daha belirgin yap.`;
        c.restT = 0; c.moved = false; c.stepT = s.t;
        this._calEmit();
        return;
      }
    } else c.qHigh = this.q.slice();
    c.poses[st.id] = g;
    this._calNext();
  }

  _calPunch(raw) {
    const c = this.calib;
    const st = CAL_STEPS[c.idx];
    if (st.kind !== 'punch') return;
    // kalibrasyon yumruğu gard pozundan başlamalı (kolu garda kaldırmak yumruk sayılmasın)
    if (c.poses.high && angle(this.upAtOnset, c.poses.high) > 35) {
      c.error = 'Önce gard al, sonra yumruk at.';
      this._calEmit();
      return;
    }
    const list = c.punches[st.id];
    list.push(raw);
    c.error = null;
    if (st.id === 'jab' && list.length >= st.n) {
      const m = horiz(list.reduce((acc, p) => add(acc, unit(p.vW)), [0, 0, 0]));
      const hz = norm([list.reduce((a, p) => a + unit(p.vW)[0], 0), 0, list.reduce((a, p) => a + unit(p.vW)[2], 0)]) / list.length;
      if (!m || hz < 0.5) {
        c.punches.jab = []; c.error = 'Düz yumruklar ileri gitmedi. ' + HINTS.jab;
        this._calEmit();
        return;
      }
      this.F = m;
    }
    if (list.length >= st.n) this._calNext();
    else this._calEmit();
  }

  _calFinish() {
    const c = this.calib;
    const B = { F: this.F, R: cross(this.F, UP), U: UP };
    const feats = {}, tpl = {};
    for (const k of TYPES) {
      feats[k] = c.punches[k].map((p) => this._feat(p, B));
      tpl[k] = [0, 1, 2, 3, 4, 5].map((i) => feats[k].reduce((a, f) => a + f[i], 0) / feats[k].length);
    }
    // ayrışma kontrolü: her yumruk kendi şablonuna en yakın olmalı, şablonlar birbirinden uzak olmalı
    let bad = null;
    for (const k of TYPES) {
      for (const f of feats[k]) if (classify(f, tpl, 9).type !== k) bad = bad || k;
      for (const j of TYPES) if (j !== k && fdist(tpl[k], tpl[j]) < 0.35) bad = bad || (k === 'jab' ? j : k);
    }
    if (bad) {
      c.idx = CAL_STEPS.findIndex((s) => s.id === bad);
      c.punches[bad] = []; c.stepT = null;
      c.error = `${TYPE_NAMES[bad]} diğer yumruklara çok benziyor. ${HINTS[bad]}`;
      this._calEmit();
      return;
    }
    let spread = 0;
    for (const k of TYPES) for (const f of feats[k]) spread = Math.max(spread, fdist(f, tpl[k]));
    const speeds = TYPES.flatMap((k) => c.punches[k].map((p) => p.speed)).sort((a, b) => a - b);
    const med = speeds[speeds.length >> 1];
    // poz eşikleri: en yakın diğer poza açının %55'i (7°..25°)
    const thr = {};
    for (const k of POSES) {
      let mn = Infinity;
      for (const j of POSES) if (j !== k) mn = Math.min(mn, angle(c.poses[k], c.poses[j]));
      thr[k] = clamp(mn * 0.55, 7, 25);
    }
    const fDev = qrot(qconj(c.qHigh), this.F);
    const data = {
      v: CAL_VERSION, hand: this.hand, owner: this.owner, id: Math.random().toString(36).slice(2, 10), t: Date.now(),
      poses: c.poses, thr, fDev, tpl,
      vRef: +clamp(med * 1.1, 1.8, 6).toFixed(2),
      vMed: +med.toFixed(2),
      maxDist: +clamp(Math.max(0.5, spread * 3), 0.5, 0.9).toFixed(2),
    };
    store.set(this.calKey, data);
    this.data = data;
    this.tpl = tpl;
    this.calib = null;
    this._resetQuality();
    this.cb.onCalDone && this.cb.onCalDone(data);
  }

  /** Sensörsüz test yumruğu */
  fake(type = 'jab', power = 0.7) {
    this.cb.onPunch && this.cb.onPunch({ type, power, conf: 1, recognized: true, speed: 0, body: false, fake: true });
  }
}

/** Saklama anahtarı: 'boxcal.<küçük harf ad>' */
export function calKey(owner) { return 'boxcal.' + encodeURIComponent(String(owner || '').trim().toLocaleLowerCase('tr')); }
export function clearBoxCalibration(owner) { store.set(calKey(owner), null); }
