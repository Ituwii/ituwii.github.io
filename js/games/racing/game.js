// Yarış oyun motoru (render'dan bağımsız, node'da test edilir).
// Geri sayım → yarış → bitiş. Tur sayımı pist boyunca kesintisiz mesafeyle (dist) yapılır:
// geri gidip yeniden geçmek turu iki kez saymaz. Duvar teması, araba çarpışması, nitro kutuları,
// hız şeritleri, CPU sürücüler (ideal rotayı izler) ve sıralama burada.
import { Track, angDiff } from './track.js';
import { buildRacingLine } from './racingline.js';
import { CAR, makeCar, stepCar, steerLimit, worldVel, setWorldVel } from './car.js';
import { mapById } from './maps.js';
import { mulberry32 } from '../golf/rng.js';

export const RACE = {
  STEP: 1 / 120,
  COUNTDOWN: 3.5,        // sn — 3, 2, 1, BAŞLA
  NITRO_BURN: 3.2,       // sn — dolu çubuk bu kadar yanar
  NITRO_PICK: 0.35,      // kutu başına çubuk
  PICK_R: 2.8,           // m — kutu toplama yarıçapı
  RESPAWN: 8,            // sn — kutu yeniden çıkar
  PAD_LEN: 14, PAD_W: 5, // m — hız şeridi
  PAD_T: 1.4,            // sn — şerit itişi süresi
  WALL_E: 0.25,          // duvardan sekme
  CAR_R: 1.0,            // çarpışma dairesi yarıçapı (arabada önde ve arkada birer tane)
  CAR_OFF: 1.25,
  INPUT_TIMEOUT: 1.5,    // sn — bu kadar komut gelmezse gaz bırakılır
  FINISH_WAIT: 25,       // sn — ilk bitirenden sonra yarış en geç bu kadar sürer
  START_NITRO: 0.25,
};

