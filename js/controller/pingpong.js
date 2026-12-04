// Masa tenisi raket analizi (telefonda çalışır).
//
// Telefon küçük bir raket gibi tutulur: alt ucundan kavranır; telefonun bir yüzü forehand, öbür yüzü
// backhand yüzüdür (kalibrasyon hangisi olduğunu öğrenir).
// 1) Yönelim: jiroskop integrali + yerçekimiyle eğim düzeltmesi (boks ile aynı). Dünya: yukarı = +y.
// 2) İleri yön F (yatay, masaya doğru): kalibrasyondaki düz vuruşlardan öğrenilir; her vuruşta azıcık
//    tazelenir (jiroskobun yatay kayması böyle silinir).
// 3) Tutuş (canlı): forehand yüzünün normali masaya bakıyorsa forehand, arkaya bakıyorsa backhand.
// 4) Vuruş: |ω| eşiği aşılınca başlar, tepe geçince biter. Güç tepe |ω|'dan. Vuran yüz hareket yönüne
//    bakan yüzdür → vuruş forehand mı backhand mı.
// 5) Falso: dünya çerçevesindeki raket hızı (ivme integrali): yukarı = topspin, aşağı = kesme.
// 6) Raket açısı (dikey): vuran yüz normalinin yatayla açısı (+ açık).
// 7) Nişan (yatay): vuran yüzün yatay yönü ve savurma yönü, F'ye göre ve kalibrasyondaki "düz" vuruşa
//    göre. + sağa. 25° = tam köşe.
// 8) Canlı raket yönelimi: oyuncu çerçevesinde (x sağ, y yukarı, z geri) kuaterniyon; raket yerel
//    ekseni: y = raket başı (telefonun üstü), z = forehand yüzü. iPad ekrandaki raketi bununla döndürür.
// Ayrıntı ve sabitler: docs/HAREKET.md → Masa tenisi.

import { MotionCal, DEG, dot, sub, add, scale, norm, unit, cross, clamp, qstep, qrot, qmul, qnorm, store } from './motion.js';

const UP = [0, 1, 0];
const CAL_VERSION = 1;

export const PADDLE = {
  fullPower: 1400,   // °/s — tam güç
  maxT: 0.26,        // sn — vuruş penceresi üst sınırı
  preRoll: 0.08,     // sn — eşikten önceki örnekler de hız integraline katılır
  cooldown: 0.35,    // sn — vuruştan sonra yeni vuruş algılanmaz
  spinSlope: 0.35,   // |dikey / yatay hız| bu oranı aşarsa falso
  spinVy: 0.35,      // m/s — en az dikey hız
  gripOn: 0.25,      // tutuş değişimi eşiği (forehand yüzü normali · F), histerezisli
  aimFull: 25,       // ° — bu kadar sapma tam köşe
  aimFace: 0.7,      // nişanda yüz yönünün payı (kalanı savurma yönü)
  fAdapt: 0.04,      // her vuruşta F'nin tazelenme oranı
  calSwings: 3,      // kalibrasyonda her taraf için düz vuruş
};

function fromTo(a, b) {
  const c = cross(a, b), d = dot(a, b);
  if (d < -0.9999) return [0, 1, 0, 0];
  return qnorm([1 + d, c[0], c[1], c[2]]);
}
const horiz = (v) => { const h = [v[0], 0, v[2]]; return norm(h) > 1e-6 ? unit(h) : null; };
/** v'nin F'ye göre yatay açısı (°, + sağa) */
const yawTo = (v, F) => { const R = cross(F, UP); return Math.atan2(dot(v, R), dot(v, F)) / DEG; };
const wrap = (a) => (a > 180 ? a - 360 : a < -180 ? a + 360 : a);

export const ppCalKey = (owner) => 'ppcal.' + String(owner || '').trim().toLocaleLowerCase('tr').slice(0, 20);

