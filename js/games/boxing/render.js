// Boks görüntüsü (sadece okur): ring, iki boksör, yumruk/savunma animasyonları, kamera.
// Tek insan oyuncu: kamera onun arkasında, kendi boksörü yarı saydam (eldivenler belirgin).
// İki insan oyuncu: ekran ikiye bölünür, herkes kendi boksörünün arkasından görür.
import * as THREE from '../../vendor/three.module.min.js';
import { createCharacter } from '../tennis/characters.js';
import { RECOVER } from './constants.js';

const DIST = 0.78;          // ring merkezinden boksöre (z)
const RING = 5.8;           // ring içi kenar uzunluğu
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, k) => a + (b - a) * k;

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
  const gm = mat(gloveColor, { roughness: 0.35, metalness: 0.05 });
  const glove = new THREE.Group();
  glove.position.y = -0.3;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), gm);
  ball.scale.set(0.95, 1.15, 1.1);
  const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.08, 12), mat('#f8fafc'));
  cuff.position.y = 0.1;
  const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), gm);
  thumb.position.set(-side * 0.07, 0.02, 0.05);
  glove.add(ball, cuff, thumb);
  elbow.add(glove);
  return { shoulder, elbow, glove, gloveMat: gm };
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
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color('#070a12');
    scene.fog = new THREE.Fog('#070a12', 9, 26);
    this.effects = [];
    this.time = 0;
    this.shake = 0;

    this.buildArena();

    // dövüşenler: antrenmanda karşıda pad antrenörü
    const list = this.training
      ? [game.boxer, { name: 'Antrenör', color: '#64748b', hand: 'R', human: false, pose: 'high', trainer: true }]
      : game.boxers;
    this.fighters = list.map((b, i) => this.buildFighter(b, i));
    this.humans = this.training ? [0] : list.map((b, i) => (b.human ? i : -1)).filter((i) => i >= 0);

    this.cams = [new THREE.PerspectiveCamera(55, 1, 0.05, 80), new THREE.PerspectiveCamera(55, 1, 0.05, 80)];
    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.renderer.dispose();
  }

  resize() {
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.w = w; this.h = h;
  }

  /* ------------------------------------------------------------ sahne */

  buildArena() {
    const s = this.scene;
    s.add(new THREE.HemisphereLight('#9db4ff', '#1a1020', 0.55));
    const spot = new THREE.SpotLight('#fff6e8', 340, 22, 0.62, 0.45, 1.6);
    spot.position.set(0, 9.5, 0.5);
    spot.target.position.set(0, 0, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(1024, 1024);
    spot.shadow.camera.near = 4; spot.shadow.camera.far = 14;
    spot.shadow.bias = -0.0004;
    s.add(spot, spot.target);
    for (const [x, z, c] of [[5, 5, '#60a5fa'], [-5, -5, '#f87171'], [-5, 5, '#fbbf24'], [5, -5, '#a78bfa']]) {
      const l = new THREE.PointLight(c, 18, 12, 1.6);
      l.position.set(x, 4, z);
      s.add(l);
    }

    // ring platformu
    const half = RING / 2;
    const canvasTop = canvasTex(1024, 1024, (g, W, H) => {
      g.fillStyle = '#2c4a7a'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#35588f'; g.fillRect(40, 40, W - 80, H - 80);
      // logo
      g.save(); g.translate(W / 2, H / 2);
      g.fillStyle = 'rgba(255,255,255,0.10)';
      g.beginPath(); g.arc(0, 0, 230, 0, Math.PI * 2); g.fill();
      g.font = '900 120px system-ui, -apple-system, Segoe UI, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(255,255,255,0.22)';
      g.fillText('ITU WII', 0, -10);
      g.font = '800 46px system-ui, -apple-system, Segoe UI, sans-serif';
      g.fillText('SALLA SPOR · BOKS', 0, 90);
      g.restore();
      // ince doku
      for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; g.fillRect(Math.random() * W, Math.random() * H, 2, 2); }
    });
    const top = new THREE.Mesh(new THREE.BoxGeometry(RING + 0.8, 0.9, RING + 0.8), [
      mat('#1e293b'), mat('#1e293b'), mat('#2c4a7a', { map: canvasTop }), mat('#111827'), mat('#1e293b'), mat('#1e293b'),
    ]);
    top.position.y = -0.45;
    top.receiveShadow = true;
    s.add(top);
    const skirt = canvasTex(1024, 128, (g, W, H) => {
      g.fillStyle = '#0f172a'; g.fillRect(0, 0, W, H);
      g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#c6f432'; g.fillText('ITU WII · BOKS', W / 2, H / 2);
    });
    for (let i = 0; i < 4; i++) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(RING + 0.8, 0.86), mat('#0f172a', { map: skirt }));
      const a = (i * Math.PI) / 2;
      p.position.set(Math.sin(a) * (half + 0.41), -0.46, Math.cos(a) * (half + 0.41));
      p.rotation.y = a;
      s.add(p);
    }
    // köşe direkleri ve halatlar
    const cornerCol = ['#ef4444', '#f8fafc', '#3b82f6', '#f8fafc'];
    const posts = [];
    for (let i = 0; i < 4; i++) {
      const x = (i === 0 || i === 3 ? 1 : -1) * half, z = (i < 2 ? 1 : -1) * half;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.55, 10), mat('#cbd5e1', { metalness: 0.6, roughness: 0.3 }));
      post.position.set(x, 0.77, z);
      post.castShadow = true;
      s.add(post);
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.2, 1.0, 0.2), mat(cornerCol[i]));
      pad.position.set(x * 0.985, 0.85, z * 0.985);
      pad.rotation.y = Math.PI / 4;
      s.add(pad);
      posts.push(new THREE.Vector3(x, 0, z));
    }
    const ropeCols = ['#ef4444', '#f8fafc', '#3b82f6'];
    [0.45, 0.85, 1.25].forEach((y, k) => {
      const m = mat(ropeCols[k], { roughness: 0.5 });
      for (let i = 0; i < 4; i++) {
        const a = posts[i], b = posts[(i + 1) % 4];
        const len = a.distanceTo(b);
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 8), m);
        r.position.set((a.x + b.x) / 2, y, (a.z + b.z) / 2);
        r.rotation.z = Math.PI / 2;
        r.rotation.y = Math.atan2(b.z - a.z, b.x - a.x) * -1;
        r.castShadow = true;
        s.add(r);
      }
    });
    // seyirci (basit siluetler)
    const N = 420;
    const geo = new THREE.CapsuleGeometry(0.2, 0.5, 3, 6);
    const crowd = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), N);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    this.crowdBase = [];
    for (let i = 0; i < N; i++) {
      const row = i % 6, a = (i / N) * Math.PI * 2 + row * 0.07;
      const r = 6.2 + row * 0.9;
      const y = -0.3 + row * 0.55;
      dummy.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
      dummy.lookAt(0, y, 0);
      dummy.updateMatrix();
      crowd.setMatrixAt(i, dummy.matrix);
      col.setHSL(Math.random(), 0.35, 0.18 + Math.random() * 0.18);
      crowd.setColorAt(i, col);
      this.crowdBase.push({ a, r, y, ph: Math.random() * 6 });
    }
    s.add(crowd);
    this.crowd = crowd;
    this.cheer = 0;
    // tavan ışıkları
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.6), new THREE.MeshBasicMaterial({ color: '#fff7d6' }));
      lamp.position.set(Math.sin(a) * 3.2, 8.5, Math.cos(a) * 3.2);
      s.add(lamp);
    }
  }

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
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.24, 0.22, 16), mat(i === 0 ? '#1d4ed8' : '#b91c1c'));
    shorts.position.y = 0.02;
    c.hips.add(shorts);
    c.root.position.set(0, 0, i === 0 ? DIST : -DIST);
    c.root.rotation.y = i === 0 ? Math.PI : 0;
    c.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    this.scene.add(c.root);
    // saydamlık için malzemeler
    const mats = new Set();
    c.root.traverse((o) => { if (o.isMesh && o.material && !Array.isArray(o.material)) mats.add(o.material); });
    for (const m of mats) m.transparent = true;
    const gloves = new Set([R.gloveMat, L.gloveMat]);
    // birinci şahıs görünümünde gizlenecek parçalar (eldivenler hariç her şey)
    const gloveMeshes = new Set();
    for (const a of [R, L]) a.glove.traverse((o) => gloveMeshes.add(o));
    const bodyMeshes = [];
    c.root.traverse((o) => { if (o.isMesh && !gloveMeshes.has(o)) bodyMeshes.push(o); });
    return {
      b, c, arms: { R, L }, mats: [...mats], gloves, idx: i, bodyMeshes, shadowFix: true,
      anim: { R: null, L: null }, hit: null, lean: 0, low: 0, down: 0, twist: 0, fwd: 0, flash: 0,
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

  animate(f, dt) {
    const b = f.b, c = f.c, t = this.time;
    const pose = b.pose || 'high';
    const g = this.game;
    // poz geçişleri (yumuşak)
    const lean = pose === 'left' ? 1 : pose === 'right' ? -1 : 0;
    f.lean = lerp(f.lean, lean, Math.min(1, dt * 14));
    f.low = lerp(f.low, pose === 'low' ? 1 : 0, Math.min(1, dt * 12));
    // yere düşme
    const isDown = !this.training && g.phase === 'knockdown' && g.down === b;
    const kdOver = !this.training && g.phase === 'over' && g.result && g.result.winner != null && g.result.winner !== b.idx && g.result.reason !== 'decision';
    f.down = lerp(f.down, isDown || kdOver ? 1 : 0, Math.min(1, dt * (isDown || kdOver ? 5 : 3)));

    let twist = 0, fwd = 0;
    for (const side of ['R', 'L']) {
      const a = this.armPose(f, side, pose, t);
      const arm = f.arms[side];
      arm.shoulder.rotation.set(a.rx, a.ry, a.rz);
      arm.elbow.rotation.x = a.e;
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
    const stun = !this.training && b.stunUntil > g.time ? Math.sin(t * 18) * 0.06 : 0;
    const bounce = Math.abs(Math.sin(t * 5.5 + f.idx)) * 0.03 * (1 - f.down);
    c.hips.position.y = 0.62 - f.low * 0.12 + bounce;
    c.hips.position.x = f.lean * 0.18;
    c.hips.position.z = f.fwd;
    c.torso.rotation.set(0.12 + f.low * 0.35 + hx, f.twist + hy, -f.lean * 0.38 + hz + stun);
    c.headG.rotation.set(hx * 0.6 - f.low * 0.25, -f.twist * 0.4, hz * 0.5);
    c.legs[0].rotation.x = 0.25 + f.low * 0.3; c.legs[1].rotation.x = -0.35 - f.low * 0.2;
    // düşme: geriye doğru yere
    c.body.rotation.x = -f.down * Math.PI * 0.48;
    c.body.position.y = f.down * 0.12;
    c.body.position.z = -f.down * 0.25;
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
      for (const m of f.bodyMeshes) m.visible = !self;
      for (const m of f.gloves) { m.opacity = self ? 0.9 : 1; m.depthWrite = true; }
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
    cam.position.set(me.headPos.x + sx, me.headPos.y + 0.2 + sy, me.headPos.z + dir * back);
    op.c.headG.getWorldPosition(op.headPos);
    cam.lookAt(op.headPos.x * 0.5 + me.headPos.x * 0.5, 1.05, op.c.root.position.z);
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
    for (const f of this.fighters) this.animate(f, dt);
    this.shake = Math.max(0, this.shake - dt * 3);
    // seyirci
    this.cheer = Math.max(0, this.cheer - dt * 0.5);
    if (this.crowd) {
      const dummy = this._d || (this._d = new THREE.Object3D());
      for (let i = 0; i < this.crowdBase.length; i += 2) {
        const q = this.crowdBase[i];
        dummy.position.set(Math.sin(q.a) * q.r, q.y + Math.max(0, Math.sin(this.time * 9 + q.ph)) * 0.12 * this.cheer, Math.cos(q.a) * q.r);
        dummy.lookAt(0, q.y, 0);
        dummy.updateMatrix();
        this.crowd.setMatrixAt(i, dummy.matrix);
      }
      this.crowd.instanceMatrix.needsUpdate = true;
    }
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
