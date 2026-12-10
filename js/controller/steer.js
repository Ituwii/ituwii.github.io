// Yarış direksiyonu: telefon yatay, iki elle direksiyon gibi tutulur; ekran düzlemindeki dönüş açısı = direksiyon.
// - Açı yerçekiminden: θ = atan2(gx, gy) (devicemotion.accelerationIncludingGravity). Kaymaz, mutlak.
// - Gecikmeyi azaltmak için jiroskopun ekran normali (z) eksenindeki hızıyla tamamlayıcı filtre.
//   Jiroskobun işareti / ekseni tarayıcıya göre farklı olabilir: kullanım sırasında ivmeyle karşılaştırılıp
//   kendiliğinden öğrenilir (ters ise çevrilir, uyumsuzsa kullanılmaz).
// - Değer "Ortala" anındaki açıya göre hesaplanır. Böylece telefonun hangi yana yatırıldığı (yatay-sol / yatay-sağ)
//   ve iOS/Android ivme işareti farkı (tüm eksenler ters = sabit 180° fark) kendiliğinden yok olur.
// Saf mantık, DOM yok; tests/racesteer.test.mjs sentetik veriyle dener.

const DEG = 180 / Math.PI;
const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export const STEER = {
  DEADZONE: 3,      // ° — bu kadar dönüş sayılmaz (elin titremesi)
  FULL: 40,         // ° — tam kilit (hassasiyet 0.5'te)
  FULL_MIN: 25,     // ° — hassasiyet 1
  FULL_MAX: 55,     // ° — hassasiyet 0
  CURVE: 1.25,      // üs: küçük açılarda ince ayar
  ACC_TAU: 0.12,    // sn — ivme açısına çekilme süresi (jiroskop varken)
  ACC_TAU_NOGYRO: 0.05, // sn — jiroskop yoksa ivme açısı yumuşatma
  FLAT: 0.8,        // |gz| / |g| bundan büyükse telefon yere paralel: açı belirsiz, son değer korunur
  GYRO_LEARN: 25,   // °/s — bundan hızlı dönüşlerde jiroskop işareti öğrenilir
  REGRIP: 75,       // ° — merkezden bu kadar uzakta 0.4 sn kalırsa telefon yeniden kavranmış sayılır (ör. dikeyden yataya): kendiliğinden ortalanır
  REGRIP_T: 0.4,
};

export class SteerWheel {
  constructor(opts = {}) {
    this.o = { ...STEER, ...opts };
    this.full = this.o.FULL;
    this.theta = null;     // filtrelenmiş açı (rad)
    this.center0 = null;   // merkez açısı (rad)
    this.value = 0;        // −1..1, + = sağa
    this.deg = 0;          // merkezden dönüş (°), + = sağa
    this.flat = false;
    this.landscape = true;
    this.samples = 0;
    this.gyroSign = 0;     // 0 = henüz bilinmiyor, ±1, NaN = kullanma
    this.corr = 0; this.corrN = 0;
    this.lastAcc = null;
    this.farT = 0;
    this.autoCentered = 0;
  }

  /** Hassasiyet 0..1 → tam kilit açısı */
  setSensitivity(s) {
    const k = Math.max(0, Math.min(1, s));
    this.full = k <= 0.5 ? this.o.FULL_MAX + (this.o.FULL - this.o.FULL_MAX) * (k / 0.5)
      : this.o.FULL + (this.o.FULL_MIN - this.o.FULL) * ((k - 0.5) / 0.5);
  }

  /**
   * g: [gx, gy, gz] accelerationIncludingGravity (m/s²), rz: ekran normali etrafında dönüş hızı (°/s, rotationRate.alpha) ya da null,
   * dt: sn
   */
  onMotion(g, rz, dt) {
    const gn = Math.hypot(g[0], g[1], g[2]);
    if (!(gn > 3)) return this.value;
    this.samples++;
    this.flat = Math.abs(g[2]) / gn > this.o.FLAT;
    this.landscape = Math.abs(g[0]) > Math.abs(g[1]);
    const acc = Math.atan2(g[0], g[1]);
    const useGyro = rz != null && Number.isFinite(rz) && this.gyroSign !== 0 && !Number.isNaN(this.gyroSign);
    // jiroskop işaretini ivme açısındaki değişimle karşılaştırarak öğren
    if (rz != null && Number.isFinite(rz) && this.lastAcc != null && !this.flat && Math.abs(rz) > this.o.GYRO_LEARN && dt > 0) {
      const dAcc = wrap(acc - this.lastAcc) / dt * DEG;
      if (Math.abs(dAcc) > this.o.GYRO_LEARN * 0.5) {
        this.corr += Math.sign(dAcc) === Math.sign(rz) ? 1 : -1;
        this.corrN++;
        if (this.corrN >= 12) {
          const r = this.corr / this.corrN;
          this.gyroSign = r > 0.5 ? 1 : r < -0.5 ? -1 : NaN;
          if (this.corrN > 60) { this.corr *= 0.5; this.corrN *= 0.5; } // yavaşça unut (tarayıcı değişmez ama tutuş değişebilir)
        }
      }
    }
    this.lastAcc = acc;
    if (this.flat) return this.value; // açı belirsiz: son değeri koru
    if (this.theta == null) this.theta = acc;
    if (useGyro) {
      this.theta = wrap(this.theta + this.gyroSign * rz / DEG * dt);
      const k = Math.min(1, dt / this.o.ACC_TAU);
      this.theta = wrap(this.theta + wrap(acc - this.theta) * k);
    } else {
      const k = Math.min(1, dt / this.o.ACC_TAU_NOGYRO);
      this.theta = wrap(this.theta + wrap(acc - this.theta) * k);
    }
    if (this.center0 == null) this.center0 = this.theta;
    this.compute();
    if (Math.abs(this.deg) > this.o.REGRIP) {
      this.farT += dt;
      if (this.farT > this.o.REGRIP_T) { this.farT = 0; this.autoCentered++; this.center(); }
    } else this.farT = 0;
    return this.value;
  }

  /** Şu anki tutuşu düz (0) kabul et */
  center() { if (this.theta != null) this.center0 = this.theta; this.compute(); }

  compute() {
    if (this.theta == null || this.center0 == null) { this.value = 0; this.deg = 0; return; }
    // saat yönünde çevirmek (ekrana bakan kişiye göre) = sağa. atan2(gx, gy) saat yönünün tersinde artar.
    const d = -wrap(this.theta - this.center0) * DEG;
    this.deg = d;
    const a = Math.max(0, Math.abs(d) - this.o.DEADZONE) / Math.max(1, this.full - this.o.DEADZONE);
    this.value = Math.sign(d) * Math.min(1, Math.pow(Math.min(1, a), this.o.CURVE));
  }
}
