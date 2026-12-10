// Araba fiziği: yarı-gerçekçi bisiklet modeli.
// - Motor gücü eğrisi (P / v, üst sınır F), hava sürüklemesi, yuvarlanma direnci
// - Ön/arka lastik kayma açısı → doyumlu yanal kuvvet (tanh), ağırlık aktarımı, sürtünme çemberi (arka)
// - Hıza bağlı direksiyon sınırı ve hafif denge yardımı (savrulmayı yumuşatır, tamamen engellemez)
// Yön kuralı: heading h, ileri f = (cos h, sin h), sağ r = (-sin h, cos h). steer +1 = sağa.

export const CAR = {
  MASS: 1300, IZ: 2100, A: 1.25, B: 1.35, H: 0.42, // ağırlık merkezi önden A, arkadan B (m), yükseklik H
  CF: 85000, CR: 125000,   // viraj sertliği (N/rad)
  MU: 1.15,                // lastik tutunması
  POWER: 130000,           // W
  FMAX: 7200,              // N — düşük hızda çekiş sınırı
  DRAG: 0.42,              // N/(m/s)²
  ROLL: 160,               // N — yuvarlanma
  BRAKE: 13000,            // N
  REVERSE: 2600,           // N — durunca fren = geri vites
  NITRO_POWER: 1.45,       // nitroda güç çarpanı
  NITRO_FORCE: 3200,       // N — nitroda ek itiş
  PAD_FORCE: 4200,         // N — hız şeridi ek itişi
  STEER_RATE: 3.2,         // rad/s — direksiyon dönüş hızı
  STEER_MAX: 0.55,         // rad — düşük hızda tam kilit
  STEER_V: 24,             // bu hızda (m/s) kilit yarıya iner
  STEER_MIN: 0.07,         // rad — yüksek hızda en az kilit
  ASSIST: 0.5,             // denge yardımı (0 = yok, 1 = güçlü)
  // Fren (2026-12-10, kullanıcı: "frene basınca hemen kayıyor" → "gerçek hayattaki gibi": ABS + ESC'li araba)
  BRAKE_RISE: 0.15,        // sn — fren basıncı (hidrolik) bu sürede dolar
  BRAKE_FALL: 0.08,        // sn — bırakınca boşalma
  REAR_BRAKE_GRIP: 0.3,    // EBD: arka fren, arka lastik tutunmasının en fazla bu payını kullanır
  ESC_BRAKE_BETA: 0.04,    // rad — frende kayma açısı eşiği (normalde 0.12)
  ESC_BRAKE_K: 8,          // frende denge yardımı sönüm çarpanı
  LEN: 4.4, WID: 1.9,
};

export function makeCar(x, z, h) {
  return { x, z, h, vx: 0, vy: 0, r: 0, delta: 0, ax: 0, brakeP: 0, slip: 0, wheelSpin: 0, rpm: 0, gear: 1 };
}

/** Hıza bağlı en büyük direksiyon açısı (yardım) */
export function steerLimit(v, P = CAR) {
  return Math.max(P.STEER_MIN, P.STEER_MAX / (1 + (v / P.STEER_V) ** 2));
}

/**
 * input: {steer -1..1, gas 0..1, brake 0..1, nitro bool (yakılıyor mu), pad bool (hız şeridinde mi)}
 * dt: alt adım (≤ 1/60)
 */
