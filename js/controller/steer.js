// Yarış direksiyonu: telefon yatay (uzun kenar yere paralel), iki elle tutulur.
// Direksiyon = telefonun uzun kenarının eğimi: sağ ucu aşağı inerse sağa döner.
// - Açı yerçekiminden: e = asin(gy / |g|) × taraf. Telefon dik de, geriye yatık da, neredeyse düz de
//   (Asphalt gibi) tutulsa çalışır; ekranın ne kadar yatık olduğu açıyı değiştirmez.
//   (İlk sürüm ekran düzlemindeki dönüşü ölçüyordu; telefon yatık tutulunca değer donuyordu:
//    kullanıcı iPhone'da "hiç dönmüyor" dedi, 2026-12-10.)
// - taraf = sign(gx): telefonun hangi yana yatırıldığı (üstü solda mı sağda mı). gy × sign(gx) çarpımı
//   iOS/Android ivme işareti farkından (tüm eksenler ters) etkilenmez.
// - Değer "Ortala" anındaki eğime göredir. Telefon ters yana çevrilince ya da 75°'den uzakta 0.4 sn kalınca
//   kendiliğinden yeniden ortalanır.
// - uiRot: ekran dik kilitliyken kumandanın kaç derece döndürüleceği (fiziksel yön için gz işaretinden
//   platformun ivme kuralı tahmin edilir: ekran kullanıcıya bakarken genelde biraz yukarı da bakar).
// Saf mantık, DOM yok; tests/racesteer.test.mjs sentetik veriyle dener.

const DEG = 180 / Math.PI;

export const STEER = {
  DEADZONE: 3,      // ° — bu kadar eğim sayılmaz (elin titremesi)
  FULL: 40,         // ° — tam kilit (hassasiyet 0.5'te)
  FULL_MIN: 25,     // ° — hassasiyet 1
  FULL_MAX: 55,     // ° — hassasiyet 0
  CURVE: 1.25,      // üs: küçük açılarda ince ayar
  TAU: 0.04,        // sn — ivme yumuşatma (gecikme ≈ 40 ms)
  SIDE_MIN: 0.1,    // |gx|/|g| bundan büyükse telefonun hangi yana yatırıldığı okunur
  CONV_MIN: 0.35,    // |gz|/|g| bundan büyükse ivme işaret kuralı okunur
  UPRIGHT: 0.8,     // |gy|/|g| bundan büyükse telefon dik (uzun kenar dikey): "yan çevir" uyarısı
  UPRIGHT_T: 0.6,   // sn — bu kadar dik kaldıktan sonra yana geçince yeniden ortalanır (sert direksiyon sayılmaz)
  REGRIP: 75,       // ° — merkezden bu kadar uzakta 0.4 sn kalırsa yeniden ortalanır
  REGRIP_T: 0.4,
};

export class SteerWheel {
  constructor(opts = {}) {
    this.o = { ...STEER, ...opts };
    this.full = this.o.FULL;
    this.theta = null;     // filtrelenmiş eğim (rad), + = sağ uç aşağı
    this.center0 = null;
    this.value = 0;        // −1..1, + = sağa
    this.deg = 0;          // merkezden eğim (°), + = sağa
    this.side = 0;         // sign(gx), 0 = henüz bilinmiyor
    this.conv = 1;         // ivme işaret kuralı (+1: ekran yukarı bakınca gz > 0)
    this.upright = false;  // telefon dik tutuluyor
    this.landscape = true;
    this.uprightT = 0;
    this.flat = false;     // geriye uyumluluk (artık değer dondurulmaz)
    this.uiRot = 90;       // dik kilitli sayfada kumandanın dönüşü (°, CSS saat yönü)
    this.samples = 0;
    this.farT = 0;
    this.autoCentered = 0;
    this.locked = false;
    this.lockSide = 0;
    this.rawSide = 0;
  }

  /** Hassasiyet 0..1 → tam kilit açısı */
  setSensitivity(s) {
    const k = Math.max(0, Math.min(1, s));
    this.full = k <= 0.5 ? this.o.FULL_MAX + (this.o.FULL - this.o.FULL_MAX) * (k / 0.5)
      : this.o.FULL + (this.o.FULL_MIN - this.o.FULL) * ((k - 0.5) / 0.5);
  }

  /**
   * Yarış sırasında kilit: tutuş (hangi yan) sabitlenir. Sert direksiyon (dik tutuşa benzeyen 70–110°)
   * "yan çevir" uyarısı çıkarmaz, kumandayı döndürmez, merkezi kaydırmaz. Kullanıcı: "çok sola ve sağa
   * alınca ekrana bir şey gelip direksiyon bozuluyor" (2026-12-10). Kilitliyken telefon henüz dik tutuluyorsa
   * yana çevrildiği ilk anda bir kez ortalanır.
   */
  lock(on) {
    this.locked = !!on;
    this.lockSide = on && !this.upright && this.side ? this.side : 0;
    if (this.lockSide) this.uiRot = this.conv * this.lockSide > 0 ? 90 : -90;
  }

