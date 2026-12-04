// Masa tenisi görünümü (sadece okur, oyun durumunu değiştirmez).
// İki tarafta da insan varsa bölünmüş ekran: her takım kendi arkasından görür.
import * as THREE from '../../vendor/three.module.min.js';
import { HALF_L, HALF_W, TABLE_H, NET_H, NET_OUT, teamSign } from './constants.js';
import { createCharacter, animateCharacter } from '../tennis/characters.js';

const BALL_VIS_R = 0.032; // gerçeğinden biraz büyük (40 mm top uzaktan kaybolmasın)
const CHAR_SCALE = 1.3;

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

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); }
  t.anisotropy = 4;
  return t;
}

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });

function makePaddle() {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.1, 0.024), mat('#b07a45', { roughness: 0.8 }));
  handle.position.y = -0.03;
  g.add(handle);
  const blade = new THREE.Group();
  blade.position.y = -0.15;
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.008, 28), mat('#d6b07a'));
  wood.rotation.x = Math.PI / 2;
  blade.add(wood);
  const red = new THREE.Mesh(new THREE.CircleGeometry(0.073, 28), mat('#dc2626', { roughness: 0.5 }));
  red.position.z = 0.0045;
  const black = new THREE.Mesh(new THREE.CircleGeometry(0.073, 28), mat('#111827', { roughness: 0.5 }));
  black.position.z = -0.0045; black.rotation.y = Math.PI;
  blade.add(red, black);
  blade.scale.set(1, 1.1, 1);
  g.add(blade);
  g.rotation.y = Math.PI / 2;
  return g;
}

