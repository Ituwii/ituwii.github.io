// Masa tenisi görünümü (sadece okur, oyun durumunu değiştirmez).
// - Mekân: Boğaz kıyısında açık hava stadı (venue.js).
// - Kamera: oyuncunun arkasından, yüksekten (masa ekranın ortasında). İki tarafta insan varsa bölünmüş ekran.
// - Kendi karakterin kendi görüntünde hayalet gibi yarı saydam; raketin ise opak ve büyük.
// - İnsan oyuncunun raketi telefonu birebir izler (p.paddleQ, oyuncu çerçevesinde; telefon saniyede 20 kez yollar).
//   Kol rakete uzanır. CPU ya da canlı veri yoksa forehand / backhand hazır duruş ve vuruş animasyonu.
import * as THREE from '../../vendor/three.module.min.js';
import { HALF_L, HALF_W, TABLE_H, NET_H, NET_OUT, teamSign } from './constants.js';
import { createCharacter, animateCharacter } from '../tennis/characters.js';
import { Venue } from './venue.js';

const BALL_VIS_R = 0.03;
const CHAR_SCALE = 1.15;
const PADDLE_SCALE = 1.45;   // ekranda rahat görünsün
const ARM_LEN = 0.5 * CHAR_SCALE;
const GHOST = 0.24;
const SWING_DUR = 0.42;
const TRAIL_COLORS = { top: '#fb923c', back: '#38bdf8', flat: '#f8fafc', smash: '#facc15', serve: '#e9d5ff' };

let softTex = null;
function softCircle() {
  if (softTex) return softTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  softTex = new THREE.CanvasTexture(c);
  return softTex;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (t) => t * t * (3 - 2 * t);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** Raket: tutma noktası orijinde, raket başı +y, forehand yüzü (kırmızı) +z, backhand yüzü (siyah) −z */
function makePaddle() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.024), mat('#c08a52', { roughness: 0.7 }));
  handle.position.y = 0.04;
  g.add(handle);
  const flare = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.016, 0.03, 10), mat('#c08a52', { roughness: 0.7 }));
  flare.position.y = 0.095;
  g.add(flare);
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.008, 32), mat('#d9b27c'));
  wood.rotation.x = Math.PI / 2;
  wood.scale.set(1, 1, 1.08);
  wood.position.y = 0.18;
  g.add(wood);
  const red = new THREE.Mesh(new THREE.CircleGeometry(0.074, 32), mat('#dc2626', { roughness: 0.45 }));
  red.scale.set(1, 1.08, 1);
  red.position.set(0, 0.18, 0.0046);
  const black = new THREE.Mesh(new THREE.CircleGeometry(0.074, 32), mat('#111827', { roughness: 0.45 }));
  black.scale.set(1, 1.08, 1);
  black.position.set(0, 0.18, -0.0046);
  black.rotation.y = Math.PI;
  g.add(red, black);
  g.scale.setScalar(PADDLE_SCALE);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

/** Raket yönelimi: baş yönü h ve forehand yüzü normali n (oyuncu çerçevesi: x sağ, y yukarı, z geri) */
function paddleQuat(h, n) {
  const y = h.clone().normalize();
  const z = n.clone().sub(y.clone().multiplyScalar(n.dot(y))).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}
const UPV = V(0, 1, 0);
export const READY = {
  fh: paddleQuat(V(0.55, 0.65, -0.35), V(0, 0.1, -1)),
  bh: paddleQuat(V(-0.55, 0.6, -0.4), V(0.1, 0.15, 1)),
  sm: paddleQuat(V(0.3, 0.9, 0.2), V(0, 0.2, -1)),
};