export const PP_CAL_STEPS = [
  { id: 'fh', kind: 'swing', n: PADDLE.calSwings, title: `${PADDLE.calSwings} düz forehand`, text: 'Ekrana dönük dur. Raketi forehand tut ve topu tam karşıya (ekranın ortasına) atıyormuş gibi salla.' },
  { id: 'bh', kind: 'swing', n: PADDLE.calSwings, title: `${PADDLE.calSwings} düz backhand`, text: 'Şimdi backhand: raketi gövdenin önüne al, diğer yüzüyle topu tam karşıya atıyormuş gibi salla.' },
];

export class PaddleSwing {
  /** cb: onSwing(r), onLevel(0..1), onGrip('fh'|'bh'), onCalStep(info), onCalDone(data) */
  constructor(cb = {}, { owner = '' } = {}) {
    this.cb = cb;
    this.cal = new MotionCal();
    this.threshold = 290;
    this.q = null;
    this.upLP = null;
    this.buf = [];
    this.state = 'idle';
    this.coolUntil = 0;
    this.lastT = 0;
    this.samples = 0;
    this.grip = 'fh';
    this.calib = null;
    this.owner = owner;
    this.load();
    this._h = (e) => this.feed(e, performance.now());
  }

  /* ------------------------------------------------------------ kayıt */

  setOwner(name) { const n = String(name || ''); if (n !== this.owner) { this.owner = n; this.load(); } }

  load() {
    const d = store.get(ppCalKey(this.owner), null);
    this.data = d && d.v === CAL_VERSION ? d : null;
    this.fhFace = this.data ? this.data.fhFace : 1;
    this.base = this.data ? this.data.base : { fh: { face: 0, swing: 0 }, bh: { face: 0, swing: 0 } };
    // F yönelim izleyiciye bağlı (yatay sıfırı her açılışta farklı): kalibrasyonda ya da ilk vuruşta kurulur
    this.F = null;
  }

  get calibrated() { return !!this.data; }

  setSensitivity(v) { this.threshold = 420 - clamp(v, 0, 1) * 260; }
  enable() { window.addEventListener('devicemotion', this._h); }
  disable() { window.removeEventListener('devicemotion', this._h); }

  /* --------------------------------------------------------- örnekler */

  feed(e, now) {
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
    const gDev = hasLa ? sub(agv, [la.x * sg, la.y * sg, la.z * sg]) : this.upLP ? scale(this.upLP, 9.81) : agv;
    const up = unit(gDev);
    const kLP = clamp(dt / 0.12, 0, 1);
    this.upLP = this.upLP ? unit(add(scale(this.upLP, 1 - kLP), scale(up, kLP))) : up;
    const laDev = hasLa ? [la.x * sg, la.y * sg, la.z * sg] : sub(agv, scale(this.upLP, 9.81));
    const wDev = scale(c.w, DEG);

    if (!this.q) this.q = fromTo(up, UP);
    else {
      this.q = qstep(this.q, wDev, dt);
      const err = cross(qrot(this.q, up), UP);
      const k = (hasLa ? 4 : Math.abs(c.n - 9.81) < 1.5 ? 2 : 0) * dt;
      const h = scale(err, k * 0.5);
      this.q = qnorm(qmul([1, h[0], h[1], h[2]], this.q));
    }
    const s = { t, dt, a: qrot(this.q, laDev), q: this.q.slice(), wn: norm(c.w) };
    this.buf.push(s);
    while (this.buf.length && this.buf[0].t < t - 0.3) this.buf.shift();
    if (this.cb.onLevel) this.cb.onLevel(Math.min(1, s.wn / PADDLE.fullPower));
    if (this.state === 'idle') this._gripStep();
    this._step(s);
  }

  /** forehand yüzünün dünya normali */
  _fhNormal(q = this.q) { return qrot(q, [0, 0, this.fhFace]); }

  _gripStep() {
    if (!this.F) return;
    const d = dot(this._fhNormal(), this.F);
    const g = d > PADDLE.gripOn ? 'fh' : d < -PADDLE.gripOn ? 'bh' : this.grip;
    if (g !== this.grip) { this.grip = g; this.cb.onGrip && this.cb.onGrip(g); }
  }