  /** "Ortala" düğmesi: kilitliyken tutuşu (yanı) da yeniden okur */
  recenter() {
    if (!this.locked) { this.center(); return; }
    this.lockSide = !this.upright && this.rawSide ? this.rawSide : 0;
    if (this.lockSide) { this.side = this.lockSide; this.uiRot = this.conv * this.lockSide > 0 ? 90 : -90; }
    this.theta = null; this.center0 = null; this.value = 0; this.deg = 0;
  }

  /** "Telefonu yan çevir" uyarısı gösterilmeli mi */
  get heldUpright() {
    return this.locked ? !this.lockSide && this.upright : this.uprightT > this.o.UPRIGHT_T;
  }

  /** g: [gx, gy, gz] accelerationIncludingGravity (m/s²); _rz kullanılmıyor (eski arayüz); dt: sn */
  onMotion(g, _rz, dt) {
    const gn = Math.hypot(g[0], g[1], g[2]);
    if (!(gn > 3)) return this.value;
    this.samples++;
    const gx = g[0] / gn, gy = g[1] / gn, gz = g[2] / gn;
    const wasUpright = this.uprightT > this.o.UPRIGHT_T;
    this.upright = Math.abs(gy) > this.o.UPRIGHT;
    this.uprightT = this.upright ? this.uprightT + dt : 0;
    this.landscape = !this.upright;
    if (Math.abs(gz) > this.o.CONV_MIN) this.conv = Math.sign(gz);
    const asg = Math.asin(Math.max(-1, Math.min(1, gy)));
    if (Math.abs(gx) > this.o.SIDE_MIN) this.rawSide = Math.sign(gx);
    if (this.locked) return this.onLocked(gx, asg, dt);
    // dikten yana geçiş ya da ters yana çevirme: yeni tutuş düz kabul edilir
    let flipped = wasUpright && !this.upright && this.samples > 1;
    if (Math.abs(gx) > this.o.SIDE_MIN) {
      const sd = Math.sign(gx);
      if (sd !== this.side && this.samples > 1) flipped = true;
      this.side = sd;
    }
    const side = this.side || 1;
    this.uiRot = this.conv * side > 0 ? 90 : -90;
    const e = asg * side;
    if (this.theta == null || flipped) this.theta = e;
    else this.theta += (e - this.theta) * Math.min(1, dt / this.o.TAU);
    if (this.center0 == null || flipped) { this.center0 = this.theta; if (flipped) this.autoCentered++; }
    this.compute();
    if (Math.abs(this.deg) > this.o.REGRIP) {
      this.farT += dt;
      if (this.farT > this.o.REGRIP_T) { this.farT = 0; this.autoCentered++; this.center(); }
    } else this.farT = 0;
    return this.value;
  }

  onLocked(gx, asg, dt) {
    if (!this.lockSide) {
      // geri sayımda dik tutuluyordu: yana çevrildiği ilk anda tutuşu al ve ortala
      if (this.upright || Math.abs(gx) <= this.o.SIDE_MIN) { this.value = 0; this.deg = 0; return 0; }
      this.lockSide = this.side = Math.sign(gx);
      this.uiRot = this.conv * this.lockSide > 0 ? 90 : -90;
      this.theta = this.center0 = asg * this.lockSide;
      this.autoCentered++;
    }
    const s = this.lockSide;
    let e = asg * s;
    // 90°'yi geçen direksiyon: gx işaret değiştirir; açıyı sürekli uzat (110° = 110°, 70° değil)
    if (gx * s < 0 && Math.abs(e) > Math.PI / 3) e = Math.sign(e) * (Math.PI - Math.abs(e));
    if (this.theta == null) this.theta = e;
    else this.theta += (e - this.theta) * Math.min(1, dt / this.o.TAU);
    if (this.center0 == null) this.center0 = this.theta;
    this.compute();
    return this.value;
  }

  /** Şu anki tutuşu düz (0) kabul et */
  center() { if (this.theta != null) this.center0 = this.theta; this.compute(); }

  compute() {
    if (this.theta == null || this.center0 == null) { this.value = 0; this.deg = 0; return; }
    const d = (this.theta - this.center0) * DEG;
    this.deg = d;
    const a = Math.max(0, Math.abs(d) - this.o.DEADZONE) / Math.max(1, this.full - this.o.DEADZONE);
    this.value = Math.sign(d) * Math.min(1, Math.pow(Math.min(1, a), this.o.CURVE));
  }
}