export class PingPongRenderer {
  constructor(canvas, game) {
    this.game = game;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.cams = [new THREE.PerspectiveCamera(48, 1, 0.05, 900), new THREE.PerspectiveCamera(48, 1, 0.05, 900)];
    this.camX = [0, 0];
    this.time = 0;
    this.shake = 0;
    this.effects = [];
    const ht = [0, 1].filter((t) => game.players.some((p) => p.team === t && p.human && !(game.training && t === 1)));
    this.views = game.training ? [0] : ht.length ? ht : [];

    this.venue = new Venue(this.scene, { quality: 1 });
    this.buildTable();
    this.buildBall();
    this.chars = game.players.map((p, i) => this.makeChar(p, i));

    this.target = new THREE.Mesh(new THREE.RingGeometry(0.05, 0.08, 32),
      new THREE.MeshBasicMaterial({ color: '#fef3c7', transparent: true, opacity: 0, depthWrite: false }));
    this.target.rotation.x = -Math.PI / 2;
    this.target.position.y = TABLE_H + 0.004;
    this.scene.add(this.target);
    this.targetOn = false;
    game.on('predict', (e) => { this.target.position.set(e.x, TABLE_H + 0.004, e.z); this.targetOn = true; this.targetT = 0; });
    game.on('bounce', () => { this.targetOn = false; });
    game.on('net', () => { this.targetOn = false; });
    game.on('hit', (e) => this.onHit(e));
    game.on('landing', (e) => this.marker(e.x, e.z, e.in ? '#4ade80' : '#f87171', e.floor));
    game.on('point', (e) => { this.venue.cheer = Math.min(1, 0.4 + e.rally * 0.08); });
    game.on('match_over', () => { this.venue.cheer = 1; });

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

  /* ------------------------------------------------------------ masa */

  buildTable() {
    const s = this.scene;
    const top = canvasTex(512, 1024, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, h);
      gr.addColorStop(0, '#1d5fbf'); gr.addColorStop(1, '#174fa3');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff'; g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    });
    const side = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#0f2747'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff'; g.font = '800 30px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('SALLA SPOR', w / 2, h / 2 + 2);
    });
    const sideM = mat('#ffffff', { map: side, roughness: 0.5 });
    const edgeM = mat('#0f2747', { roughness: 0.5 });
    const table = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2, 0.04, HALF_L * 2), [
      edgeM, edgeM, mat('#ffffff', { map: top, roughness: 0.32 }), edgeM, sideM, sideM,
    ]);
    table.position.y = TABLE_H - 0.02;
    table.castShadow = true; table.receiveShadow = true;
    s.add(table);
    // modern ayaklar: iki taraf için eğik çerçeve
    const legM = mat('#1f2937', { metalness: 0.55, roughness: 0.35 });
    for (const sz of [-1, 1]) {
      const g = new THREE.Group();
      for (const sx of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, TABLE_H, 0.12), legM);
        leg.position.set(sx * (HALF_W - 0.1), TABLE_H / 2 - 0.02, 0);
        leg.rotation.z = sx * 0.12;
        leg.castShadow = true;
        g.add(leg);
      }
      const foot = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 + 0.1, 0.06, 0.2), legM);
      foot.position.y = 0.03;
      foot.castShadow = true;
      g.add(foot);
      const brace = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2 - 0.2, 0.05, 0.08), legM);
      brace.position.y = TABLE_H - 0.12;
      g.add(brace);
      g.position.z = sz * (HALF_L - 0.35);
      s.add(g);
    }
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, HALF_L * 2 - 0.7), legM);
    spine.position.y = 0.32;
    s.add(spine);
    // file
    const netTex = canvasTex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(15,23,42,0.9)'; g.lineWidth = 1.5;
      for (let x = 0; x <= w; x += 7) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += 7) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 7);
    });
    const net = new THREE.Mesh(new THREE.PlaneGeometry((HALF_W + NET_OUT) * 2, NET_H),
      new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false }));
    net.position.y = TABLE_H + NET_H / 2;
    s.add(net);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.03, NET_H + 0.04, 0.05), mat('#111827', { metalness: 0.5 }));
      post.position.set(sx * (HALF_W + NET_OUT), TABLE_H + NET_H / 2, 0);
      post.castShadow = true;
      s.add(post);
    }
  }

  buildBall() {
    const s = this.scene;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_VIS_R, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#fff7ed', emissiveIntensity: 0.25, roughness: 0.35 }));
    this.ball.castShadow = true;
    s.add(this.ball);
    const shTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.65)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.1), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    s.add(this.ballShadow);

    // şerit iz: kameraya bakan, sona doğru incelen bant; rengi falsoya göre
    this.trailN = 22;
    this.trailPts = Array.from({ length: this.trailN }, () => V(0, 0, 0));
    const pos = new Float32Array(this.trailN * 2 * 3);
    const alpha = new Float32Array(this.trailN * 2);
    const idx = [];
    for (let i = 0; i < this.trailN - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    for (let i = 0; i < this.trailN; i++) { alpha[i * 2] = alpha[i * 2 + 1] = 1 - i / (this.trailN - 1); }
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    tg.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    tg.setIndex(idx);
    this.trailMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color(TRAIL_COLORS.flat) } },
      vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ gl_FragColor = vec4(color, vA*vA*0.75);}',
    });
    this.trail = new THREE.Mesh(tg, this.trailMat);
    this.trail.frustumCulled = false;
    s.add(this.trail);
    this.trailInit = false;
  }

  /* -------------------------------------------------------- karakter */

  makeChar(p, i) {
    const c = createCharacter({ name: p.name, color: p.color, hand: p.hand, seed: i * 3 + (p.name.length || 0) });
    c.root.scale.setScalar(CHAR_SCALE);
    c.racket.visible = false;
    c.mats = [];
    c.root.traverse((o) => {
      if (!o.isMesh || o === c.ring || !o.material || o.material.transparent) return;
      o.material = o.material.clone();
      c.mats.push(o.material);
    });
    c.ring.visible = false;
    c.tag.scale.multiplyScalar(0.62);
    c.tag.position.y = 2.05;
    this.scene.add(c.root);
    c.paddle = makePaddle();
    this.scene.add(c.paddle);
    c.qP = READY.fh.clone();      // oyuncu çerçevesindeki raket yönelimi (yumuşatılmış)
    c.side = 'fh';
    c.tw = 0;
    return c;
  }

  /** Oyuncu çerçevesinde hedef raket yönelimi: canlı telefon verisi ya da animasyon */
  paddleTarget(p, c) {
    const g = this.game;
    const st = g.time - p.anim.swingStart;
    const mirror = p.hand === 'L';
    const live = p.human && p.paddleQ && g.time - (p.paddleT ?? -9) < 0.6;
    if (live) {
      const q = new THREE.Quaternion(p.paddleQ[1], p.paddleQ[2], p.paddleQ[3], p.paddleQ[0]);
      c.side = p.grip || c.side;
      return { q, swing: 0 };
    }
    // animasyon: hazır duruş tarafı = plan tarafı, yoksa son vuruş
    let side = p.plan ? p.plan.side : p.anim.swingType === 'bh' ? 'bh' : 'fh';
    if (side === 'sm' && !(st >= 0 && st < SWING_DUR)) side = 'fh';
    c.side = side === 'sm' ? 'fh' : side;
    let q = (READY[side] || READY.fh).clone();
    let swing = 0;
    if (st >= 0 && st < SWING_DUR) {
      const t = st / SWING_DUR;
      // geri al → temas (t≈0.3) → takip
      const k = t < 0.3 ? -ease(t / 0.3) * 0.25 : ease((t - 0.3) / 0.7);
      const typ = p.anim.swingType === 'bh' ? 'bh' : p.anim.swingType === 'sm' ? 'sm' : 'fh';
      const a0 = typ === 'bh' ? 1.0 : -1.0, a1 = typ === 'bh' ? -1.2 : 1.25;
      const ang = t < 0.3 ? a0 * ease(t / 0.3) : a0 + (a1 - a0) * ease((t - 0.3) / 0.7);
      const yaw = new THREE.Quaternion().setFromAxisAngle(UPV, ang);
      const lift = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), typ === 'sm' ? -1.2 * ease(t) : -0.35 * Math.max(0, k));
      q = yaw.multiply(lift).multiply(READY[typ === 'sm' ? 'sm' : typ].clone());
      swing = ang;
    }
    // solak: x eksenine göre ayna (R' = M R M, M = diag(−1,1,1))
    if (mirror) q = new THREE.Quaternion(q.x, -q.y, -q.z, q.w);
    return { q, swing };
  }

  animateChar(p, c, dt) {
    const g = this.game;
    c.root.position.set(p.x, 0, p.z);
    c.root.rotation.y = teamSign(p.team) > 0 ? Math.PI : 0;
    animateCharacter(c, p, g.time);
    // geniş, çömelik hazır duruş
    const run = p.anim.moving || 0;
    const crouch = 1 - run * 0.6;
    c.legs[0].rotation.z = -0.2 * crouch;
    c.legs[1].rotation.z = 0.2 * crouch;
    c.hips.position.y -= 0.02 * crouch;
    c.torso.rotation.x = 0.32 * crouch + c.torso.rotation.x * (1 - crouch);
    c.arms.L.rotation.set(-0.5, 0, 0.55);

    // raket yönelimi (yumuşatılmış)
    const { q, swing } = this.paddleTarget(p, c);
    c.qP.slerp(q, 1 - Math.exp(-dt * 22));
    // gövde raketin yatay yönüne göre döner
    const hP = V(0, 1, 0).applyQuaternion(c.qP);
    const twist = clamp(Math.atan2(hP.x, -hP.z) * 0.35, -0.6, 0.6) + swing * 0.15;
    c.tw += (twist - c.tw) * Math.min(1, dt * 12);
    c.torso.rotation.y = -c.tw;

    // oyuncu çerçevesi → dünya
    const qT = new THREE.Quaternion().setFromAxisAngle(UPV, p.team === 0 ? 0 : Math.PI);
    const qW = qT.clone().multiply(c.qP);
    c.root.updateMatrixWorld(true);
    // kol: omuzdan, rakete göre belirlenen el yönüne
    const sh = new THREE.Vector3();
    c.arms.R.getWorldPosition(sh);
    const hW = V(0, 1, 0).applyQuaternion(qW);
    const fW = V(0, 0, -1).applyQuaternion(qT);
    const hh = V(hW.x, 0, hW.z);
    const dirW = fW.clone().multiplyScalar(0.75).add(hh.multiplyScalar(0.75)).add(V(0, -0.45 + Math.max(0, hW.y) * 0.25, 0)).normalize();
    const hand = sh.clone().add(dirW.clone().multiplyScalar(ARM_LEN));
    const parentQ = new THREE.Quaternion();
    c.arms.R.parent.getWorldQuaternion(parentQ);
    const dirL = dirW.clone().applyQuaternion(parentQ.clone().invert());
    c.arms.R.quaternion.setFromUnitVectors(V(0, -1, 0), dirL);
    c.paddle.position.copy(hand);
    c.paddle.quaternion.copy(qW);
  }

  /* -------------------------------------------------------- efektler */

  onHit(e) {
    const b = this.game.ball;
    this.spark(b.x, b.y, b.z, e.power || 0.5);
    if (e.smash) this.shake = 0.05;
    const k = e.serve ? 'serve' : e.smash ? 'smash' : e.spin || 'flat';
    this.trailMat.uniforms.color.value.set(TRAIL_COLORS[k] || TRAIL_COLORS.flat);
  }

  spark(x, y, z, power) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color: '#fef9c3', transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, y, z);
    m.scale.setScalar(0.1);
    this.scene.add(m);
    this.effects.push({ m, t: 0, dur: 0.25, burst: 0.3 + power * 0.35 });
  }

  popup(text, color, x, y, z, size = 1) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.font = '900 72px system-ui, -apple-system, Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 14; g.strokeStyle = 'rgba(15,23,42,0.85)';
    g.strokeText(text, 256, 66);
    g.fillStyle = color; g.fillText(text, 256, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, fog: false }));
    sp.renderOrder = 20;
    sp.position.set(x, y, z);
    this.scene.add(sp);
    this.effects.push({ m: sp, t: 0, dur: 1.1, popup: true, base: 1.3 * size, y0: y });
  }

  marker(x, z, color, floor) {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.055, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, floor ? 0.02 : TABLE_H + 0.005, z);
    this.scene.add(m);
    this.effects.push({ m, t: 0, dur: 1.1, grow: 1.5 });
  }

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

  /* ---------------------------------------------------------- kamera */

  placeCam(k, team, aspect, dt) {
    const cam = this.cams[k];
    const g = this.game, sg = teamSign(team);
    const me = g.players.filter((p) => p.team === team);
    const px = me.reduce((a, p) => a + p.x, 0) / (me.length || 1);
    const bx = g.ballVisible ? g.ball.x : 0;
    this.camX[k] += ((px * 0.45 + bx * 0.25) - this.camX[k]) * Math.min(1, dt * 2.5);
    const portrait = aspect < 0.95;
    cam.fov = portrait ? 52 : 38;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    // arkadan ve yukarıdan: kendi karakterin ekranın altında, masa ortada, rakip ve stat üstte
    const back = portrait ? 5.0 : 4.6;
    const up = portrait ? 2.45 : 2.05;
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    cam.position.set(this.camX[k] + sx, TABLE_H + up + sy, sg * (HALF_L + back));
    cam.lookAt(this.camX[k] * 0.35, TABLE_H - 0.05, -sg * 0.9);
    // kendi takımın: hayalet gibi yarı saydam, isim etiketi gizli (raket opak kalır)
    this.chars.forEach((c, i) => {
      const own = g.players[i].team === team;
      c.tag.visible = !own;
      for (const m of c.mats) {
        if (m.transparent !== own) { m.transparent = own; m.needsUpdate = true; }
        m.opacity = own ? GHOST : 1;
      }
    });
  }

  sideCam(aspect) {
    const cam = this.cams[0];
    cam.fov = aspect < 0.9 ? 66 : 40;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.position.set(5.6, 3.4, 1.2);
    cam.lookAt(0, TABLE_H, 0);
    this.chars.forEach((c) => {
      c.tag.visible = true;
      for (const m of c.mats) { if (m.transparent) { m.transparent = false; m.needsUpdate = true; } m.opacity = 1; }
    });
  }

  /* ---------------------------------------------------------- çizim */

  render(dt) {
    this.adaptQuality(dt);
    this.time += dt;
    const g = this.game, b = g.ball;
    this.venue.update(dt);

    g.players.forEach((p, i) => {
      const c = this.chars[i];
      this.animateChar(p, c, dt);
      const isServer = (g.phase === 'serve_ready' || g.phase === 'toss') && g.server === p && !g.training;
      const glowOn = p.human && (!!p.plan || isServer);
      c.ring.visible = glowOn;
      if (glowOn) c.ring.scale.setScalar(1 + Math.sin(this.time * 12) * 0.1);
    });

    this.targetT = (this.targetT || 0) + dt;
    const tOp = this.targetOn && g.phase === 'rally' ? Math.min(0.8, this.targetT * 4) : 0;
    this.target.material.opacity += (tOp - this.target.material.opacity) * Math.min(1, dt * 12);
    this.target.scale.setScalar(1 + Math.sin(this.time * 10) * 0.12);

    this.ball.visible = g.ballVisible;
    this.ballShadow.visible = g.ballVisible;
    this.trail.visible = g.ballVisible && (g.phase === 'rally' || g.phase === 'point_over');
    if (g.ballVisible) {
      this.ball.position.set(b.x, Math.max(b.y, BALL_VIS_R), b.z);
      const onTable = Math.abs(b.x) <= HALF_W && Math.abs(b.z) <= HALF_L && b.y >= TABLE_H;
      const gy = onTable ? TABLE_H + 0.003 : 0.012;
      this.ballShadow.position.set(b.x, gy, b.z);
      const hgt = b.y - gy;
      this.ballShadow.scale.setScalar(Math.max(0.6, 1.4 - hgt * 0.8));
      this.ballShadow.material.opacity = Math.max(0.15, 0.9 - hgt * 0.6);
      this.updateTrail(b);
    }

    this.effects = this.effects.filter((e) => {
      e.t += dt;
      const k = e.t / e.dur;
      if (e.popup) {
        const pop = Math.min(1, e.t / 0.12);
        e.m.scale.set(e.base * pop, e.base * 0.25 * pop, 1);
        e.m.position.y = e.y0 + k * 0.5;
        e.m.material.opacity = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
      } else if (e.burst) {
        e.m.scale.setScalar(0.05 + k * e.burst);
        e.m.material.opacity = 1 - k;
      } else {
        e.m.scale.setScalar(1 + k * e.grow);
        e.m.material.opacity = 1 - k;
      }
      if (k >= 1) {
        this.scene.remove(e.m);
        if (e.popup && e.m.material.map) e.m.material.map.dispose();
        if (!e.m.isSprite) e.m.geometry.dispose();
        e.m.material.dispose();
        return false;
      }
      return true;
    });
    this.shake = Math.max(0, this.shake - dt * 0.3);

    const R = this.renderer, w = this.w, h = this.h;
    if (this.views.length === 2) {
      R.setScissorTest(true);
      const hw = Math.floor(w / 2);
      for (const k of [0, 1]) {
        R.setViewport(k * hw, 0, hw, h); R.setScissor(k * hw, 0, hw, h);
        this.placeCam(k, this.views[k], hw / h, dt);
        this.orientTrail(this.cams[k]);
        R.render(this.scene, this.cams[k]);
      }
      R.setScissorTest(false);
    } else {
      R.setViewport(0, 0, w, h);
      if (this.views.length === 1) this.placeCam(0, this.views[0], w / h, dt);
      else this.sideCam(w / h);
      this.orientTrail(this.cams[0]);
      R.render(this.scene, this.cams[0]);
    }
  }

  updateTrail(b) {
    const g = this.game;
    if (!this.trailInit || !this.trail.visible) {
      for (const p of this.trailPts) p.set(b.x, b.y, b.z);
      this.trailInit = true;
      this.trailT = g.time;
      return;
    }
    let n = Math.floor((g.time - this.trailT) / (1 / 120));
    if (n > 0) {
      this.trailT += n / 120;
      if (n > 8) { for (const p of this.trailPts) p.set(b.x, b.y, b.z); return; }
      for (let k = 0; k < n; k++) { const last = this.trailPts.pop(); this.trailPts.unshift(last.set(b.x, b.y, b.z)); }
    }
    this.trailPts[0].set(b.x, b.y, b.z);
  }

  /** İz bandını kameraya döndür */
  orientTrail(cam) {
    if (!this.trail.visible) return;
    const pos = this.trail.geometry.attributes.position;
    const N = this.trailN;
    const cp = cam.position;
    const tmp = new THREE.Vector3(), side = new THREE.Vector3(), view = new THREE.Vector3();
    for (let i = 0; i < N; i++) {
      const p = this.trailPts[i];
      const q = this.trailPts[Math.min(N - 1, i + 1)], o = this.trailPts[Math.max(0, i - 1)];
      tmp.subVectors(o, q);
      if (tmp.lengthSq() < 1e-10) tmp.set(0, 0, 1);
      view.subVectors(cp, p);
      side.crossVectors(tmp, view).normalize().multiplyScalar(BALL_VIS_R * 0.9 * (1 - i / N));
      pos.setXYZ(i * 2, p.x + side.x, p.y + side.y, p.z + side.z);
      pos.setXYZ(i * 2 + 1, p.x - side.x, p.y - side.y, p.z - side.z);
    }
    pos.needsUpdate = true;
  }
}