export const DIFFICULTY = {
  easy: { name: 'Kolay', pace: 0.84, err: 1.6 },
  normal: { name: 'Orta', pace: 0.91, err: 1.0 },
  hard: { name: 'Zor', pace: 0.975, err: 0.5 },
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * players: [{ name, color, human, cid }]  (sırası = ızgara sırası; insanlar önce gelir, CPU'lar arkadan)
 * opts: { laps, map, difficulty, seed }
 */
export class RaceGame {
  constructor({ players, laps = 3, map = 'night', difficulty = 'normal', seed = (Math.random() * 1e9) | 0 }) {
    this.listeners = {};
    this.map = mapById(map);
    this.track = new Track(this.map.points, this.map.width);
    this.line = buildRacingLine(this.track);
    this.laps = laps;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.normal;
    this.rng = mulberry32(seed);
    this.time = 0;
    this.raceTime = 0;
    this.acc = 0;
    this.phase = 'countdown';
    this.cdShown = 4;
    this.firstFinish = null;
    this.overAt = null;
    const T = this.track;
    // ızgara: başlangıç çizgisinin gerisinde, 2'li sıralar
    this.cars = players.map((p, i) => {
      const row = Math.floor(i / 2), side = i % 2 ? 1 : -1;
      const s = T.length - 8 - row * 9 - (i % 2) * 3;
      const pt = T.point(s, side * 3.6);
      const car = makeCar(pt.x, pt.z, pt.heading);
      const pr = T.project(pt.x, pt.z);
      return {
        idx: i, name: p.name, color: p.color, human: !!p.human, cid: p.cid || null,
        car, input: { steer: 0, gas: 0, brake: 0, nitro: false }, inputAt: 0,
        nitro: RACE.START_NITRO, nitroOn: false, padT: 0, onPad: false,
        hint: pr.i, s: pr.s, lat: pr.lat, dist: T.deltaS(0, pr.s) < 0 ? pr.s - T.length : pr.s,
        lap: 0, lapStart: 0, lapTimes: [], best: null, finished: false, finishTime: null, place: i + 1,
        wrong: false, wrongT: 0, wallT: 0, bumpT: 0, ghostT: 0, lineRatio: 0, kmh: 0,
        ai: { pace: this.diff.pace * (0.985 + this.rng() * 0.03), off: 0, err: 0, errT: 0, stuck: 0, rev: 0 },
      };
    });
    this.pickups = this.map.pickups.map((p) => {
      const s = p.s * T.length; const pt = T.point(s, p.lat);
      return { s, lat: p.lat, x: pt.x, z: pt.z, active: true, respawn: 0 };
    });
    this.pads = this.map.pads.map((p) => {
      const s = p.s * T.length; const pt = T.point(s, p.lat);
      return { s, lat: p.lat, x: pt.x, z: pt.z, heading: pt.heading };
    });
    this.order = this.cars.map((c) => c.idx);
  }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }

  /** Telefondan gelen komut: s direksiyon −1..1 (+ sağ), g gaz, b fren, n nitro */
  setInput(idx, { s = 0, g = 0, b = 0, n = false } = {}) {
    const c = this.cars[idx];
    if (!c) return;
    c.input = { steer: clamp(+s || 0, -1, 1), gas: g ? 1 : 0, brake: b ? 1 : 0, nitro: !!n };
    c.inputAt = this.time;
  }

  setHuman(idx, on, cid = null) {
    const c = this.cars[idx];
    if (!c) return;
    c.human = on;
    if (cid) c.cid = cid;
    c.input = { steer: 0, gas: 0, brake: 0, nitro: false };
  }

  update(dt) {
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= RACE.STEP) { this.acc -= RACE.STEP; this.step(RACE.STEP); }
  }

  step(dt) {
    this.time += dt;
    if (this.phase === 'countdown') {
      const left = RACE.COUNTDOWN - this.time;
      const n = Math.ceil(left);
      if (n < this.cdShown && n >= 1 && n <= 3) { this.cdShown = n; this.emit('countdown', { n }); }
      if (left <= 0) { this.phase = 'race'; this.emit('go', {}); }
      return;
    }
    if (this.phase === 'race' || this.phase === 'done') this.raceTime += dt;
    for (const c of this.cars) this.driveCar(c, dt);
    this.collideCars();
    for (const p of this.pickups) if (!p.active && (p.respawn -= dt) <= 0) p.active = true;
    this.rank();
    if (this.phase === 'race') this.checkOver();
    else if (this.phase === 'done' && this.overAt != null && this.time >= this.overAt) {
      this.overAt = null;
      this.phase = 'over';
      this.emit('over', { results: this.results() });
    }
  }

  driveCar(c, dt) {
    const T = this.track;
    let inp;
    if (!c.human || c.finished) inp = c._in = this.aiInput(c, c.finished ? 0.75 : 1);
    else {
      inp = c.input;
      if (this.time - c.inputAt > RACE.INPUT_TIMEOUT) inp = { steer: 0, gas: 0, brake: 0.3, nitro: false };
    }
    c.nitroOn = !!inp.nitro && c.nitro > 0.01;
    if (c.nitroOn) c.nitro = Math.max(0, c.nitro - dt / RACE.NITRO_BURN);
    if (c.padT > 0) c.padT -= dt;
    if (c.ghostT > 0) c.ghostT -= dt; // sıkışan CPU kısa süre diğer arabalardan geçebilir
    c.brakeOn = inp.brake > 0 && c.car.vx > 0.5;
    stepCar(c.car, { steer: inp.steer, gas: inp.gas, brake: inp.brake, nitro: c.nitroOn, pad: c.padT > 0 }, dt);

    // pist izdüşümü ve ilerleme
    const pr = T.project(c.car.x, c.car.z, c.hint);
    const dS = T.deltaS(c.s, pr.s);
    c.dist += dS;
    c.s = pr.s; c.lat = pr.lat; c.hint = pr.i;

    // duvar
    const lim = T.half - CAR.WID / 2 - 0.1;
    if (Math.abs(c.lat) > lim) {
      const sg = Math.sign(c.lat);
      const nx = -T.tz[pr.i] * sg, nz = T.tx[pr.i] * sg; // dışa doğru
      const over = Math.abs(c.lat) - lim;
      c.car.x -= nx * over; c.car.z -= nz * over;
      c.lat = sg * lim;
      const [wx, wz] = worldVel(c.car);
      const vn = wx * nx + wz * nz;
      if (vn > 0) {
        const tx = wx - vn * nx, tz = wz - vn * nz;
        const fr = 1 - Math.min(0.35, vn * 0.03);
        setWorldVel(c.car, tx * fr - RACE.WALL_E * vn * nx, tz * fr - RACE.WALL_E * vn * nz);
        c.car.r *= 0.6;
        if (vn > 1.5 && this.time - c.wallT > 0.4) { c.wallT = this.time; this.emit('wall', { idx: c.idx, impact: vn }); }
      }
    }

    // ters yön
    const [wx, wz] = worldVel(c.car);
    const vt = wx * T.tx[pr.i] + wz * T.tz[pr.i];
    if (vt < -3) c.wrongT += dt; else if (vt > 2) c.wrongT = 0;
    const wrong = c.wrongT > 1;
    if (wrong !== c.wrong) { c.wrong = wrong; this.emit('wrongway', { idx: c.idx, on: wrong }); }

    // kutular ve şeritler
    if (this.phase !== 'countdown') {
      for (const p of this.pickups) {
        if (p.active && (p.x - c.car.x) ** 2 + (p.z - c.car.z) ** 2 < RACE.PICK_R ** 2) {
          p.active = false; p.respawn = RACE.RESPAWN;
          c.nitro = Math.min(1, c.nitro + RACE.NITRO_PICK);
          this.emit('pickup', { idx: c.idx, nitro: c.nitro });
        }
      }
      let on = false;
      for (const p of this.pads) if (Math.abs(T.deltaS(p.s, c.s)) < RACE.PAD_LEN / 2 && Math.abs(c.lat - p.lat) < RACE.PAD_W / 2) on = true;
      if (on && !c.onPad) { c.padT = RACE.PAD_T; this.emit('boost', { idx: c.idx, kind: 'pad' }); }
      c.onPad = on;
    }

    c.kmh = Math.round(Math.abs(c.car.vx) * 3.6);
    c.lineRatio = Math.max(0, c.car.vx) / this.line.v[pr.i];

    // tur
    const done = Math.floor(c.dist / T.length);
    if (done > c.lap && !c.finished) {
      c.lap = done;
      const lt = this.raceTime - c.lapStart;
      c.lapStart = this.raceTime;
      c.lapTimes.push(lt);
      const best = c.best == null || lt < c.best;
      if (best) c.best = lt;
      if (c.lap >= this.laps) {
        c.finished = true;
        c.finishTime = this.raceTime;
        if (this.firstFinish == null) this.firstFinish = this.time;
        this.rank();
        this.emit('finish', { idx: c.idx, place: c.place, time: c.finishTime, best: c.best });
      } else {
        this.emit('lap', { idx: c.idx, lap: c.lap + 1, laps: this.laps, time: lt, best, final: c.lap + 1 === this.laps });
      }
    }
  }

  /** CPU sürücü: ideal rotayı saf takip (pure pursuit) + hız profili */
  aiInput(c, paceMul = 1) {
    const T = this.track, Ln = this.line, car = c.car;
    const v = Math.max(0, car.vx);
    const ai = c.ai;
    // hata (insan gibi küçük sapmalar) ve sollama kaydırması
    if ((ai.errT -= RACE.STEP) <= 0) { ai.errT = 1.5 + this.rng() * 2; ai.err = (this.rng() - 0.5) * 2 * this.diff.err; }
    let wantOff = 0;
    for (const o of this.cars) {
      if (o === c) continue;
      const ahead = T.deltaS(c.s, o.s);
      if (ahead > 0 && ahead < 14 && Math.abs(o.lat - (Ln.lat[c.hint] + ai.off)) < 2.6 && o.car.vx < car.vx + 2) {
        wantOff = o.lat > Ln.lat[c.hint] ? -3.6 : 3.6;
      }
    }
    ai.off += (wantOff + ai.err - ai.off) * Math.min(1, RACE.STEP * 1.5);
    const look = 7 + 0.5 * v;
    const j = T.wrap(c.hint + Math.round(look / T.ds));
    const lat = clamp(Ln.lat[j] + ai.off, -T.half + 1.6, T.half - 1.6);
    const tx = T.x[j] - T.tz[j] * lat, tz = T.z[j] + T.tx[j] * lat;
    const err = angDiff(car.h, Math.atan2(tz - car.z, tx - car.x));
    const want = Math.atan(2 * (CAR.A + CAR.B) * Math.sin(err) / Math.max(look, 1));
    const steer = clamp(want / steerLimit(v), -1, 1);
    // hız: önümüzdeki kısa bölgenin en düşük hedef hızı
    let pace = ai.pace * paceMul;
    const humans = this.cars.filter((o) => o.human && !o.finished);
    if (humans.length && !c.finished) {
      const lead = Math.max(...humans.map((h) => h.dist));
      const gap = c.dist - lead;
      if (gap > 120) pace *= 0.94; else if (gap < -150) pace *= 1.03; // hafif lastik bant
    }
    let tv = Infinity;
    const span = Math.round((4 + v * 0.25) / T.ds);
    for (let d = 0; d <= span; d += 2) tv = Math.min(tv, Ln.v[T.wrap(c.hint + d)]);
    tv *= pace;
    let gas = 1, brake = 0;
    if (v > tv + 0.8) { gas = 0; brake = clamp((v - tv) / 5, 0.2, 1); } else if (v > tv) gas = 0.3;
    const straight = Ln.v[T.wrap(c.hint + Math.round(60 / T.ds))] > 44 && Ln.v[c.hint] > 40;
    const nitro = straight && c.nitro > 0.3 && v > 25 && !c.finished && this.phase === 'race';
    if (this.phase === 'countdown') return { steer: 0, gas: 0, brake: 0, nitro: false };
    // sıkıştıysa (duvara gömülü) geri vitesle kurtul
    if (ai.rev > 0) { ai.rev -= RACE.STEP; return { steer: -Math.sign(err || 1), gas: 0, brake: 1, nitro: false }; }
    if (v < 1.5 && gas > 0) { ai.stuck += RACE.STEP; if (ai.stuck > 1.2) { ai.stuck = 0; ai.rev = 0.9 + this.rng() * 0.8; c.ghostT = 3; } } else ai.stuck = 0;
    return { steer, gas, brake, nitro };
  }

  collideCars() {
    const n = this.cars.length;
    const pts = this.cars.map((c) => {
      const ch = Math.cos(c.car.h), sh = Math.sin(c.car.h);
      return [[c.car.x + ch * RACE.CAR_OFF, c.car.z + sh * RACE.CAR_OFF], [c.car.x - ch * RACE.CAR_OFF, c.car.z - sh * RACE.CAR_OFF]];
    });
    const R2 = 2 * RACE.CAR_R;
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        if (this.cars[a].ghostT > 0 || this.cars[b].ghostT > 0) continue;
        const A = this.cars[a].car, B = this.cars[b].car;
        if ((A.x - B.x) ** 2 + (A.z - B.z) ** 2 > 36) continue;
        let best = null;
        for (const pa of pts[a]) for (const pb of pts[b]) {
          const dx = pb[0] - pa[0], dz = pb[1] - pa[1];
          const d = Math.hypot(dx, dz);
          if (d < R2 && (!best || d < best.d)) best = { d, nx: d > 1e-6 ? dx / d : 1, nz: d > 1e-6 ? dz / d : 0 };
        }
        if (!best) continue;
        const push = (R2 - best.d) / 2;
        A.x -= best.nx * push; A.z -= best.nz * push;
        B.x += best.nx * push; B.z += best.nz * push;
        const [ax, az] = worldVel(A), [bx, bz] = worldVel(B);
        const rel = (bx - ax) * best.nx + (bz - az) * best.nz;
        if (rel < 0) {
          const j = -(1 + 0.3) * rel / 2;
          setWorldVel(A, ax - j * best.nx, az - j * best.nz);
          setWorldVel(B, bx + j * best.nx, bz + j * best.nz);
          const ca = this.cars[a], cb = this.cars[b];
          if (-rel > 1.5 && this.time - Math.max(ca.bumpT, cb.bumpT) > 0.35) {
            ca.bumpT = cb.bumpT = this.time;
            this.emit('bump', { a, b, impact: -rel });
          }
        }
      }
    }
  }

  rank() {
    const sorted = [...this.cars].sort((p, q) => {
      if (p.finished && q.finished) return p.finishTime - q.finishTime;
      if (p.finished !== q.finished) return p.finished ? -1 : 1;
      return q.dist - p.dist;
    });
    sorted.forEach((c, i) => { c.place = i + 1; });
    this.order = sorted.map((c) => c.idx);
  }

  checkOver() {
    const humans = this.cars.filter((c) => c.human);
    const allHumans = humans.length > 0 && humans.every((c) => c.finished);
    const all = this.cars.every((c) => c.finished);
    const timeout = this.firstFinish != null && this.time - this.firstFinish > RACE.FINISH_WAIT;
    if (all || allHumans || timeout) {
      this.phase = 'done';
      this.overAt = this.time + (all ? 1.5 : 3);
    }
  }

  results() {
    return this.order.map((i) => {
      const c = this.cars[i];
      return { idx: i, name: c.name, color: c.color, human: c.human, place: c.place, finished: c.finished, time: c.finishTime, best: c.best, lap: Math.min(c.lap + 1, this.laps) };
    });
  }

  /** Telefona giden özet */
  stateFor(idx) {
    const c = this.cars[idx];
    return { t: 'rcstate', pos: c.place, n: this.cars.length, lap: Math.min(this.laps, c.lap + 1), laps: this.laps, nitro: Math.round(c.nitro * 100) / 100, kmh: c.kmh, wrong: c.wrong, fin: c.finished, phase: this.phase };
  }
}
