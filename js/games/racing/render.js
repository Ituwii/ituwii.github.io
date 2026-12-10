// Yarış görünümü (sadece okur, oyun durumunu değiştirmez).
// - Ekran telefonu olan oyuncu sayısına göre 1 / 2 (üst-alt) / 4 (dörtlü) bölünür; 3 kişide 4. bölme yayın kamerası.
// - Kovalama kamerası: hıza göre geri çekilir ve görüş açısı genişler; nitroda ve çarpmada sarsılır; geri sayımda arabanın etrafında döner.
// - İdeal rota çizgisi (Forza tarzı): her oyuncu yalnız kendi çizgisini görür (three.js layers).
//   Renk = o noktadaki hedef hıza inmek için gereken yavaşlama: yeşil (gaz), sarı (gazı bırak), kırmızı (fren).
// - Tema: harita `theme` alanına göre (THEMES). Yeni harita = yeni tema sınıfı (city.js gibi).
import * as THREE from '../../vendor/three.module.min.js';
import { createCar } from './carmodel.js';
import { NightCity, softTexture } from './city.js';
import { angDiff } from './track.js';
import { pickTvSpot, boxesNear, clearView } from './camclear.js';

export const THEMES = { night: NightCity };

const LINE_SEG = 70, LINE_STEP = 2, LINE_W = 1.0;
export const LINE_DECEL = { YELLOW: 1.5, RED: 4.5 }; // m/s² — bu yavaşlama gerekiyorsa sarı / kırmızı
const COL = { green: new THREE.Color('#22c55e'), yellow: new THREE.Color('#facc15'), red: new THREE.Color('#ef4444') };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RaceRenderer {
  constructor(canvas, game, { viewers = [0] } = {}) {
    this.game = game;
    this.viewers = viewers.slice(0, 4);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.pr = Math.min(window.devicePixelRatio || 1, this.viewers.length > 1 ? 1.5 : 2);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.time = 0;
    this.ft = 1 / 60;
    this.soft = softTexture();
    const Theme = THEMES[game.map.theme] || NightCity;
    this.world = new Theme(this.scene, game.track, this.renderer, { quality: this.viewers.length > 2 ? 0.6 : 1 });

    // arabalar + isim etiketleri (kendi arabanın etiketi kendi ekranında görünmez)
    this.cars = game.cars.map((c, i) => {
      const m = createCar(c.color);
      this.scene.add(m.group);
      const label = this.makeLabel(c.name, c.color);
      label.layers.set(8 + i);
      this.scene.add(label);
      return { m, label };
    });
    this.buildPickups();
    this.buildPads();
    this.buildLines();
    this.buildParticles();

    const nv = this.viewRects().length;
    this.cams = [];
    this.camState = [];
    for (let k = 0; k < nv; k++) {
      const cam = new THREE.PerspectiveCamera(62, 1, 0.3, 2600);
      cam.layers.enable(k + 1);
      game.cars.forEach((c, i) => { if (this.viewers[k] !== i) cam.layers.enable(8 + i); });
      this.cams.push(cam);
      this.camState.push({ h: null, shake: 0, pos: new THREE.Vector3(), init: false });
    }
    game.on('wall', (e) => this.onImpact(e.idx, e.impact, true));
    game.on('bump', (e) => { this.onImpact(e.a, e.impact, false); this.onImpact(e.b, e.impact, false); });

    this.resize();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    for (const c of this.cars) c.m.dispose();
    this.renderer.dispose();
  }

  resize() {
    const w = this.renderer.domElement.clientWidth || window.innerWidth;
    const h = this.renderer.domElement.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.w = w; this.h = h;
  }

  /** Bölmeler: kesir olarak {x, y, w, h}, sol üst köşe başlangıç (HUD da bunu kullanır) */
  viewRects() {
    const n = this.viewers.length;
    if (n <= 1) return [{ x: 0, y: 0, w: 1, h: 1 }];
    if (n === 2) return [{ x: 0, y: 0, w: 1, h: 0.5 }, { x: 0, y: 0.5, w: 1, h: 0.5 }];
    return [{ x: 0, y: 0, w: 0.5, h: 0.5 }, { x: 0.5, y: 0, w: 0.5, h: 0.5 }, { x: 0, y: 0.5, w: 0.5, h: 0.5 }, { x: 0.5, y: 0.5, w: 0.5, h: 0.5 }];
  }

  makeLabel(name, color) {
    const tex = canvasTex(256, 64, (g, w, h) => {
      g.fillStyle = 'rgba(2,6,23,.7)';
      g.beginPath(); g.roundRect(4, 8, w - 8, h - 16, 18); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(30, h / 2, 10, 0, Math.PI * 2); g.fill();
      g.font = '800 30px system-ui, sans-serif'; g.fillStyle = '#fff'; g.textBaseline = 'middle';
      g.fillText(name.slice(0, 12), 50, h / 2 + 1);
    });
    // ekranda sabit boyut (yakındaki arabanın etiketi ekranı kaplamasın)
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, sizeAttenuation: false }));
    s.scale.set(0.15, 0.0375, 1);
    return s;
  }

  /* ------------------------------------------------------ nitro kutuları */
  buildPickups() {
    const core = new THREE.BoxGeometry(1.0, 1.0, 1.0);
    const coreMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#38bdf8', emissiveIntensity: 1.6, roughness: 0.2, metalness: 0.3 });
    const glowMat = new THREE.SpriteMaterial({ map: this.soft, color: '#38bdf8', transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending });
    const ringMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', map: this.soft, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending });
    this.pickupObjs = this.game.pickups.map((p) => {
      const g = new THREE.Group();
      g.position.set(p.x, 0, p.z);
      const box = new THREE.Mesh(core, coreMat);
      box.position.y = 1.1;
      g.add(box);
      const glow = new THREE.Sprite(glowMat); glow.scale.set(3.4, 3.4, 1); glow.position.y = 1.1; g.add(glow);
      const ring = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), ringMat); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
      this.scene.add(g);
      return { g, box };
    });
  }

  /* ------------------------------------------------------ hız şeritleri */
  buildPads() {
    const tex = canvasTex(256, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 4; i++) {
        const x = i * 64 + 10;
        g.fillStyle = i % 2 ? '#22d3ee' : '#fde047';
        g.beginPath(); g.moveTo(x, 6); g.lineTo(x + 34, h / 2); g.lineTo(x, h - 6); g.lineTo(x + 16, h - 6); g.lineTo(x + 50, h / 2); g.lineTo(x + 16, 6); g.closePath(); g.fill();
      }
    });
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.set(2, 1);
    this.padTex = tex;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.95 });
    const baseMat = new THREE.MeshBasicMaterial({ color: '#0c4a6e', transparent: true, opacity: 0.55, depthWrite: false });
    const geo = new THREE.PlaneGeometry(14, 5); geo.rotateX(-Math.PI / 2);
    for (const p of this.game.pads) {
      for (const [m, y] of [[baseMat, 0.025], [mat, 0.035]]) {
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.set(p.x, y, p.z);
        mesh.rotation.y = -p.heading;
        this.scene.add(mesh);
      }
    }
  }

  /* ---------------------------------------------------- ideal rota çizgisi */
  buildLines() {
    const alpha = canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      // kenarları yumuşak, ortada ileri bakan ok (chevron)
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#000'); gr.addColorStop(0.2, '#777'); gr.addColorStop(0.8, '#777'); gr.addColorStop(1, '#000');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(8, 10); g.lineTo(32, 34); g.lineTo(56, 10); g.lineTo(56, 26); g.lineTo(32, 50); g.lineTo(8, 26); g.closePath(); g.fill();
    });
    alpha.colorSpace = THREE.NoColorSpace;
    alpha.wrapT = THREE.RepeatWrapping;
    this.lines = this.viewers.map((ci, k) => {
      const n = LINE_SEG + 1;
      const pos = new Float32Array(n * 2 * 3), col = new Float32Array(n * 2 * 3), uv = new Float32Array(n * 2 * 2);
      const idx = [];
      for (let i = 0; i < n; i++) {
        uv.set([0, -i * LINE_STEP / 2.2, 1, -i * LINE_STEP / 2.2], i * 4);
        if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(idx);
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, alphaMap: alpha, transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.layers.set(k + 1);
      this.scene.add(mesh);
      return { mesh, ci, fade: new Float32Array(n) };
    });
  }

  updateLine(L) {
    const g = this.game, T = g.track, line = g.line;
    const c = g.cars[L.ci];
    const v = Math.max(0, c.car.vx);
    const pos = L.mesh.geometry.attributes.position.array;
    const col = L.mesh.geometry.attributes.color.array;
    const start = c.hint + 3;
    for (let k = 0; k <= LINE_SEG; k++) {
      const i = T.wrap(start + k * LINE_STEP);
      const x = line.x[i], z = line.z[i], nx = -T.tz[i] * LINE_W / 2, nz = T.tx[i] * LINE_W / 2;
      pos.set([x - nx, 0.06, z - nz, x + nx, 0.06, z + nz], k * 6);
      const d = 3 + k * LINE_STEP;
      const vt = line.v[i];
      const need = v > vt ? (v * v - vt * vt) / (2 * d) : 0;
      const C = need > LINE_DECEL.RED ? COL.red : need > LINE_DECEL.YELLOW ? COL.yellow : COL.green;
      const f = Math.min(1, k / 4) * Math.min(1, (LINE_SEG - k) / 14); // uçlarda sön
      col.set([C.r * f, C.g * f, C.b * f, C.r * f, C.g * f, C.b * f], k * 6);
    }
    L.mesh.geometry.attributes.position.needsUpdate = true;
    L.mesh.geometry.attributes.color.needsUpdate = true;
    // çizgi ileri akar gibi
    L.mesh.material.alphaMap.offset.y = (this.time * 0.6) % 1;
  }

  /* ---------------------------------------------------------- parçacıklar */
  buildParticles() {
    this.smoke = [];
    for (let i = 0; i < 90; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.soft, color: '#b6bcc8', transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      this.scene.add(s);
      this.smoke.push({ s, life: 0, max: 1, vx: 0, vz: 0 });
    }
    this.smokeI = 0;
    this.sparks = [];
    const sm = new THREE.SpriteMaterial({ map: this.soft, color: '#fdba74', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    for (let i = 0; i < 60; i++) {
      const s = new THREE.Sprite(sm); s.visible = false; s.scale.set(0.35, 0.35, 1);
      this.scene.add(s);
      this.sparks.push({ s, life: 0, v: new THREE.Vector3() });
    }
    this.sparkI = 0;
    this.smokeAcc = this.game.cars.map(() => 0);
  }

  puff(x, z, size, vx, vz) {
    const p = this.smoke[this.smokeI++ % this.smoke.length];
    p.life = 0; p.max = 0.9 + Math.random() * 0.6; p.vx = vx; p.vz = vz; p.size = size;
    p.s.position.set(x, 0.4, z);
    p.s.visible = true;
  }

  onImpact(idx, impact, wall) {
    const c = this.game.cars[idx].car;
    const k = this.viewers.indexOf(idx);
    if (k >= 0 && this.camState[k]) this.camState[k].shake = Math.min(1, this.camState[k].shake + impact * 0.06);
    const n = Math.min(14, 3 + impact * 1.2);
    for (let i = 0; i < n; i++) {
      const p = this.sparks[this.sparkI++ % this.sparks.length];
      p.life = 0.35 + Math.random() * 0.3;
      p.s.position.set(c.x + (Math.random() - 0.5) * 2, 0.6, c.z + (Math.random() - 0.5) * 2);
      p.v.set((Math.random() - 0.5) * 9, 2 + Math.random() * 4, (Math.random() - 0.5) * 9);
      p.s.visible = true;
    }
    if (wall) this.puff(c.x, c.z, 2.5, 0, 0);
  }

  updateParticles(dt) {
    const g = this.game;
    g.cars.forEach((c, i) => {
      const car = c.car;
      const sp = Math.abs(car.vx);
      const drift = car.slip > 0.13 && sp > 6;
      const lock = c.brakeOn && sp > 22 && car.slip > 0.06;
      if (drift || lock) {
        this.smokeAcc[i] += dt * (drift ? 26 : 12);
        while (this.smokeAcc[i] > 1) {
          this.smokeAcc[i] -= 1;
          const ch = Math.cos(car.h), sh = Math.sin(car.h);
          const side = Math.random() < 0.5 ? -0.8 : 0.8;
          this.puff(car.x - ch * 1.4 - sh * side, car.z - sh * 1.4 + ch * side, 1.2 + car.slip * 3, -ch * sp * 0.15, -sh * sp * 0.15);
        }
      }
    });
    for (const p of this.smoke) {
      if (!p.s.visible) continue;
      p.life += dt;
      const k = p.life / p.max;
      if (k >= 1) { p.s.visible = false; continue; }
      p.s.position.x += p.vx * dt; p.s.position.z += p.vz * dt; p.s.position.y += dt * 0.8;
      const sz = p.size * (1 + k * 3);
      p.s.scale.set(sz, sz, 1);
      p.s.material.opacity = 0.42 * (1 - k);
    }
    for (const p of this.sparks) {
      if (!p.s.visible) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      p.v.y -= 18 * dt;
      p.s.position.addScaledVector(p.v, dt);
      if (p.s.position.y < 0.05) { p.s.position.y = 0.05; p.v.y *= -0.4; }
    }
  }

  /* --------------------------------------------------------------- kamera */
  placeCam(k, aspect, dt) {
    const g = this.game;
    const cam = this.cams[k], st = this.camState[k];
    const vi = this.viewers[k];
    if (vi == null) return this.tvCam(cam, aspect, dt, st);
    const c = g.cars[vi], car = c.car;
    const v = Math.max(0, car.vx);
    // geri sayımda arabanın önünden arkasına süzülen giriş
    const intro = g.phase === 'countdown' ? Math.max(0, 1 - g.time / 3.0) : 0;
    const want = car.h + Math.PI * intro * intro * 0.9;
    if (st.h == null) st.h = want;
    st.h += angDiff(st.h, want) * Math.min(1, dt * (intro > 0 ? 20 : 5.5));
    const dist = 6.3 + v * 0.035 + intro * 4, hgt = 2.25 + v * 0.008 + intro * 1.5;
    const fx = Math.cos(st.h), fz = Math.sin(st.h);
    const tx = car.x - fx * dist, tz = car.z - fz * dist;
    if (!st.init) { st.pos.set(tx, hgt, tz); st.init = true; }
    st.pos.x += (tx - st.pos.x) * Math.min(1, dt * 12);
    st.pos.z += (tz - st.pos.z) * Math.min(1, dt * 12);
    st.pos.y += (hgt - st.pos.y) * Math.min(1, dt * 6);
    st.shake = Math.max(0, st.shake - dt * 2.5);
    const sh = st.shake * 0.25 + (c.nitroOn ? 0.035 : 0);
    cam.position.set(st.pos.x + (Math.random() - 0.5) * sh, st.pos.y + (Math.random() - 0.5) * sh, st.pos.z + (Math.random() - 0.5) * sh);
    cam.lookAt(car.x + Math.cos(car.h) * 7, 1.15, car.z + Math.sin(car.h) * 7);
    const fov = 60 + Math.min(16, v * 0.22) + (c.nitroOn ? 7 : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 4);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }

  /**
   * 3 oyunculu ekranda boş bölme: lideri yüksekten izleyen yayın kamerası (liderin 30 m arkası + yana 18 m, 32 m).
   * Araya bina girerse (kullanıcı: "binanın içinden geçerken arabaları göremiyoruz", 2026-12-10) aynı uzaklıkta
   * başka bir açıya ya da daha yükseğe yumuşakça kaçar; asıl açı 1 sn açık kalınca geri döner (camclear.js).
   */
  tvCam(cam, aspect, dt, st) {
    const g = this.game;
    const lead = g.order[0];
    const c = g.cars[lead].car;
    const boxes = this.world.boxes || [];
    if (!st.tv) st.tv = { lead, x: c.x, z: c.z, offX: 0, offZ: 0, base: null, dA: 0, y: 32, tdA: 0, ty: 32, t: 0, baseT: 0, blocked: 0, frames: 0 };
    const tv = st.tv;
    // lider değişince kamera sıçramaz: eski noktadan yeni lidere ~1 sn'de kayar
    if (tv.lead !== lead) { tv.offX = tv.x - c.x; tv.offZ = tv.z - c.z; tv.lead = lead; }
    const k = Math.exp(-dt * 4);
    tv.offX *= k; tv.offZ *= k;
    tv.x = c.x + tv.offX; tv.z = c.z + tv.offZ;
    const ox = -Math.cos(c.h) * 30 + 18, oz = -Math.sin(c.h) * 30 + 18;
    const want = Math.atan2(oz, ox), r = Math.hypot(ox, oz);
    if (tv.base == null) tv.base = want;
    tv.base += angDiff(tv.base, want) * Math.min(1, dt * 2.5);
    const target = [tv.x, 1, tv.z];
    tv.t -= dt;
    if (tv.t <= 0 && boxes.length) {
      tv.t = 0.2;
      const near = boxesNear(boxes, tv.x, tv.z, r + 60);
      const ahead = [tv.x + (c.vx * Math.cos(c.h) - c.vy * Math.sin(c.h)) * 0.8, 1, tv.z + (c.vx * Math.sin(c.h) + c.vy * Math.cos(c.h)) * 0.8];
      const pick = pickTvSpot(target, tv.base, r, { dA: tv.tdA, y: tv.ty }, near, tv.baseT > 1, ahead);
      tv.baseT = pick.baseOpen ? tv.baseT + 0.2 : 0;
      tv.tdA = pick.dA; tv.ty = pick.y;
      tv.near = near;
    }
    const m = Math.min(1, dt * 1.8);
    tv.dA += angDiff(tv.dA, tv.tdA) * m;
    tv.y += (tv.ty - tv.y) * m;
    const a = tv.base + tv.dA;
    cam.position.set(tv.x + Math.cos(a) * r, tv.y, tv.z + Math.sin(a) * r);
    cam.lookAt(tv.x, 0, tv.z);
    // ölçüm (Playwright): görüşün kapalı olduğu kare oranı
    tv.frames++;
    if (tv.near && !clearView(target, [cam.position.x, cam.position.y, cam.position.z], tv.near, 0)) tv.blocked++;
    cam.fov = 50; cam.aspect = aspect; cam.updateProjectionMatrix();
  }

  /* --------------------------------------------------------------- çizim */
  render(dt) {
    this.time += dt;
    const g = this.game;
    if (dt > 0) {
      this.ft = this.ft * 0.95 + dt * 0.05;
      // iPad yavaşsa çözünürlüğü düşür
      if (this.time > 3 && this.ft > 1 / 38 && this.pr > 1) { this.pr = Math.max(1, this.pr - 0.25); this.renderer.setPixelRatio(this.pr); this.resize(); this.time = 1.5; }
    }
    g.cars.forEach((c, i) => {
      const o = this.cars[i];
      o.m.update(c.car, { brake: c.brakeOn, nitro: c.nitroOn, pad: c.padT > 0, dt });
      o.label.position.set(c.car.x, 2.5, c.car.z);
    });
    g.pickups.forEach((p, i) => {
      const o = this.pickupObjs[i];
      o.g.visible = p.active;
      o.box.rotation.set(this.time * 1.3, this.time * 1.9, 0);
      o.box.position.y = 1.1 + Math.sin(this.time * 3 + i) * 0.18;
    });
    this.padTex.offset.x = -(this.time * 1.5) % 1;
    for (const L of this.lines) this.updateLine(L);
    this.updateParticles(dt);
    this.world.update(this.time);

    const R = this.renderer, W = this.w, H = this.h;
    const rects = this.viewRects();
    const multi = rects.length > 1;
    R.setScissorTest(multi);
    rects.forEach((r, k) => {
      const x = Math.round(r.x * W), w = Math.round(r.w * W), h = Math.round(r.h * H);
      const y = Math.round(H - (r.y + r.h) * H);
      R.setViewport(x, y, w, h);
      if (multi) R.setScissor(x, y, w, h);
      this.placeCam(k, w / Math.max(1, h), dt);
      R.render(this.scene, this.cams[k]);
    });
    R.setScissorTest(false);
  }
}
