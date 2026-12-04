// Boks görüntüsü (sadece okur): ring, iki boksör, yumruk/savunma animasyonları, kamera.
// Tek insan oyuncu: kamera onun arkasında, kendi boksörü yarı saydam (eldivenler belirgin).
// İki insan oyuncu: ekran ikiye bölünür, herkes kendi boksörünün arkasından görür.
import * as THREE from '../../vendor/three.module.min.js';
import { createCharacter } from '../tennis/characters.js';
import { RECOVER } from './constants.js';
import { buildArena } from './arena.js';
import { createGlove } from './gloves.js';
import { createFace } from './face.js';

const DIST = 0.78;          // ring merkezinden boksöre (z)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, k) => a + (b - a) * k;
const ramp = (u, a, d) => ease(clamp((u - a) / d, 0, 1));
/** Düz poz nesnelerini karıştırır (b'deki anahtarlar) */
function mixPose(a, b, k) {
  if (k <= 0) return a;
  for (const key in b) if (key in a) a[key] = lerp(a[key], b[key], k);
  return a;
}
// Yere düşme anahtar pozları (gövde ekseni boksörün kendisine göre; model +z'ye bakar).
// Kollar: inw = içe doğru işaret (R: +1, L: -1); 'o' önekli değerler dışa doğru çarpılır.
const KD_STAGGER = { hipsY: 0.58, hipsZ: -0.14, torsoRx: -0.38, headRx: -0.45, leg0: 0.1, leg1: -0.1, knee0: 0.35, knee1: 0.35,
  Rrx: -0.5, Rry: 0, Roz: 0.55, Re: -0.7, Lrx: -0.5, Lry: 0, Loz: 0.55, Le: -0.7 };
const KD_SIT = { hipsY: 0.2, hipsZ: -0.32, torsoRx: -0.35, headRx: -0.2, leg0: -1.3, leg1: -1.45, knee0: 1.25, knee1: 0.9,
  Rrx: -0.25, Roz: 0.55, Re: -0.3, Lrx: -0.25, Loz: 0.55, Le: -0.3 };
const KD_LIE = { hipsY: 0.23, hipsZ: -0.38, torsoRx: -1.5, headRx: 0.15, headRz: 0.45, leg0: -1.05, leg1: -0.35, knee0: 1.3, knee1: 0.25,
  Rrx: -2.5, Roz: 0.75, Re: -0.55, Lrx: -2.2, Loz: 0.95, Le: -0.3 };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let softTex = null;
function softCircle() {
  if (softTex) return softTex;
  softTex = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
  return softTex;
}

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0, ...o });

/** Boks kolları: omuz -> üst kol -> dirsek -> ön kol -> eldiven */
function boxingArm(sleeve, skin, gloveColor, side) {
  const shoulder = new THREE.Group();
  shoulder.rotation.order = 'YXZ';
  shoulder.position.set(side * 0.27, 0.5, 0);
  const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.065, 0.2, 4, 8), sleeve);
  upper.position.y = -0.14;
  shoulder.add(upper);
  const elbow = new THREE.Group();
  elbow.position.y = -0.29;
  shoulder.add(elbow);
  const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.17, 4, 8), skin);
  fore.position.y = -0.12;
  elbow.add(fore);
  const gl = createGlove(gloveColor, side);
  const glove = gl.group;
  glove.position.y = -0.3;
  elbow.add(glove);
  return { shoulder, elbow, glove, fore, gloveMat: gl.leather, gloveMats: gl.mats };
}

function nameSprite(text, color) {
  const tex = canvasTex(512, 128, (g) => {
    g.font = '900 78px system-ui, -apple-system, Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = 'rgba(15,23,42,0.85)';
    g.strokeText(text, 256, 66);
    g.fillStyle = color; g.fillText(text, 256, 66);
  });
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.renderOrder = 20;
  return sp;
}