  /**
   * Oyuncu çerçevesinde raket yönelimi [w,x,y,z] (x sağ, y yukarı, z geri).
   * Raket yerel: y = raket başı (telefonun üst kenarı), z = forehand yüzü.
   */
  paddlePose() {
    if (!this.q) return null;
    let q = this.q;
    if (this.fhFace < 0) q = qmul(q, [0, 0, 1, 0]); // arka yüz forehand: y etrafında 180°
    const F = this.F || [0, 0, -1];
    const a = Math.atan2(F[0], -F[2]);
    return qnorm(qmul([Math.cos(a / 2), 0, Math.sin(a / 2), 0], q));
  }

  /* ------------------------------------------------------------ vuruş */

  _integ(b) {
    this.v = add(this.v, scale(b.a, b.dt));
    const vn = norm(this.v);
    if (vn > this.vmaxN) { this.vmaxN = vn; this.vmax = this.v.slice(); }
  }

  _step(s) {
    if (this.state === 'idle') {
      if (s.t < this.coolUntil || s.wn < this.threshold) return;
      this.state = 'swing';
      this.t0 = s.t;
      this.peak = s.wn; this.qPeak = s.q;
      this.v = [0, 0, 0]; this.vmax = [0, 0, 0]; this.vmaxN = 0;
      for (const b of this.buf) if (b !== s && b.t >= s.t - PADDLE.preRoll) this._integ(b);
      this._integ(s);
      this.vAtPeak = this.v.slice();
      return;
    }
    this._integ(s);
    if (s.wn > this.peak) { this.peak = s.wn; this.qPeak = s.q; this.vAtPeak = this.v.slice(); }
    if (s.wn < this.peak * 0.72 || s.t - this.t0 > PADDLE.maxT) this._emit(s.t);
  }

  /** Ham vuruş ölçümü */
  _measure() {
    const v = norm(this.vAtPeak) > 0.3 * this.vmaxN ? this.vAtPeak : this.vmax;
    const vh = Math.hypot(v[0], v[2]);
    const vy = v[1];
    const slope = vh > 0.05 ? vy / vh : 0;
    let spin = 'flat';
    if (slope > PADDLE.spinSlope && vy > PADDLE.spinVy) spin = 'top';
    else if (slope < -PADDLE.spinSlope && vy < -PADDLE.spinVy) spin = 'back';
    const nW = qrot(this.qPeak, [0, 0, 1]);
    const along = dot(nW, v);
    const side = along >= 0 ? 'screen' : 'back';
    const n = side === 'screen' ? nW : scale(nW, -1);
    const face = Math.asin(clamp(n[1], -1, 1)) / DEG;
    const p = clamp((this.peak - this.threshold) / (PADDLE.fullPower - this.threshold), 0, 1);
    const power = Math.sqrt(p) * 0.85 + 0.15;
    return { v, n, spin, side, face, power, slope, vy };
  }

  _emit(t) {
    this.state = 'idle';
    this.coolUntil = t + PADDLE.cooldown;
    const m = this._measure();
    if (this.calib) { this._calSwing(m); return; }
    const stroke = (m.side === 'screen' ? 1 : -1) === this.fhFace ? 'fh' : 'bh';
    const nh = horiz(m.n), vh = horiz(m.v);
    if (!this.F) {
      // ilk vuruş "düz" sayılır: F, bu vuruşun kalibrasyondaki düz vuruş kadar solunda
      this.F = nh || vh || [0, 0, -1];
      if (nh) this._rotateF(-this.base[stroke].face);
    }
    let aim = 0, faceYaw = 0, swingYaw = 0;
    if (nh) faceYaw = wrap(yawTo(nh, this.F) - this.base[stroke].face);
    if (vh) swingYaw = wrap(yawTo(vh, this.F) - this.base[stroke].swing);
    const deg = PADDLE.aimFace * faceYaw + (1 - PADDLE.aimFace) * clamp(swingYaw, -60, 60);
    aim = clamp(deg / PADDLE.aimFull, -1, 1);
    // jiroskobun yatay kaymasını sil: F, bu vuruşu biraz daha "düz" sayacak yöne döner
    if (nh) this._rotateF(faceYaw * PADDLE.fAdapt);
    this.grip = stroke;
    this.cb.onSwing && this.cb.onSwing({
      power: +m.power.toFixed(3), spin: m.spin, face: Math.round(m.face), side: m.side, stroke,
      aim: +aim.toFixed(2), aimDeg: Math.round(deg), peak: Math.round(this.peak), slope: +m.slope.toFixed(2),
    });
  }

