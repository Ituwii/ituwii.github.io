// Boks antrenmanı (pad çalışması): antrenör komut verir, oyuncu doğru yumruğu atar ya da doğru savunmayı yapar.
// Algılamanın doğru çalışıp çalışmadığını görmek için de kullanılır: yanlışta "ne algılandığı" gösterilir.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const CUES = {
  jab: { kind: 'attack', text: 'DÜZ!' },
  hook: { kind: 'attack', text: 'KROŞE!' },
  upper: { kind: 'attack', text: 'APARKAT!' },
  body: { kind: 'attack', text: 'GÖVDEYE!' },
  dodge: { kind: 'defend', text: 'EĞİL!', need: ['left', 'right'] },
  block: { kind: 'defend', text: 'GARD!', need: ['high'] },
  lowblock: { kind: 'defend', text: 'ALÇAK GARD!', need: ['low'] },
};

export const TRAIN_T = 60;
const ATTACK_WIN = 1.7;   // saldırı komutunda yanıt süresi
const DEFEND_T = 1.1;     // savunma komutunda antrenörün padı vurması
const GAP = 0.7;

export class PadTraining {
  constructor({ boxer, duration = TRAIN_T, rng = Math.random }) {
    this.listeners = {};
    this.rng = rng;
    this.boxer = { ...boxer, idx: 0, pose: 'high', poseHist: [{ t: -1, pose: 'high' }] };
    this.duration = duration;
    this.time = 0;
    this.left = duration;
    this.phase = 'intro';
    this.phaseT = 0;
    this.cue = null;
    this.score = 0;
    this.streak = 0;
    this.best = 0;
    this.stats = { ok: 0, miss: 0, total: 0, react: [] };
    this.last = null;
    this.waitCal = new Set();
  }

  skipCalibration() { this.calSkipped = true; }

  holdForCalibration(idx, on) { if (on) this.waitCal.add(idx); else this.waitCal.delete(idx); }

  on(ev, fn) { (this.listeners[ev] ||= []).push(fn); }
  emit(ev, data) { for (const fn of this.listeners[ev] || []) fn(data); }

  setPose(idx, pose, age = 0) {
    const t = this.time - clamp(age, 0, 0.35);
    const b = this.boxer;
    b.pose = pose;
    let i = b.poseHist.length;
    while (i > 0 && b.poseHist[i - 1].t > t) i--;
    b.poseHist.splice(i, 0, { t, pose });
    while (b.poseHist.length > 2 && b.poseHist[1].t < this.time - 4) b.poseHist.shift();
  }

  poseAt(t) {
    let e = this.boxer.poseHist[0];
    for (const h of this.boxer.poseHist) { if (h.t <= t) e = h; else break; }
    return e.pose;
  }

  nextCue() {
    const keys = Object.keys(CUES);
    let k;
    do k = keys[Math.floor(this.rng() * keys.length)]; while (this.last && k === this.last && this.rng() < 0.7);
    this.last = k;
    const c = CUES[k];
    this.cue = { key: k, ...c, t0: this.time, until: this.time + (c.kind === 'attack' ? ATTACK_WIN : DEFEND_T) };
    this.stats.total++;
    this.emit('cue', this.cue);
  }

  /** Telefondan yumruk */
  punch(idx, { type, power = 0.7, body = false }, age = 0) {
    const c = this.cue;
    if (this.phase !== 'run' || !c || c.done) return { rejected: 'nocue' };
    const t = this.time - clamp(age, 0, 0.35);
    const got = body ? 'body' : type;
    if (c.kind !== 'attack') { this.judge(false, { got, why: 'early' }); return { rejected: 'defend' }; }
    const ok = c.key === got;
    const react = Math.max(0, t - c.t0);
    this.judge(ok, { got, react, power });
    return { ok };
  }

  judge(ok, info) {
    const c = this.cue;
    c.done = true;
    let pts = 0;
    if (ok) {
      this.streak++;
      this.best = Math.max(this.best, this.streak);
      const speed = info.react != null ? clamp(1 - (info.react - 0.25) / 1.2, 0, 1) : 1;
      pts = Math.round((60 + 40 * speed + (info.power != null ? 30 * Math.min(info.power, 1.2) : 20)) * (1 + Math.min(this.streak, 10) * 0.1));
      this.score += pts;
      this.stats.ok++;
      if (info.react != null) this.stats.react.push(info.react);
    } else {
      this.streak = 0;
      this.stats.miss++;
    }
    this.emit('result', { cue: c.key, ok, pts, score: this.score, streak: this.streak, ...info });
    this.gapUntil = this.time + GAP;
  }

  update(dt) {
    if (this.phase === 'over') return;
    this.time += dt;
    this.phaseT += dt;
    if (this.phase === 'intro') {
      if (this.waitCal.size && !this.calSkipped) { this.waitT = (this.waitT || 0) + dt; this.phaseT = 0; return; }
      if (this.phaseT >= 3) { this.phase = 'run'; this.phaseT = 0; this.emit('phase', { phase: 'run' }); this.gapUntil = this.time + 0.3; }
      return;
    }
    this.left = Math.max(0, this.left - dt);
    const c = this.cue;
    if (c && !c.done && this.time >= c.until + (c.kind === 'defend' ? 0.1 : 0)) {
      if (c.kind === 'defend') {
        const p = this.poseAt(c.until);
        this.judge(c.need.includes(p), { got: p, react: null });
      } else this.judge(false, { got: null, why: 'late' });
    }
    if (this.left <= 0 && (!this.cue || this.cue.done)) {
      this.phase = 'over';
      const r = this.stats.react;
      this.result = { score: this.score, best: this.best, ok: this.stats.ok, total: this.stats.total, avgReact: r.length ? r.reduce((a, b) => a + b, 0) / r.length : null };
      this.emit('over', this.result);
      return;
    }
    if ((!this.cue || this.cue.done) && this.time >= (this.gapUntil || 0) && this.left > 0.5) this.nextCue();
  }
}