export class BoxingRenderer {
  constructor(canvas, game) {
    this.game = game;
    this.training = !!game.training;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = this.scene = new THREE.Scene();
    this.effects = [];
    this.time = 0;
    this.shake = 0;
    this.cheer = 0;
    const names = game.training ? [game.boxer.name, 'Antrenör'] : game.boxers.map((b) => b.name);
    this.arena = buildArena(scene, { names });

    // dövüşenler: antrenmanda karşıda pad antrenörü
    const list = this.training
      ? [game.boxer, { name: 'Antrenör', color: '#64748b', hand: 'R', human: false, pose: 'high', trainer: true }]
      : game.boxers;
    this.fighters = list.map((b, i) => this.buildFighter(b, i));
    this.humans = this.training ? [0] : list.map((b, i) => (b.human ? i : -1)).filter((i) => i >= 0);

    this.cams = [new THREE.PerspectiveCamera(55, 1, 0.05, 80), new THREE.PerspectiveCamera(55, 1, 0.05, 80)];
    this._look = new THREE.Vector3(); this._fp = new THREE.Vector3(); this._cp = new THREE.Vector3(); this._ct = new THREE.Vector3();
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.arena.dispose();
    for (const f of this.fighters) f.face.dispose();
    this.renderer.dispose();
  }

  resize() {
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.w = w; this.h = h;
  }

  /* ------------------------------------------------------------ sahne */

