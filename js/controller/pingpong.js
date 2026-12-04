// Masa tenisi raket analizi (telefonda çalışır; iPad'e tek küçük `ttswing` mesajı gider).
//
// Telefon küçük bir raket gibi tutulur: alt ucundan kavranır, ekran (ya da arka yüz) raketin yüzüdür.
// 1) Yönelim: jiroskop integrali + işletim sisteminin verdiği yerçekimi ile eğim düzeltmesi (boks ile aynı).
//    Böylece ivme dünya çerçevesine çevrilir (yukarı = +y).
// 2) Vuruş: |ω| eşiği aşılınca başlar, tepe geçilince biter (tenis gibi). Güç tepe |ω|'dan.
// 3) Falso: vuruş boyunca dünya çerçevesindeki hız (ivme integrali). Yukarı doğru hareket = topspin,
//    aşağı doğru = kesme.
// 4) Raket açısı: tepe anında telefonun z ekseni (ekran normali) dünyada nereye bakıyor? Vuran yüz,
//    hareket yönüne bakan yüzdür (ekran ya da arka). Açı = vuran yüzün normalinin yatayla açısı
//    (+ açık / yukarı bakıyor, − kapalı / aşağı bakıyor).
// Ayar sabitleri ve gerekçe: docs/HAREKET.md → Masa tenisi.

import { MotionCal, DEG, dot, sub, add, scale, norm, unit, cross, clamp, qstep, qrot, qmul, qnorm } from './motion.js';

const UP = [0, 1, 0];

export const PADDLE = {
  fullPower: 1400,   // °/s — tam güç
  maxT: 0.26,        // sn — vuruş penceresi üst sınırı
  preRoll: 0.08,     // sn — eşikten önceki örnekler de hız integraline katılır
  cooldown: 0.35,    // sn — vuruştan sonra yeni vuruş algılanmaz
  spinSlope: 0.35,   // |dikey / yatay hız| bu oranı aşarsa falso (topspin / kesme)
  spinVy: 0.35,      // m/s — en az dikey hız
};

function fromTo(a, b) {
  const c = cross(a, b), d = dot(a, b);
  if (d < -0.9999) return [0, 1, 0, 0];
  return qnorm([1 + d, c[0], c[1], c[2]]);
}

export class PaddleSwing {
  /** cb: onSwing({power, spin, face, side, peak, vy, slope}), onLevel(0..1) */
  constructor(cb = {}) {
    this.cb = cb;
    this.cal = new MotionCal();
    this.threshold = 290;  // °/s
    this.q = null;
    this.upLP = null;
    this.buf = [];
    this.state = 'idle';
    this.coolUntil = 0;
    this.lastT = 0;
    this.samples = 0;
    this._h = (e) => this.feed(e, performance.now());
  }

  setSensitivity(v) { this.threshold = 420 - clamp(v, 0, 1) * 260; }
  enable() { window.addEventListener('devicemotion', this._h); }
  disable() { window.removeEventListener('devicemotion', this._h); }

  feed(e, now) {
    // telefon rakette: kullanıcı ekrana bakmıyor, ivme işareti öğrenilmez (kayıtlı değer)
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
    this._step(s);
  }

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
      this.peak = s.wn; this.qPeak = s.q; this.vAtPeak = null;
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

  _emit(t) {
    this.state = 'idle';
    this.coolUntil = t + PADDLE.cooldown;
    // raketin temas anındaki hızı: tepe anındaki hız (yoksa en büyük hız)
    const v = norm(this.vAtPeak) > 0.3 * this.vmaxN ? this.vAtPeak : this.vmax;
    const vh = Math.hypot(v[0], v[2]);
    const vy = v[1];
    const slope = vh > 0.05 ? vy / vh : 0;
    let spin = 'flat';
    if (slope > PADDLE.spinSlope && vy > PADDLE.spinVy) spin = 'top';
    else if (slope < -PADDLE.spinSlope && vy < -PADDLE.spinVy) spin = 'back';
    // vuran yüz: ekran normali (cihaz z) hareket yönüne bakıyorsa ekran, değilse arka yüz
    const nW = qrot(this.qPeak, [0, 0, 1]);
    const along = dot(nW, v);
    const side = along >= 0 ? 'screen' : 'back';
    const n = side === 'screen' ? nW : scale(nW, -1);
    const face = Math.asin(clamp(n[1], -1, 1)) / DEG;
    const p = clamp((this.peak - this.threshold) / (PADDLE.fullPower - this.threshold), 0, 1);
    const power = Math.sqrt(p) * 0.85 + 0.15;
    this.cb.onSwing && this.cb.onSwing({
      power: +power.toFixed(3), spin, face: Math.round(face), side,
      peak: Math.round(this.peak), vy: +vy.toFixed(2), slope: +slope.toFixed(2), edge: +(Math.abs(along) / (norm(v) || 1)).toFixed(2),
    });
  }

  // Sensörsüz test için
  fake(power = 0.7, spin = 'top', face = 0) {
    this.cb.onSwing && this.cb.onSwing({ power, spin, face, side: 'screen', peak: 0, fake: true });
  }
}