export class PingPongRenderer {
  constructor(canvas, game) {
    this.game = game;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.cams = [new THREE.PerspectiveCamera(48, 1, 0.05, 120), new THREE.PerspectiveCamera(48, 1, 0.05, 120)];
    this.camX = [0, 0];
    this.time = 0;
    this.shake = 0;
    this.effects = [];
    // hangi takımların arkasından bakılır (insan oyuncusu olan takımlar)
    const ht = [0, 1].filter((t) => game.players.some((p) => p.team === t && p.human && !(game.training && t === 1)));
    this.views = game.training ? [0] : ht.length ? ht : [];

    this.buildWorld();
    this.buildBall();
    this.chars = game.players.map((p, i) => {
      const c = createCharacter({ name: p.name, color: p.color, hand: p.hand, seed: i * 3 + (p.name.length || 0) });
      c.root.scale.setScalar(CHAR_SCALE);
      c.racket.visible = false;
      const pad = makePaddle();
      pad.position.y = -0.52;
      c.arms.R.add(pad);
      const halo = new THREE.Mesh(
        new THREE.RingGeometry(0.42, 0.55, 40),
        new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
      );
      halo.rotation.x = -Math.PI / 2;
      halo.position.y = 0.02;
      c.root.add(halo);
      c.halo = halo;
      // kendi görüntünde yarı saydam olacak malzemeler (karakter başına ayrı)
      c.mats = [];
      c.root.traverse((o) => {
        if (!o.isMesh || o === halo || o === c.ring || !o.material || o.material.transparent) return;
        o.material = o.material.clone();
        c.mats.push(o.material);
      });
      this.scene.add(c.root);
      return c;
    });

    this.target = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.08, 32),
      new THREE.MeshBasicMaterial({ color: '#fef3c7', transparent: true, opacity: 0, depthWrite: false })
    );
    this.target.rotation.x = -Math.PI / 2;
    this.target.position.y = TABLE_H + 0.004;
    this.scene.add(this.target);
    this.targetOn = false;
    game.on('predict', (e) => { this.target.position.set(e.x, TABLE_H + 0.004, e.z); this.targetOn = true; this.targetT = 0; });
    game.on('bounce', () => { this.targetOn = false; });
    game.on('net', () => { this.targetOn = false; });
    game.on('hit', (e) => this.onHit(e));
    game.on('landing', (e) => this.marker(e.x, e.z, e.in ? '#4ade80' : '#f87171', e.floor));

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

  buildWorld() {
    const s = this.scene;
    s.background = new THREE.Color('#1e1b2e');
    s.fog = new THREE.Fog('#1e1b2e', 14, 30);

    s.add(new THREE.HemisphereLight('#e0e7ff', '#3b2f2a', 0.75));
    const key = new THREE.DirectionalLight('#fff7ed', 1.6);
    key.position.set(2.5, 7, 3);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -4, right: 4, top: 5, bottom: -5, near: 1, far: 15 });
    key.shadow.bias = -0.0005;
    s.add(key);
    const spot = new THREE.SpotLight('#ffffff', 25, 12, 0.7, 0.5, 1.5);
    spot.position.set(0, 5, 0);
    spot.target.position.set(0, TABLE_H, 0);
    s.add(spot, spot.target);

    // parke zemin
    const floorTex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#9a6b43'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 32) {
        for (let x = (y / 32) % 2 ? -64 : 0; x < w; x += 128) {
          const v = 0.85 + Math.random() * 0.25;
          g.fillStyle = `rgb(${Math.round(154 * v)},${Math.round(107 * v)},${Math.round(67 * v)})`;
          g.fillRect(x + 1, y + 1, 126, 30);
        }
      }
    }, [6, 6]);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), mat('#ffffff', { map: floorTex, roughness: 0.55 }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    s.add(floor);
    // oyun alanı halısı (kırmızımsı spor zemini)
    const court = new THREE.Mesh(new THREE.PlaneGeometry(5, 9), mat('#7f1d1d', { roughness: 0.85 }));
    court.rotation.x = -Math.PI / 2;
    court.position.y = 0.003;
    court.receiveShadow = true;
    s.add(court);

    // çevre panoları
    const barrierMat = mat('#1d4ed8', { roughness: 0.7 });
    for (const [x, z, w, r] of [[0, 4.5, 5, 0], [0, -4.5, 5, 0], [2.5, 0, 9, Math.PI / 2], [-2.5, 0, 9, Math.PI / 2]]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, 0.04), barrierMat);
      b.position.set(x, 0.35, z);
      b.rotation.y = r;
      b.castShadow = true;
      s.add(b);
    }
    // duvarlar
    const wallMat = mat('#312e47', { roughness: 0.9 });
    for (const [x, z, r] of [[0, 9, 0], [0, -9, 0], [9, 0, Math.PI / 2], [-9, 0, Math.PI / 2]]) {
      const wl = new THREE.Mesh(new THREE.PlaneGeometry(18, 7), wallMat);
      wl.position.set(x, 3.5, z);
      wl.rotation.y = r + (z > 0 || x > 0 ? Math.PI : 0);
      s.add(wl);
    }

    // masa
    const top = canvasTex(512, 1024, (g, w, h) => {
      g.fillStyle = '#1e4f9c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff'; g.lineWidth = 12;
      g.strokeRect(6, 6, w - 12, h - 12);
      g.lineWidth = 4;
      g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h); g.stroke();
    });
    const table = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 2, 0.03, HALF_L * 2), [
      mat('#163d78'), mat('#163d78'), mat('#ffffff', { map: top, roughness: 0.35 }), mat('#163d78'), mat('#163d78'), mat('#163d78'),
    ]);
    table.position.y = TABLE_H - 0.015;
    table.castShadow = true; table.receiveShadow = true;
    s.add(table);
    const legMat = mat('#1f2937', { metalness: 0.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, TABLE_H - 0.03, 0.05), legMat);
      leg.position.set(sx * (HALF_W - 0.12), (TABLE_H - 0.03) / 2, sz * (HALF_L - 0.25));
      leg.castShadow = true;
      s.add(leg);
    }
    const under = new THREE.Mesh(new THREE.BoxGeometry(HALF_W * 1.6, 0.04, HALF_L * 1.7), legMat);
    under.position.y = 0.25;
    s.add(under);

    // file
    const netTex = canvasTex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(15,23,42,0.9)'; g.lineWidth = 1.5;
      for (let x = 0; x <= w; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y <= h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, 7);
    });
    const net = new THREE.Mesh(new THREE.PlaneGeometry((HALF_W + NET_OUT) * 2, NET_H),
      new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, roughness: 0.9, depthWrite: false }));
    net.position.y = TABLE_H + NET_H / 2;
    s.add(net);
    for (const sx of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, NET_H + 0.03, 8), mat('#111827', { metalness: 0.5 }));
      post.position.set(sx * (HALF_W + NET_OUT), TABLE_H + NET_H / 2, 0);
      s.add(post);
    }

    // tavan lambaları (görsel)
    for (const z of [-2.5, 2.5]) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.25), new THREE.MeshBasicMaterial({ color: '#fffbeb' }));
      lamp.position.set(0, 5.2, z);
      s.add(lamp);
    }
  }

  buildBall() {
    const s = this.scene;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_VIS_R, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#fff7ed', emissive: '#fb923c', emissiveIntensity: 0.25, roughness: 0.4 }));
    this.ball.castShadow = true;
    s.add(this.ball);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color: '#fed7aa', transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(0.16, 0.16, 1);
    this.ball.add(glow);
    const shTex = canvasTex(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(0,0,0,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    });
    this.ballShadow = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.12), new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    this.ballShadow.rotation.x = -Math.PI / 2;
    s.add(this.ballShadow);

    this.trailN = 16;
    this.trailPos = new Float32Array(this.trailN * 3);
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', new THREE.BufferAttribute(this.trailPos, 3));
    const alphas = new Float32Array(this.trailN);
    for (let i = 0; i < this.trailN; i++) alphas[i] = 1 - i / this.trailN;
    tg.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
    this.trail = new THREE.Points(tg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { color: { value: new THREE.Color('#fed7aa') }, scale: { value: 500 } },
      vertexShader: 'attribute float alpha; varying float vA; uniform float scale; void main(){ vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0); gl_PointSize = scale * (0.02 + 0.04*alpha) / -mv.z; gl_Position = projectionMatrix*mv;}',
      fragmentShader: 'uniform vec3 color; varying float vA; void main(){ vec2 c = gl_PointCoord-0.5; float d = length(c); if(d>0.5) discard; gl_FragColor = vec4(color, vA*0.5*(1.0-d*2.0));}',
    }));
    this.trail.frustumCulled = false;
    s.add(this.trail);
    this.trailInit = false;
  }

  onHit(e) {
    const b = this.game.ball;
    this.spark(b.x, b.y, b.z, e.power || 0.5);
    if (e.smash) this.shake = 0.05;
  }

  spark(x, y, z, power) {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: softCircle(), color: '#fef9c3', transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.position.set(x, y, z);
    m.scale.setScalar(0.1);
    this.scene.add(m);
    this.effects.push({ m, t: 0, dur: 0.25, burst: 0.25 + power * 0.3 });
  }

  popup(text, color, x, y, z, size = 1) {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 128;
    const g = c.getContext('2d');
    g.font = '900 78px system-ui, -apple-system, Segoe UI, sans-serif';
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
    m.position.set(x, floor ? 0.01 : TABLE_H + 0.005, z);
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

  /** Takımın arkasından kamera; topu yatayda hafifçe izler */
  placeCam(k, team, aspect, dt) {
    const cam = this.cams[k];
    const g = this.game, sg = teamSign(team);
    const bx = g.ballVisible ? g.ball.x : 0;
    this.camX[k] += (bx * 0.35 - this.camX[k]) * Math.min(1, dt * 2.5);
    const portrait = aspect < 0.9;
    cam.fov = portrait ? 56 : aspect < 1.3 ? 50 : 44;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    const back = portrait ? 3.7 : 3.6;
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    // oyuncunun omzunun üstünden: masa ve rakip görünsün, kendi karakterin alt kenarda kalsın
    cam.position.set(this.camX[k] + sx, TABLE_H + (portrait ? 2.35 : 2.25) + sy, sg * (HALF_L + back));
    cam.lookAt(this.camX[k] * 0.5, TABLE_H - 0.25, -sg * 0.35);
    // kendi takımın: isim etiketi gizli, karakter yarı saydam (masayı ve topu kapatmasın)
    this.chars.forEach((c, i) => {
      const own = this.game.players[i].team === team;
      c.tag.visible = !own;
      for (const m of c.mats) {
        if (m.transparent !== own) { m.transparent = own; m.needsUpdate = true; }
        m.opacity = own ? 0.38 : 1;
        m.depthWrite = true;
      }
    });
  }

  sideCam(aspect) {
    const cam = this.cams[0];
    cam.fov = aspect < 0.9 ? 70 : 45;
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
    cam.position.set(5.2, 3.0, 0);
    cam.lookAt(0, TABLE_H, 0);
  }

  render(dt) {
    this.adaptQuality(dt);
    this.time += dt;
    const g = this.game, b = g.ball;

    g.players.forEach((p, i) => {
      const c = this.chars[i];
      c.root.position.set(p.x, 0, p.z);
      c.root.rotation.y = teamSign(p.team) > 0 ? Math.PI : 0;
      animateCharacter(c, p, g.time);
      const isServer = (g.phase === 'serve_ready' || g.phase === 'toss') && g.server === p && !g.training;
      const planned = !!p.plan;
      c.ring.material.opacity = planned || isServer ? 0.95 : 0.5;
      c.ring.scale.setScalar(planned ? 1 + Math.sin(this.time * 14) * 0.12 : 1);
      const glowOn = p.human && (planned || isServer);
      c.halo.material.opacity += ((glowOn ? 0.9 : 0) - c.halo.material.opacity) * Math.min(1, dt * 10);
    });

    this.targetT = (this.targetT || 0) + dt;
    const tOp = this.targetOn && g.phase === 'rally' ? Math.min(0.9, this.targetT * 4) : 0;
    this.target.material.opacity += (tOp - this.target.material.opacity) * Math.min(1, dt * 12);
    this.target.scale.setScalar(1 + Math.sin(this.time * 10) * 0.12);

    this.ball.visible = g.ballVisible;
    this.ballShadow.visible = g.ballVisible;
    this.trail.visible = g.ballVisible && (g.phase === 'rally' || g.phase === 'point_over');
    if (g.ballVisible) {
      this.ball.position.set(b.x, Math.max(b.y, BALL_VIS_R), b.z);
      const onTable = Math.abs(b.x) <= HALF_W && Math.abs(b.z) <= HALF_L && b.y >= TABLE_H;
      const gy = onTable ? TABLE_H + 0.003 : 0.008;
      this.ballShadow.position.set(b.x, gy, b.z);
      const hgt = b.y - gy;
      this.ballShadow.scale.setScalar(Math.max(0.6, 1.4 - hgt * 0.8));
      this.ballShadow.material.opacity = Math.max(0.15, 0.9 - hgt * 0.6);
      if (!this.trailInit || !this.trail.visible) {
        for (let i = 0; i < this.trailN; i++) this.trailPos.set([b.x, b.y, b.z], i * 3);
        this.trailInit = true;
        this.trailT = g.time;
      } else {
        let n = Math.min(this.trailN - 1, Math.max(0, Math.floor((g.time - this.trailT) / (1 / 90))));
        if (n > 0) {
          this.trailT += n / 90;
          if (n > 4) n = this.trailN - 1;
          this.trailPos.copyWithin(n * 3, 0, (this.trailN - n) * 3);
          for (let i = 0; i < n; i++) this.trailPos.set([b.x, b.y, b.z], i * 3);
        }
        this.trailPos.set([b.x, b.y, b.z], 0);
      }
      this.trail.geometry.attributes.position.needsUpdate = true;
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
        R.render(this.scene, this.cams[k]);
      }
      R.setScissorTest(false);
    } else {
      R.setViewport(0, 0, w, h);
      if (this.views.length === 1) this.placeCam(0, this.views[0], w / h, dt);
      else {
        this.sideCam(w / h);
        this.chars.forEach((c) => { c.tag.visible = true; for (const m of c.mats) { if (m.transparent) { m.transparent = false; m.needsUpdate = true; } m.opacity = 1; m.depthWrite = true; } });
      }
      R.render(this.scene, this.cams[0]);
    }
  }
}