  _rotateF(deg) {
    const a = -deg * DEG; // + sağa sapma: F sağa döner
    const R = cross(this.F, UP);
    this.F = unit(add(scale(this.F, Math.cos(a)), scale(R, -Math.sin(a))));
  }

  /* -------------------------------------------------------- kalibrasyon */

  startCalibration() {
    this.calib = { idx: 0, swings: { fh: [], bh: [] }, error: null };
    this._calInfo();
  }

  cancelCalibration() { this.calib = null; }

  _calInfo() {
    const c = this.calib;
    const st = PP_CAL_STEPS[c.idx];
    this.cb.onCalStep && this.cb.onCalStep({ idx: c.idx, n: PP_CAL_STEPS.length, id: st.id, kind: st.kind, title: st.title, text: st.text, count: c.swings[st.id].length, need: st.n, error: c.error });
  }

  _calSwing(m) {
    const c = this.calib;
    const st = PP_CAL_STEPS[c.idx];
    const nh = horiz(m.n), vh = horiz(m.v);
    if (!nh || !vh || m.power < 0.25) { c.error = 'Vuruş zayıftı, biraz daha hızlı salla.'; this._calInfo(); return; }
    if (st.id === 'bh' && c.swings.fh.length) {
      // backhand diğer yüzle vurulmalı
      if (m.side === c.swings.fh[0].side) { c.error = 'Backhand\'de raketin DİĞER yüzüyle vur (telefonu elinde çevirme, sadece bileğini döndür).'; this._calInfo(); return; }
    }
    if (st.id === 'fh' && c.swings.fh.length && m.side !== c.swings.fh[0].side) { c.error = 'Forehand\'de hep aynı yüzle vur.'; this._calInfo(); return; }
    c.error = null;
    c.swings[st.id].push({ side: m.side, nh, vh });
    if (c.swings[st.id].length >= st.n) {
      c.idx++;
      if (c.idx >= PP_CAL_STEPS.length) { this._finishCal(); return; }
    }
    this._calInfo();
  }

  _finishCal() {
    const { fh, bh } = this.calib.swings;
    const meanH = (arr, k) => horiz(arr.reduce((a, s) => add(a, s[k]), [0, 0, 0]));
    // düz vuruşlarda iki yüzün de normali masaya bakar: ortalaması ileri yöndür
    const F = horiz(add(meanH(fh, 'nh'), meanH(bh, 'nh'))) || meanH(fh, 'nh');
    const base = {};
    for (const [k, arr] of [['fh', fh], ['bh', bh]]) {
      base[k] = { face: wrap(yawTo(meanH(arr, 'nh'), F)), swing: wrap(yawTo(meanH(arr, 'vh'), F)) };
    }
    const fhFace = fh[0].side === 'screen' ? 1 : -1;
    const data = { v: CAL_VERSION, fhFace, base: roundBase(base), at: Date.now(), id: Math.random().toString(36).slice(2, 8) };
    store.set(ppCalKey(this.owner), data);
    this.calib = null;
    this.data = data;
    this.fhFace = fhFace;
    this.base = data.base;
    this.F = F;
    this.cb.onCalDone && this.cb.onCalDone(data);
  }

  // Sensörsüz test için
  fake(power = 0.7, spin = 'top', aim = 0, stroke = this.grip) {
    this.cb.onSwing && this.cb.onSwing({ power, spin, face: 0, side: 'screen', stroke, aim, peak: 0, fake: true });
  }
}

function roundBase(b) {
  const r = (x) => Math.round(x * 10) / 10;
  return { fh: { face: r(b.fh.face), swing: r(b.fh.swing) }, bh: { face: r(b.bh.face), swing: r(b.bh.swing) } };
}