export function stepCar(c, input, dt, P = CAR) {
  const L = P.A + P.B;
  const v = c.vx;
  const speed = Math.hypot(c.vx, c.vy);
  // direksiyon (oranı sınırlı)
  const target = (input.steer || 0) * steerLimit(Math.abs(v), P);
  const ds = Math.max(-P.STEER_RATE * dt, Math.min(P.STEER_RATE * dt, target - c.delta));
  c.delta += ds;

  // boyuna kuvvet
  const gas = input.gas || 0;
  // fren basıncı rampası: düğme dijital ama fren hidrolik gibi ~0.15 sn'de dolar
  const bIn = input.brake || 0, bp = c.brakeP || 0;
  c.brakeP = bIn > bp ? Math.min(bIn, bp + dt / P.BRAKE_RISE) : Math.max(bIn, bp - dt / P.BRAKE_FALL);
  const brake = c.brakeP;
  const braking = brake > 0 && v > 0.5;
  let fx = 0;
  const pw = P.POWER * (input.nitro ? P.NITRO_POWER : 1);
  if (gas > 0) fx += gas * Math.min(P.FMAX * (input.nitro ? 1.25 : 1), pw / Math.max(Math.abs(v), 1));
  if (input.nitro) fx += P.NITRO_FORCE;
  if (input.pad) fx += P.PAD_FORCE;
  if (brake > 0) {
    if (v > 0.5) fx -= brake * P.BRAKE;
    else if (gas <= 0) fx -= brake * P.REVERSE; // geri vites
  }
  fx -= P.DRAG * v * Math.abs(v) + P.ROLL * Math.sign(v);
  if (Math.abs(v) < 0.3 && gas <= 0 && brake <= 0) { c.vx *= 0.9; fx = 0; }

  // ağırlık aktarımı
  const g = 9.81, m = P.MASS;
  const fzF = Math.max(0.2 * m * g, m * g * P.B / L - m * c.ax * P.H / L);
  const fzR = Math.max(0.2 * m * g, m * g * P.A / L + m * c.ax * P.H / L);

  // yanal kuvvetler
  let fyF = 0, fyR = 0;
  const vxs = Math.max(Math.abs(v), 0.5) * Math.sign(v || 1);
  const aF = Math.atan2(c.vy + P.A * c.r, Math.abs(vxs)) - c.delta * Math.sign(vxs);
  const aR = Math.atan2(c.vy - P.B * c.r, Math.abs(vxs));
  const maxF = P.MU * fzF;
  // arkadan itiş; frende frenin %30'u arkada ama EBD arka lastiğin yanal tutunmasını korur
  const rearLong = fx > 0 ? Math.min(fx, P.MU * fzR * 0.95) : Math.min(Math.abs(fx) * 0.3, P.MU * fzR * (braking ? P.REAR_BRAKE_GRIP : 0.95));
  const maxR = Math.sqrt(Math.max(0.05 * (P.MU * fzR) ** 2, (P.MU * fzR) ** 2 - rearLong ** 2));
  fyF = -maxF * Math.tanh(P.CF * aF / maxF);
  fyR = -maxR * Math.tanh(P.CR * aR / maxR);
  // boyuna kuvvet de tutunmayla sınırlı (patinaj / kilitlenme yok, ABS + çekiş kontrolü)
  const fxMax = P.MU * (fzF + fzR) * 0.98;
  fx = Math.max(-fxMax, Math.min(fxMax, fx));

  // dinamik model (düşük hızda kinematiğe karışır)
  const ax = (fx - fyF * Math.sin(c.delta)) / m + c.vy * c.r;
  const ay = (fyF * Math.cos(c.delta) + fyR) / m - c.vx * c.r;
  const yawAcc = (P.A * fyF * Math.cos(c.delta) - P.B * fyR) / P.IZ;
  c.vx += ax * dt;
  c.vy += ay * dt;
  c.r += yawAcc * dt;
  c.ax += ((fx / m) - c.ax) * Math.min(1, dt * 8); // süspansiyon gecikmesi

  const blend = Math.min(1, Math.max(0, (Math.abs(c.vx) - 2) / 4)); // 2→6 m/s arası geçiş
  if (blend < 1) {
    const rk = c.vx * Math.tan(c.delta) / L;
    c.r = c.r * blend + rk * (1 - blend);
    c.vy *= blend;
  }
  // denge yardımı (ESC benzeri): dönüş hızı tutunmanın izin verdiğini aşarsa ve gövde kayma açısı büyürse sönümle
  if (P.ASSIST > 0 && Math.abs(c.vx) > 3) {
    const rMax = P.MU * 9.81 / Math.abs(c.vx) * 1.05;
    if (Math.abs(c.r) > rMax) c.r -= Math.sign(c.r) * (Math.abs(c.r) - rMax) * Math.min(1, P.ASSIST * dt * 12);
    const beta = Math.atan2(c.vy, Math.abs(c.vx));
    const b0 = braking ? P.ESC_BRAKE_BETA : 0.12;
    if (Math.abs(beta) > b0) {
      const k = P.ASSIST * dt * 4 * (braking ? P.ESC_BRAKE_K : 1) * (Math.abs(beta) - b0) / Math.abs(beta);
      c.vy -= c.vy * Math.min(0.5, k);
      c.r -= (c.r - c.vx * Math.tan(c.delta) / L) * Math.min(0.5, k);
    }
  }

  // konum
  const ch = Math.cos(c.h), sh = Math.sin(c.h);
  c.x += (c.vx * ch - c.vy * sh) * dt;
  c.z += (c.vx * sh + c.vy * ch) * dt;
  c.h += c.r * dt;
  c.slip = Math.atan2(Math.abs(c.vy), Math.max(Math.abs(c.vx), 1));
  c.wheelSpin += c.vx * dt / 0.33;
  // gösterge için vites / devir
  const kmh = Math.abs(c.vx) * 3.6;
  const gears = [0, 50, 90, 130, 170, 210, 999];
  let gear = 1; while (kmh > gears[gear] && gear < 6) gear++;
  c.gear = c.vx < -0.5 ? 0 : gear;
  c.rpm = 0.25 + 0.75 * Math.min(1, (kmh - gears[gear - 1]) / (gears[gear] - gears[gear - 1] || 1));
  return speed;
}

/** Yerel hız ↔ dünya hızı */
export function worldVel(c) {
  const ch = Math.cos(c.h), sh = Math.sin(c.h);
  return [c.vx * ch - c.vy * sh, c.vx * sh + c.vy * ch];
}
export function setWorldVel(c, wx, wz) {
  const ch = Math.cos(c.h), sh = Math.sin(c.h);
  c.vx = wx * ch + wz * sh;
  c.vy = -wx * sh + wz * ch;
}