  buildFighter(b, i) {
    const c = createCharacter({ name: b.name, color: b.color, hand: b.hand || 'R', seed: i * 3 + 1 });
    c.racket.visible = false;
    c.tag.visible = false;
    c.ring.visible = false;
    c.arms.R.visible = false;
    c.arms.L.visible = false;
    const sleeveM = mat(b.color);
    const skinM = c.torso.children[0] ? null : null;
    void skinM;
    let skin = null;
    c.root.traverse((o) => { if (!skin && o.isMesh && o.geometry.type === 'SphereGeometry' && o.parent === c.headG) skin = o.material; });
    const gloveCol = b.trainer ? '#facc15' : i === 0 ? '#2563eb' : '#dc2626';
    // boksör modelinde sağ kol -x tarafında (model +z'ye bakar); body solakta aynalanmış olabilir
    const R = boxingArm(sleeveM, skin || mat('#f1c7a3'), gloveCol, -1);
    const L = boxingArm(sleeveM, skin || mat('#f1c7a3'), gloveCol, 1);
    c.torso.add(R.shoulder, L.shoulder);
    if (b.trainer) {
      for (const a of [R, L]) {
        const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 20), mat('#f87171', { emissive: '#000000' }));
        pad.rotation.x = Math.PI / 2;
        pad.position.set(0, -0.05, 0.1);
        a.glove.add(pad);
        a.pad = pad;
      }
    }
    // şort
    // boks şortu: yuvarlak hatlı, beyaz şeritli kemer
    const trunkCol = i === 0 ? '#1d4ed8' : '#b91c1c';
    const prof = [[0.2, 0.13], [0.235, 0.11], [0.245, 0.04], [0.25, -0.06], [0.245, -0.12], [0.22, -0.15], [0.0, -0.15]].map(([r, y]) => new THREE.Vector2(r, y));
    const shorts = new THREE.Mesh(new THREE.LatheGeometry(prof, 24), new THREE.MeshStandardMaterial({ color: trunkCol, roughness: 0.45, side: THREE.DoubleSide }));
    shorts.scale.set(1, 1, 0.82);
    shorts.position.y = 0.04;
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.242, 0.242, 0.06, 24, 1, true), mat('#f8fafc'));
    belt.scale.set(1, 1, 0.82);
    belt.position.y = 0.135;
    c.hips.add(shorts, belt);
    // dizler: baldır, ayakkabı ve taban diz eklemine taşınır (oturma / yatma için)
    const knees = c.legs.map((leg) => {
      const knee = new THREE.Group();
      knee.position.y = -0.28;
      for (const m of [...leg.children]) {
        if (m.position.y < -0.3) { leg.remove(m); m.position.y += 0.28; knee.add(m); }
      }
      leg.add(knee);
      return knee;
    });
    const face = createFace(c.headG, { guardColor: gloveCol });
    c.root.position.set(0, 0, i === 0 ? DIST : -DIST);
    c.root.rotation.y = i === 0 ? Math.PI : 0;
    c.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(c.root);
    // saydamlık için malzemeler
    const mats = new Set();
    c.root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) mats.add(o.material); });
    const gloves = new Set([R.gloveMat, L.gloveMat]);
    // birinci şahıs görünümünde gizlenecek parçalar (eldivenler hariç her şey)
    const gloveMeshes = new Set();
    for (const a of [R, L]) a.glove.traverse((o) => gloveMeshes.add(o));
    const bodyMeshes = [];
    const faceMeshes = new Set();
    face.root.traverse((o) => faceMeshes.add(o));
    c.root.traverse((o) => { if (o.isMesh && o.visible && !gloveMeshes.has(o) && !faceMeshes.has(o)) bodyMeshes.push(o); });
    return {
      b, c, arms: { R, L }, mats: [...mats], gloves, idx: i, bodyMeshes, shadowFix: true, knees, face,
      anim: { R: null, L: null }, hit: null, lean: 0, low: 0, down: 0, twist: 0, fwd: 0, flash: 0,
      kd: null, win: 0, sad: 0, cine: 0,
      headPos: new THREE.Vector3(),
    };
  }

  /* ----------------------------------------------------------- olaylar */

  onPunch(a) {
    const f = this.fighters[a.from];
    if (!f) return;
    f.anim[a.hand] = { type: a.type, t0: a.t0, tHit: a.tHit, body: a.body };
  }

  onImpact(a) {
    const d = this.fighters[a.to];
    if (!d) return;
    if (a.result === 'hit') {
      d.hit = { t: this.game.time, type: a.type, k: clamp(a.dmg / 10, 0.4, 1.4), side: a.hand === 'R' ? 1 : -1, body: a.body };
      this.burst(d, a.dmg >= 10 ? '#fde047' : '#ffffff', a.dmg >= 10 ? 10 : 6);
      if (a.dmg >= 9) this.shake = Math.min(1, this.shake + a.dmg / 18);
      this.cheer = Math.max(this.cheer, clamp(a.dmg / 12, 0.3, 1));
    } else if (a.result === 'block') {
      d.flash = 1;
    }
  }

  popup(text, color, idx, size = 1) {
    const f = this.fighters[idx];
    if (!f) return;
    const sp = nameSprite(text, color);
    f.c.headG.getWorldPosition(f.headPos);
    sp.position.copy(f.headPos).add(new THREE.Vector3(0, 0.45, 0));
    this.scene.add(sp);
    this.effects.push({ m: sp, t: 0, dur: 1.1, popup: true, base: 1.1 * size, y0: sp.position.y });
  }

  burst(f, color, n) {
    f.c.headG.getWorldPosition(f.headPos);
    for (let i = 0; i < n; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.position.copy(f.headPos);
      sp.scale.setScalar(0.12);
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(1.5 + Math.random() * 1.5);
      this.scene.add(sp);
      this.effects.push({ m: sp, t: 0, dur: 0.45, spark: true, v });
    }
  }

  /** Antrenman: komut */
  onCue(c) {
    const tr = this.fighters[1];
    tr.cue = { ...c, at: this.game.time };
    if (c.kind === 'defend') {
      const type = c.key === 'dodge' ? 'hook' : c.key === 'block' ? 'jab' : 'upper';
      const travel = 0.35;
      tr.anim.R = { type, t0: c.until - travel, tHit: c.until, body: false };
    }
    this.popup(c.text, c.kind === 'attack' ? '#c6f432' : '#93c5fd', 1, 1.2);
  }

  onTrainResult(r) {
    if (r.ok) { this.popup(`+${r.pts}`, '#bef264', 0, 0.9); this.fighters[1].flash = 1; this.cheer = 0.5; }
    else this.popup('✗', '#f87171', 0, 0.9);
  }

  /* ---------------------------------------------------------- animasyon */

  /** Kolun hedef açıları: { rx, ry, rz, e } */
  armPose(f, side, pose, t) {
    const inw = side === 'R' ? 1 : -1;
    let p;
    if (pose === 'low') p = { rx: -0.55, ry: 0, rz: inw * 0.3, e: -1.75 };
    else if (pose === 'down') p = { rx: -0.05, ry: 0, rz: -inw * 0.08, e: -0.25 };
    else if (pose === 'open') p = { rx: -0.65, ry: 0, rz: inw * 0.15, e: -1.35 };
    else p = { rx: -1.05, ry: 0, rz: inw * 0.4, e: -1.95 };
    // hazır duruşta hafif nefes / bekleme
    p.rx += Math.sin(t * 5 + (side === 'R' ? 0 : 1.7)) * 0.04;
    const a = f.anim[side];
    if (!a) return p;
    const time = this.game.time;
    const rec = RECOVER[a.type] * 0.7;
    let k;
    if (time < a.t0) k = 0;
    else if (time < a.tHit) k = ease((time - a.t0) / (a.tHit - a.t0));
    else if (time < a.tHit + rec) k = 1 - ease((time - a.tHit) / rec);
    else { f.anim[side] = null; return p; }
    let q;
    if (a.type === 'jab') q = { rx: a.body ? -1.25 : -1.58, ry: 0, rz: inw * 0.12, e: -0.05 };
    else if (a.type === 'hook') q = { rx: -1.5, ry: -inw * lerp(0.9, -0.35, k), rz: inw * 0.1, e: -1.0 };
    else q = { rx: lerp(-0.4, -2.0, k), ry: 0, rz: inw * 0.25, e: -1.5 };
    return { rx: lerp(p.rx, q.rx, k), ry: lerp(p.ry, q.ry, Math.min(1, k * 1.5)), rz: lerp(p.rz, q.rz, k), e: lerp(p.e, q.e, k), k, type: a.type };
  }

  /** Yere düşme / kalkma durumunu izler. Döner: 0..1 aşama ağırlıkları { s1, s2, s3 } ya da null */
  downState(f, dt) {
    const g = this.game, b = f.b;
    if (this.training) return null;
    const isDown = g.phase === 'knockdown' && g.down === b;
    const res = g.phase === 'over' ? g.result : null;
    const koOver = !!(res && res.winner != null && res.winner !== b.idx && res.reason !== 'decision');
    if ((isDown || koOver) && !f.kd) f.kd = { t0: this.time, up: null, push: 0, have: 0 };
    const kd = f.kd;
    if (!kd) return null;
    // kalkış: oyun 'getup' dedi ya da yer fazı başka sebeple bitti
    const gu = b.getUp;
    if (kd.up == null && !koOver && (!isDown || (gu && gu.at != null))) kd.up = this.time;
    // kalkmaya çabalama: her yumruk denemesinde bir itiş
    kd.push = Math.max(0, kd.push - dt * 2.6);
    let prog = 0;
    if (isDown && gu && gu.at == null) {
      if (b.human) {
        if (gu.have > kd.have) { kd.have = gu.have; kd.push = 1; }
        prog = clamp(gu.have / Math.max(1, gu.need), 0, 1);
      } else if (gu.cpuAt != null && gu.count >= gu.cpuAt - 2) {
        if (Math.random() < dt * 2.2) kd.push = 1;
        prog = clamp((gu.count - (gu.cpuAt - 2)) / 2, 0, 1);
      }
    }
    kd.prog = lerp(kd.prog || 0, prog, Math.min(1, dt * 3));
    const u = this.time - kd.t0;
    let s1 = ramp(u, 0, 0.3), s2 = ramp(u, 0.22, 0.45), s3 = ramp(u, 0.6, 0.6);
    if (kd.up != null) {
      const v = this.time - kd.up;
      s3 *= 1 - ramp(v, 0, 0.45);
      s2 *= 1 - ramp(v, 0.35, 0.55);
      s1 *= 1 - ramp(v, 0.8, 0.45);
      if (v > 1.3) { f.kd = null; return null; }
    }
    return { s1, s2, s3, u, push: kd.push, prog: kd.prog, up: kd.up != null ? this.time - kd.up : -1 };
  }

  animate(f, dt) {
    const b = f.b, c = f.c, t = this.time;
    const pose = b.pose || 'high';
    const g = this.game;
    // poz geçişleri (yumuşak)
    const lean = pose === 'left' ? 1 : pose === 'right' ? -1 : 0;
    f.lean = lerp(f.lean, lean, Math.min(1, dt * 14));
    f.low = lerp(f.low, pose === 'low' ? 1 : 0, Math.min(1, dt * 12));
    const kd = this.downState(f, dt);
    f.down = kd ? kd.s3 : 0;
    const res = !this.training && g.phase === 'over' ? g.result : null;
    f.win = lerp(f.win, res && res.winner === b.idx ? 1 : 0, Math.min(1, dt * 4));
    f.sad = lerp(f.sad, res && res.reason === 'decision' && res.winner != null && res.winner !== b.idx ? 1 : 0, Math.min(1, dt * 3));
    const armPoseName = f.sad > 0.5 ? 'down' : pose;

    let twist = 0, fwd = 0;
    const arms = {};
    for (const side of ['R', 'L']) {
      const a = this.armPose(f, side, armPoseName, t);
      arms[side] = a;
      if (a.k) {
        const sgn = side === 'R' ? 1 : -1;
        twist += (a.type === 'hook' ? 0.55 : a.type === 'jab' ? 0.3 : 0.25) * a.k * sgn;
        fwd = Math.max(fwd, a.k * (a.type === 'jab' ? 0.32 : 0.22));
      }
    }
    f.twist = lerp(f.twist, twist, Math.min(1, dt * 20));
    f.fwd = lerp(f.fwd, fwd, Math.min(1, dt * 20));
    // vuruş tepkisi
    let hx = 0, hz = 0, hy = 0;
    if (f.hit) {
      const u = (g.time - f.hit.t) / 0.45;
      if (u > 1) f.hit = null;
      else {
        const k = Math.sin(Math.min(1, u) * Math.PI) * f.hit.k;
        if (f.hit.body) hx = 0.35 * k;
        else if (f.hit.type === 'hook') hz = 0.35 * k * f.hit.side, hy = 0.25 * k * f.hit.side;
        else hx = -0.35 * k;
      }
    }
    // sersemleme
    const stunned = !this.training && b.stunUntil > g.time && g.phase === 'fight';
    const stun = stunned ? Math.sin(t * 18) * 0.06 : 0;
    const bounce = Math.abs(Math.sin(t * 5.5 + f.idx)) * 0.03;

    // ayakta poz
    const P = {
      hipsY: 0.62 - f.low * 0.12 + bounce, hipsX: f.lean * 0.18, hipsZ: f.fwd,
      torsoRx: 0.12 + f.low * 0.35 + hx, torsoRy: f.twist + hy, torsoRz: -f.lean * 0.38 + hz + stun,
      headRx: hx * 0.6 - f.low * 0.25, headRy: -f.twist * 0.4, headRz: hz * 0.5,
      leg0: 0.25 + f.low * 0.3, leg1: -0.35 - f.low * 0.2, knee0: 0.12 + f.low * 0.35, knee1: 0.2 + f.low * 0.3,
    };
    for (const side of ['R', 'L']) {
      const inw = side === 'R' ? 1 : -1, a = arms[side];
      P[side + 'rx'] = a.rx; P[side + 'ry'] = a.ry; P[side + 'rz'] = a.rz; P[side + 'e'] = a.e;
      P[side + 'oz'] = -inw * a.rz; // dışa doğru açı (anahtar pozlarla karışması için)
    }
    // kazanan: kollar havada, zıplama
    if (f.win > 0.01) {
      const jump = Math.abs(Math.sin(t * 6.5)) * 0.09;
      const wave = Math.sin(t * 8) * 0.12;
      mixPose(P, { hipsY: 0.6 + jump, hipsZ: 0, torsoRx: -0.12, torsoRy: 0, torsoRz: wave * 0.4, headRx: -0.32, headRy: 0, headRz: wave * 0.5,
        leg0: 0.05 - jump, leg1: -0.05 - jump, knee0: jump * 3, knee1: jump * 3,
        Rrx: -2.9, Rry: 0, Roz: 0.32 + wave, Re: -0.25, Lrx: -2.9, Lry: 0, Loz: 0.32 - wave, Le: -0.25 }, f.win);
    }
    // sayıyla yenilen: başı önde, kollar aşağıda
    if (f.sad > 0.01) mixPose(P, { torsoRx: 0.32, headRx: 0.5, torsoRz: 0, hipsY: 0.6 }, f.sad);
    // yere düşme
    if (kd) {
      mixPose(P, KD_STAGGER, kd.s1);
      mixPose(P, KD_SIT, kd.s2);
      mixPose(P, KD_LIE, kd.s3);
      if (kd.s3 > 0.01) {
        // yerde kıpırtı: kalkmaya çabalayınca dirseklerin üstünde doğrulur
        const lift = (kd.push * 0.5 + kd.prog * 0.35) * kd.s3;
        P.torsoRx += lift;
        P.headRx += lift * 0.4 + Math.sin(t * 2.3) * 0.05 * kd.s3;
        P.headRz += Math.sin(t * 1.7) * 0.15 * kd.s3;
        P.Rrx = lerp(P.Rrx, -0.35, Math.min(1, lift * 1.6)); P.Lrx = lerp(P.Lrx, -0.35, Math.min(1, lift * 1.6));
        P.Re = lerp(P.Re, -1.4, Math.min(1, lift * 1.6)); P.Le = lerp(P.Le, -1.4, Math.min(1, lift * 1.6));
        P.knee0 += kd.push * 0.2; P.leg0 -= kd.push * 0.15;
      }
      if (kd.s1 > 0.01 && kd.u < 0.6) {
        // sendelerken kollar savrulur
        const fl = Math.sin(kd.u * 20) * 0.25 * (1 - kd.u / 0.6) * kd.s1;
        P.Roz += fl; P.Loz -= fl;
      }
      if (kd.up >= 0) {
        // kalkarken sersem baş sallaması
        const w = Math.max(0, 1 - Math.abs(kd.up - 1.0) / 0.6);
        P.headRz += Math.sin(t * 9) * 0.2 * w;
      }
    }

    c.hips.position.set(P.hipsX, P.hipsY, P.hipsZ);
    c.torso.rotation.set(P.torsoRx, P.torsoRy, P.torsoRz);
    c.headG.rotation.set(P.headRx, P.headRy, P.headRz);
    c.legs[0].rotation.x = P.leg0; c.legs[1].rotation.x = P.leg1;
    f.knees[0].rotation.x = P.knee0; f.knees[1].rotation.x = P.knee1;
    for (const side of ['R', 'L']) {
      const inw = side === 'R' ? 1 : -1, arm = f.arms[side];
      arm.shoulder.rotation.set(P[side + 'rx'], P[side + 'ry'], -inw * P[side + 'oz']);
      arm.elbow.rotation.x = P[side + 'e'];
    }
    c.body.rotation.x = 0;
    c.body.position.set(0, 0, 0);

    // yüz ifadesi
    let expr = 'focus';
    if (res) expr = res.winner === b.idx ? 'joy' : res.winner == null ? 'focus' : res.reason === 'decision' ? 'sad' : 'ko';
    else if (kd) expr = kd.up >= 0 ? 'dizzy' : kd.push > 0.3 ? 'pain' : kd.s2 > 0.5 ? 'ko' : 'pain';
    else if (f.hit && g.time - f.hit.t < 0.42) expr = 'pain';
    else if (stunned) expr = 'dizzy';
    f.face.set(expr, t);

    // blok parıltısı
    f.flash = Math.max(0, f.flash - dt * 4);
    for (const gm of f.gloves) gm.emissive && gm.emissive.setRGB(f.flash * 0.6, f.flash * 0.7, f.flash);
    // antrenör: komut padı
    if (b.trainer && f.cue) {
      const live = f.cue.kind === 'attack' && g.time < f.cue.until && !f.cue.done;
      const glow = live ? 0.4 + 0.3 * Math.sin(t * 14) : 0;
      for (const side of ['R', 'L']) f.arms[side].pad && f.arms[side].pad.material.emissive.setRGB(glow, glow * 0.6, 0);
    }
  }

  /* ------------------------------------------------------------ çizim */

  /** Kendi boksörün: gövde gizli (gölgesi kalır), sadece eldivenler yarı saydam görünür */
  setView(meIdx) {
    for (const f of this.fighters) {
      const self = f.idx === meIdx;
      const hide = self && f.cine < 0.5; // yere düşünce / maç sonunda kendi boksörün görünür
      for (const m of f.bodyMeshes) m.visible = !hide;
      f.face.root.visible = !hide;
      for (const m of f.gloves) { m.opacity = 1; m.depthWrite = true; }
    }
  }

  placeCam(cam, meIdx, aspect) {
    const me = this.fighters[meIdx];
    const op = this.fighters[1 - meIdx];
    const dir = meIdx === 0 ? 1 : -1; // boksör 0 +z'de, -z'ye bakar
    const sx = (Math.random() - 0.5) * this.shake * 0.08, sy = (Math.random() - 0.5) * this.shake * 0.08;
    // birinci şahıs: kendi kafanın biraz arkasından; eğilince ve çömelince kamera da gider
    const back = aspect < 1 ? 1.0 : 0.8;
    cam.fov = aspect < 1 ? 74 : 56;
    cam.aspect = aspect;
    me.c.headG.getWorldPosition(me.headPos);
    const k = ease(me.cine);
    if (k < 0.999) {
      cam.position.set(me.headPos.x + sx, me.headPos.y + 0.2 + sy, me.headPos.z + dir * back);
      op.c.headG.getWorldPosition(op.headPos);
      // rakip yerdeyse bakış aşağı iner
      const ly = lerp(1.05, 0.45, ease(op.down));
      this._look.set(op.headPos.x * 0.5 + me.headPos.x * 0.5, ly, op.c.root.position.z - dir * op.down * 0.5);
    }
    if (k > 0.001) {
      // sinematik: yandan, yerdeki boksöre ya da kazanana bakan yavaş dönen kamera
      const g = this.game;
      const res = g.phase === 'over' ? g.result : null;
      const focus = res && res.winner != null ? this.fighters[res.winner] : me.kd ? me : null;
      if (focus) focus.c.hips.getWorldPosition(this._fp); else this._fp.set(0, 0.6, 0);
      // boksörlerin eksenine dik yandan (aradaki rakip görüşü kapatmasın), hafif salınım
      const a = (meIdx === 0 ? 1 : -1) * (Math.PI / 2 - 0.35) + Math.sin(this.time * 0.25) * 0.3;
      const r = aspect < 1 ? 3.6 : 2.9;
      this._cp.set(this._fp.x + Math.sin(a) * r, 1.45, this._fp.z + Math.cos(a) * r);
      this._ct.set(this._fp.x, focus && focus.kd ? 0.35 : 0.95, this._fp.z);
      if (k >= 0.999) { cam.position.copy(this._cp); this._look.copy(this._ct); }
      else {
        cam.position.lerp(this._cp, k);
        this._look.lerp(this._ct, k);
      }
      cam.fov = lerp(cam.fov, aspect < 1 ? 62 : 46, k);
    }
    cam.lookAt(this._look);
    cam.updateProjectionMatrix();
  }

  sideCam(cam, aspect) {
    cam.fov = aspect < 1 ? 70 : 48;
    cam.aspect = aspect;
    const a = this.time * 0.08;
    cam.position.set(Math.sin(a + 1.2) * 5.2, 2.6, Math.cos(a + 1.2) * 5.2);
    cam.lookAt(0, 1.1, 0);
    cam.updateProjectionMatrix();
  }

  render(dt) {
    this.time += dt;
    this.adaptQuality(dt);
    for (const f of this.fighters) {
      this.animate(f, dt);
      // kendi boksörün yere düştüyse ya da maç bittiyse kamera sinematiğe geçer
      const cine = !this.training && (f.kd || this.game.phase === 'over') ? 1 : 0;
      f.cine = clamp(f.cine + (cine ? dt / 0.9 : -dt / 0.6), 0, 1);
    }
    this.shake = Math.max(0, this.shake - dt * 3);
    // seyirci ve salon
    this.cheer = Math.max(0, this.cheer - dt * 0.45);
    this.arena.update(dt, this.time, this.cheer);
    this.stepEffects(dt);

    const R = this.renderer, w = this.w, h = this.h;
    if (this.humans.length === 2) {
      R.setScissorTest(true);
      const hw = Math.floor(w / 2);
      for (const [k, idx] of [[0, 0], [1, 1]]) {
        const x = k * hw;
        R.setViewport(x, 0, hw, h); R.setScissor(x, 0, hw, h);
        this.setView(idx);
        this.placeCam(this.cams[k], idx, hw / h);
        R.render(this.scene, this.cams[k]);
      }
      R.setScissorTest(false);
    } else {
      R.setViewport(0, 0, w, h);
      if (this.humans.length === 1) {
        this.setView(this.humans[0]);
        this.placeCam(this.cams[0], this.humans[0], w / h);
      } else {
        this.setView(-1);
        this.sideCam(this.cams[0], w / h);
      }
      R.render(this.scene, this.cams[0]);
    }
  }

  stepEffects(dt) {
    this.effects = this.effects.filter((e) => {
      e.t += dt;
      const k = e.t / e.dur;
      if (e.popup) {
        e.m.position.y = e.y0 + k * 0.5;
        const s = e.base * (k < 0.15 ? k / 0.15 : 1);
        e.m.scale.set(s, s / 4, 1);
        e.m.material.opacity = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      } else if (e.spark) {
        e.m.position.addScaledVector(e.v, dt);
        e.v.y -= 4 * dt;
        e.m.material.opacity = 1 - k;
      }
      if (k >= 1) {
        if (e.popup && e.m.material.map) e.m.material.map.dispose();
        this.scene.remove(e.m); e.m.material.dispose();
        return false;
      }
      return true;
    });
  }

  /** Yavaş cihazlarda çözünürlüğü otomatik düşür */
  adaptQuality(dt) {
    if (!dt) return;
    this.ft = this.ft ? this.ft * 0.95 + dt * 0.05 : dt;
    this.ftN = (this.ftN || 0) + 1;
    if (this.ftN > 90 && this.ft > 0.028) {
      const pr = this.renderer.getPixelRatio();
      if (pr > 1) { this.renderer.setPixelRatio(Math.max(1, pr - 0.5)); this.resize(); }
      else if (this.renderer.shadowMap.enabled && this.ft > 0.04) {
        this.renderer.shadowMap.enabled = false;
        this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      }
      this.ftN = 0;
    }
  }
}
