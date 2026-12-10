// Gece Şehir haritasının mekânı (sadece görüntü). Pist çevresine:
// ıslak asfalt yol + şerit çizgileri, kaldırım, neon şeritli beton bariyerler, sokak lambaları ve ışık havuzları,
// pencereleri yanan gökdelenler (tek birleşik geometri), özgün Türkçe neon tabelalar (tek atlas),
// güneyde deniz, karşı kıyı ışıkları ve uzakta asma köprü, yıldızlı gece göğü.
// Çizim çağrısı az tutulur (iPad, 4'e bölünmüş ekran).
import * as THREE from '../../vendor/three.module.min.js';
import { mulberry32 } from '../golf/rng.js';

const SIDEWALK = 4.5;

function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}

export function softTexture() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
}

/** Pist boyunca şerit (ribbon) geometrisi: lat0..lat1 arası, y yüksekliğinde. v = metre / vLen */
export function ribbon(track, lat0, lat1, y, { step = 2, vLen = 12, y1 = null, vertical = false } = {}) {
  const N = Math.ceil(track.n / step);
  const pos = [], uv = [], idx = [];
  for (let k = 0; k <= N; k++) {
    const i = (k * step) % track.n;
    const s = k * step * track.ds;
    const x = track.x[i], z = track.z[i], nx = -track.tz[i], nz = track.tx[i];
    if (vertical) {
      pos.push(x + nx * lat0, y, z + nz * lat0, x + nx * lat0, y1, z + nz * lat0);
    } else {
      pos.push(x + nx * lat0, y, z + nz * lat0, x + nx * lat1, y1 == null ? y : y1, z + nz * lat1);
    }
    uv.push(0, s / vLen, 1, s / vLen);
    if (k < N) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } // yukarı bakan yüz
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export class NightCity {
  constructor(scene, track, renderer, { quality = 1 } = {}) {
    this.scene = scene;
    this.track = track;
    this.rng = mulberry32(20261210);
    this.anim = [];
    this.soft = softTexture();
    this.buildSky();
    this.buildEnv(renderer);
    this.buildGround();
    this.buildRoad();
    this.buildWalls();
    this.buildLamps();
    this.buildBuildings(quality);
    this.buildSea();
    this.buildStart();
  }

  /* ---------------------------------------------------------- gökyüzü ve ışık */
  buildSky() {
    const S = this.scene;
    S.background = new THREE.Color('#070b1d');
    S.fog = new THREE.FogExp2('#0d1230', 0.0026);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 24, 12),
      new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false, depthWrite: false,
        map: canvasTex(8, 256, (g, w, h) => {
          const gr = g.createLinearGradient(0, 0, 0, h);
          gr.addColorStop(0, '#020412'); gr.addColorStop(0.42, '#0b1238'); gr.addColorStop(0.5, '#3b1d5e'); gr.addColorStop(0.53, '#7a2e5c'); gr.addColorStop(0.6, '#0a0d1c'); gr.addColorStop(1, '#05060c');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
        }) }));
    S.add(sky);
    // yıldızlar
    const n = 700, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = this.rng() * Math.PI * 2, e = 0.08 + this.rng() * 1.3;
      p[i * 3] = Math.cos(a) * Math.cos(e) * 1300; p[i * 3 + 1] = Math.sin(e) * 1300; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 1300;
    }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(p, 3));
    S.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#dbeafe', size: 2, sizeAttenuation: false, fog: false })));
    // ay
    const moon = new THREE.Mesh(new THREE.CircleGeometry(38, 32), new THREE.MeshBasicMaterial({ color: '#f1f5ff', fog: false }));
    moon.position.set(-500, 520, -1050); moon.lookAt(0, 0, 0);
    S.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.soft, color: '#94a3ff', transparent: true, opacity: 0.35, fog: false, depthWrite: false }));
    halo.scale.set(300, 300, 1); halo.position.copy(moon.position);
    S.add(halo);
    S.add(new THREE.HemisphereLight('#6d80dc', '#2a1a28', 1.15));
    const dl = new THREE.DirectionalLight('#a5b8ff', 0.55);
    dl.position.set(-300, 400, -500);
    S.add(dl);
  }

  /** Islak yol ve araba boyası için neon ışıklı ortam yansıması (bir kez üretilir) */
  buildEnv(renderer) {
    const es = new THREE.Scene();
    es.background = new THREE.Color('#090c1f');
    const colors = ['#ff2d95', '#22d3ee', '#fbbf24', '#a855f7', '#fb7185', '#38bdf8', '#fde68a'];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(2 + this.rng() * 5, 1 + this.rng() * 3, 0.5), new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
      m.position.set(Math.cos(a) * 20, 1 + this.rng() * 6, Math.sin(a) * 20);
      m.lookAt(0, m.position.y, 0);
      es.add(m);
    }
    const top = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: '#1e2a5a', side: THREE.DoubleSide }));
    top.rotation.x = Math.PI / 2; top.position.y = 18;
    es.add(top);
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(es, 0.04).texture;
    pm.dispose();
    this.scene.environment = this.env;
  }

  buildGround() {
    const tex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#1b1d24'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) { const v = 22 + Math.random() * 20; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
    }, { repeat: true });
    tex.repeat.set(120, 120);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.1, envMapIntensity: 0.4 }));
    m.rotation.x = -Math.PI / 2; m.position.set(0, -0.05, 400);
    this.scene.add(m);
  }

  /* --------------------------------------------------------------- yol */
  buildRoad() {
    const T = this.track;
    // asfalt: koyu, ince taneli; kenar çizgileri beyaz, şerit çizgileri kesikli
    const tex = canvasTex(256, 512, (g, w, h) => {
      g.fillStyle = '#23252c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) { const v = 26 + Math.random() * 26; g.fillStyle = `rgba(${v},${v},${v + 6},.9)`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      // ıslak lekeler
      for (let i = 0; i < 14; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 20 + Math.random() * 50;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(10,12,20,.5)'); gr.addColorStop(1, 'rgba(10,12,20,0)');
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
      g.fillStyle = '#e5e7eb';
      g.fillRect(6, 0, 5, h); g.fillRect(w - 11, 0, 5, h);
      g.fillStyle = 'rgba(229,231,235,.85)';
      for (const f of [0.25, 0.5, 0.75]) { g.fillRect(f * w - 2, 0, 4, h * 0.3); g.fillRect(f * w - 2, h * 0.5, 4, h * 0.3); }
    }, { repeat: true });
    const rough = canvasTex(128, 256, (g, w, h) => {
      g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 30; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(20,20,20,.9)'); gr.addColorStop(1, 'rgba(20,20,20,0)');
        g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }, { repeat: true, srgb: false });
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughnessMap: rough, roughness: 0.55, metalness: 0.15, envMapIntensity: 1.1 });
    const road = new THREE.Mesh(ribbon(T, -T.half, T.half, 0.0, { step: 2, vLen: 24 }), mat);
    this.scene.add(road);
    // kaldırım
    const sw = canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = '#4b4f5a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#3a3d46'; g.lineWidth = 3;
      for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(0, i * 32); g.lineTo(w, i * 32); g.stroke(); }
      g.beginPath(); g.moveTo(64, 0); g.lineTo(64, h); g.stroke();
    }, { repeat: true });
    const swMat = new THREE.MeshStandardMaterial({ map: sw, roughness: 0.7, envMapIntensity: 0.5 });
    for (const sg of [1, -1]) {
      const a = sg * (T.half + 0.6), b = sg * (T.half + 0.6 + SIDEWALK);
      this.scene.add(new THREE.Mesh(ribbon(T, sg > 0 ? a : b, sg > 0 ? b : a, 0.15, { step: 2, vLen: 4 }), swMat));
    }
  }

  /** Beton bariyer + üstünde neon şerit (sırayla camgöbeği / pembe) */
  buildWalls() {
    const T = this.track;
    const wallTex = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = '#9ca3af'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 600; i++) { const v = 130 + Math.random() * 50; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
      g.fillStyle = '#6b7280'; g.fillRect(0, h - 3, w, 3);
      g.fillStyle = '#f1f5f9'; g.fillRect(0, h * 0.35, w, h * 0.08); // yansıtıcı bant
    }, { repeat: true });
    const wallMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.8, side: THREE.DoubleSide, envMapIntensity: 0.4 });
    const neonTex = canvasTex(16, 256, (g, w, h) => {
      g.fillStyle = '#22d3ee'; g.fillRect(0, 0, w, h / 2);
      g.fillStyle = '#ff2d95'; g.fillRect(0, h / 2, w, h / 2);
    }, { repeat: true });
    const neonMat = new THREE.MeshBasicMaterial({ map: neonTex, side: THREE.DoubleSide });
    for (const sg of [1, -1]) {
      const lat = sg * (T.half + 0.35);
      const g = ribbon(T, lat, lat, 0, { step: 2, vLen: 6, y1: 0.95, vertical: true });
      this.scene.add(new THREE.Mesh(g, wallMat));
      const top = ribbon(T, lat - sg * 0.22, lat + sg * 0.22, 0.97, { step: 2, vLen: 40 });
      this.scene.add(new THREE.Mesh(top, neonMat));
    }
  }

  /* ----------------------------------------------------------- lambalar */
  buildLamps() {
    const T = this.track;
    const spots = [];
    let side = 1;
    for (let s = 6; s < T.length - 4; s += 34) {
      side = -side;
      const p = T.point(s, side * (T.half + 1.6));
      spots.push({ x: p.x, z: p.z, side, tx: p.tx, tz: p.tz });
    }
    const n = spots.length;
    const poleGeo = new THREE.CylinderGeometry(0.12, 0.18, 9, 6); poleGeo.translate(0, 4.5, 0);
    const armGeo = new THREE.BoxGeometry(0.12, 0.12, 3.2); armGeo.translate(0, 9, -1.6);
    const headGeo = new THREE.BoxGeometry(0.7, 0.18, 1.0); headGeo.translate(0, 8.9, -3.0);
    const darkMat = new THREE.MeshStandardMaterial({ color: '#2b2f3a', roughness: 0.5, metalness: 0.6 });
    const poles = new THREE.InstancedMesh(poleGeo, darkMat, n);
    const arms = new THREE.InstancedMesh(armGeo, darkMat, n);
    const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshBasicMaterial({ color: '#ffe8b0' }), n);
    const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: '#ffb661', map: this.soft, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending }), n);
    const glows = [];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
    spots.forEach((sp, i) => {
      // kol yola doğru (−z yerel = yol tarafı)
      e.set(0, Math.atan2(-sp.side * sp.tz, sp.side * sp.tx), 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(sp.x, 0.15, sp.z), q, one);
      poles.setMatrixAt(i, m); arms.setMatrixAt(i, m); heads.setMatrixAt(i, m);
      const hx = sp.x - (-sp.tz) * sp.side * 3.0, hz = sp.z - sp.tx * sp.side * 3.0;
      e.set(-Math.PI / 2, 0, 0); q.setFromEuler(e);
      m.compose(new THREE.Vector3(hx, 0.04, hz), q, new THREE.Vector3(15, 15, 1));
      pools.setMatrixAt(i, m);
      glows.push([hx, 8.7, hz]);
    });
    for (const im of [poles, arms, heads, pools]) { im.instanceMatrix.needsUpdate = true; this.scene.add(im); }
    // lamba parıltısı (nokta sprite'ları, tek çağrı)
    const gp = new Float32Array(glows.flat());
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(gp, 3));
    this.scene.add(new THREE.Points(gg, new THREE.PointsMaterial({ color: '#ffd27a', map: this.soft, size: 7, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending })));
  }

  /* --------------------------------------------------------- binalar */
  windowsTexture() {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#0c0f18'; g.fillRect(0, 0, w, h);
      const cols = 16, rows = 16, cw = w / cols, rh = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const on = Math.random() < 0.42;
          const warm = Math.random() < 0.7;
          const v = 0.55 + Math.random() * 0.45;
          g.fillStyle = on ? (warm ? `rgba(255,${190 + Math.random() * 40 | 0},${110 + Math.random() * 60 | 0},${v})` : `rgba(${150 + Math.random() * 40 | 0},${210 + Math.random() * 40 | 0},255,${v})`) : `rgba(30,38,58,1)`;
          g.fillRect(c * cw + cw * 0.18, r * rh + rh * 0.2, cw * 0.64, rh * 0.56);
        }
      }
    }, { repeat: true });
  }

  buildBuildings(quality) {
    const T = this.track;
    const R = this.rng;
    const boxes = [];
    const clear = (x, z, pad) => {
      const p = T.project(x, z);
      return Math.abs(p.lat) > T.half + 0.6 + SIDEWALK + pad;
    };
    const fits = (cx, cz, w, d, rot) => {
      const c = Math.cos(rot), s = Math.sin(rot);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0], [0, 0]]) {
        const lx = a * w / 2, lz = b * d / 2;
        if (!clear(cx + lx * c - lz * s, cz + lx * s + lz * c, 1)) return false;
      }
      return true;
    };
    const seaZ = -22; // bunun güneyi deniz
    for (let s = 0; s < T.length; s += 18 + R() * 14) {
      for (const sg of [-1, 1]) {
        const w = 14 + R() * 16, d = 14 + R() * 18;
        const h = R() < 0.18 ? 70 + R() * 90 : 16 + R() * 50;
        const lat = sg * (T.half + 0.6 + SIDEWALK + 1 + d / 2 + R() * 4);
        const p = T.point(s, lat);
        if (p.z - d < seaZ) continue;
        const rot = Math.atan2(p.tz, p.tx);
        if (!fits(p.x, p.z, w, d, rot)) continue;
        if (boxes.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < (Math.max(b.w, b.d) + Math.max(w, d)) * 0.45)) continue;
        boxes.push({ x: p.x, z: p.z, w, d, h, rot, face: sg, s });
      }
    }
    // uzak silüet (şehrin geri kalanı)
    for (let i = 0; i < 70 * quality; i++) {
      const a = R() * Math.PI * 2, r = 480 + R() * 420;
      const x = Math.cos(a) * r, z = 140 + Math.sin(a) * r;
      if (z < seaZ - 40) continue;
      boxes.push({ x, z, w: 30 + R() * 40, d: 30 + R() * 40, h: 40 + R() * 160, rot: R() * Math.PI, face: 0, far: true });
    }
    this.boxes = boxes;
    // tek birleşik geometri: yan yüzler (pencere dokusu, dünya ölçüsünde UV), çatılar ayrı
    const pos = [], uv = [], col = [], idx = [];
    const rpos = [], ridx = [];
    const tint = ['#1c2333', '#242a3d', '#1a1f2b', '#2a2338', '#202b31', '#2d2f3a'].map((c) => new THREE.Color(c));
    for (const b of boxes) {
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const corner = (a, d) => [b.x + a * b.w / 2 * c - d * b.d / 2 * s, b.z + a * b.w / 2 * s + d * b.d / 2 * c];
      const C = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
      const tc = tint[(R() * tint.length) | 0];
      const u0 = R(), v0 = R();
      for (let k = 0; k < 4; k++) {
        const A = C[k], B = C[(k + 1) % 4];
        const len = Math.hypot(B[0] - A[0], B[1] - A[1]);
        const base = pos.length / 3;
        pos.push(A[0], 0, A[1], B[0], 0, B[1], B[0], b.h, B[1], A[0], b.h, A[1]);
        const uw = len / 56, vh = b.h / 56;
        uv.push(u0, v0, u0 + uw, v0, u0 + uw, v0 + vh, u0, v0 + vh);
        for (let q = 0; q < 4; q++) col.push(tc.r, tc.g, tc.b);
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
      const rb = rpos.length / 3;
      for (const P of C) rpos.push(P[0], b.h, P[1]);
      ridx.push(rb, rb + 2, rb + 1, rb, rb + 3, rb + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const win = this.windowsTexture();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: win, emissiveMap: win, emissive: '#ffffff', emissiveIntensity: 1.25, roughness: 0.35, metalness: 0.4, side: THREE.DoubleSide, envMapIntensity: 0.8 });
    this.scene.add(new THREE.Mesh(g, mat));
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.Float32BufferAttribute(rpos, 3));
    rg.setIndex(ridx); rg.computeVertexNormals();
    this.scene.add(new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ color: '#141824', roughness: 0.9, side: THREE.DoubleSide })));
    // yüksek binalarda kırmızı uçak ışıkları (yanıp söner)
    const tall = boxes.filter((b) => b.h > 70);
    const ap = new Float32Array(tall.length * 3);
    tall.forEach((b, i) => { ap[i * 3] = b.x; ap[i * 3 + 1] = b.h + 1.5; ap[i * 3 + 2] = b.z; });
    const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
    const aMat = new THREE.PointsMaterial({ color: '#ff3030', map: this.soft, size: 9, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    this.scene.add(new THREE.Points(ag, aMat));
    this.anim.push((t) => { aMat.opacity = Math.sin(t * 3) > 0.2 ? 1 : 0.15; });
    this.buildSigns(boxes.filter((b) => !b.far && b.face));
  }

  /** Özgün Türkçe neon tabelalar — tek doku atlası, tek çizim çağrısı */
  buildSigns(boxes) {
    const words = [
      ['GECE', '#ff2d95'], ['ÇAY EVİ', '#fbbf24'], ['DÖNER 24', '#f97316'], ['SİNEMA', '#a855f7'], ['OTEL YILDIZ', '#22d3ee'],
      ['ECZANE', '#4ade80'], ['SİMİT', '#fde047'], ['KARAKÖY', '#38bdf8'], ['BALIK', '#2dd4bf'], ['SALLA SPOR', '#c6f432'],
      ['KONSER', '#f472b6'], ['BOĞAZ', '#60a5fa'], ['LOKANTA', '#fb7185'], ['PLAK', '#e879f9'], ['OTOPARK', '#93c5fd'], ['KUAFÖR', '#f0abfc'],
    ];
    const rows = words.length;
    const W = 512, H = 64 * rows;
    const tex = canvasTex(W, H, (g) => {
      g.textAlign = 'center'; g.textBaseline = 'middle';
      words.forEach(([t, c], i) => {
        const y = i * 64 + 32;
        g.fillStyle = 'rgba(8,10,20,.85)'; g.fillRect(8, i * 64 + 6, W - 16, 52);
        g.strokeStyle = c; g.lineWidth = 3; g.shadowColor = c; g.shadowBlur = 14; g.strokeRect(10, i * 64 + 8, W - 20, 48);
        g.font = '900 38px system-ui, sans-serif';
        g.fillStyle = '#fff'; g.shadowBlur = 18; g.fillText(t, W / 2, y + 2);
        g.fillStyle = c; g.shadowBlur = 6; g.fillText(t, W / 2, y + 2);
      });
    });
    const pos = [], uv = [], idx = [];
    const R = this.rng;
    let k = 0;
    for (const b of boxes) {
      if (R() > 0.55) continue;
      const wi = (R() * rows) | 0;
      const sw = Math.min(b.w * 0.8, 9 + R() * 5), sh = sw / 8 * 1.1;
      const y = 5 + R() * Math.min(14, b.h - 8);
      // yola bakan yüz: binanın yerel −face*z yüzü
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const nz = -b.face; // yerel z ekseninde yola doğru
      const fx = b.x - nz * 0 * c - (nz * (b.d / 2 + 0.15)) * s, fz = b.z + (nz * (b.d / 2 + 0.15)) * c;
      const tx = c, tz = s; // yüz boyunca
      const base = pos.length / 3;
      const dir = nz > 0 ? 1 : -1;
      const ax = tx * sw / 2 * dir, az = tz * sw / 2 * dir;
      pos.push(fx - ax, y, fz - az, fx + ax, y, fz + az, fx + ax, y + sh, fz + az, fx - ax, y + sh, fz - az);
      const v0 = 1 - (wi + 1) / rows, v1 = 1 - wi / rows;
      uv.push(0, v0, 1, v0, 1, v1, 0, v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      k++;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, transparent: true, fog: true });
    this.scene.add(new THREE.Mesh(g, mat));
    this.signCount = k;
    this.anim.push((t) => { mat.opacity = 0.88 + 0.12 * Math.sin(t * 13) * Math.sin(t * 2.1); });
  }

  /* ------------------------------------------------------ deniz ve köprü */
  buildSea() {
    const S = this.scene;
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1100),
      new THREE.MeshStandardMaterial({ color: '#06122a', roughness: 0.12, metalness: 0.6, envMapIntensity: 1.4 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -1.2, -600);
    S.add(sea);
    // rıhtım
    const quay = new THREE.Mesh(new THREE.BoxGeometry(3000, 1.3, 2), new THREE.MeshStandardMaterial({ color: '#3f4350', roughness: 0.8 }));
    quay.position.set(0, -0.6, -50);
    S.add(quay);
    // karşı kıyı ışıkları ve sudaki yansıma çizgileri
    const n = 900, p = new Float32Array(n * 3), c = new Float32Array(n * 3);
    const cols = [new THREE.Color('#ffd28a'), new THREE.Color('#fff1d6'), new THREE.Color('#9fd6ff'), new THREE.Color('#ff9ad5')];
    for (let i = 0; i < n; i++) {
      const x = -1300 + this.rng() * 2600, z = -1000 - this.rng() * 120, y = this.rng() < 0.7 ? this.rng() * 18 : this.rng() * 60;
      p.set([x, y, z], i * 3);
      const cc = cols[(this.rng() * cols.length) | 0]; c.set([cc.r, cc.g, cc.b], i * 3);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    S.add(new THREE.Points(g, new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, fog: false })));
    const refl = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ color: '#ffcf8a', map: this.soft, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), 60);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    for (let i = 0; i < 60; i++) {
      m.compose(new THREE.Vector3(-1200 + this.rng() * 2400, -1.1, -700 - this.rng() * 250), q, new THREE.Vector3(8 + this.rng() * 10, 200 + this.rng() * 200, 1));
      refl.setMatrixAt(i, m);
    }
    S.add(refl);
    // asma köprü (uzakta, ışıklı)
    const towerMat = new THREE.MeshStandardMaterial({ color: '#2b3448', roughness: 0.6, emissive: '#0b1a33' });
    const bz = -720, x0 = -650, x1 = 450;
    for (const x of [x0, x1]) {
      for (const dz of [-9, 9]) {
        const t = new THREE.Mesh(new THREE.BoxGeometry(6, 150, 4), towerMat);
        t.position.set(x, 75, bz + dz); S.add(t);
      }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(6, 5, 22), towerMat); beam.position.set(x, 140, bz); S.add(beam);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2200, 3, 24), towerMat); deck.position.set((x0 + x1) / 2, 45, bz); S.add(deck);
    const bulbs = [];
    const cable = (xa, xb, sag, ya, yb) => {
      for (let i = 0; i <= 60; i++) {
        const t = i / 60, x = xa + (xb - xa) * t;
        const y = ya + (yb - ya) * t - sag * 4 * t * (1 - t);
        for (const dz of [-9, 9]) bulbs.push(x, y, bz + dz);
      }
    };
    cable(x0, x1, 92, 148, 148);
    cable(x0 - 400, x0, 0, 48, 148);
    cable(x1, x1 + 400, 0, 148, 48);
    for (let x = x0 - 700; x < x1 + 700; x += 12) bulbs.push(x, 47.5, bz - 12, x, 47.5, bz + 12);
    const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bulbs, 3));
    const bMat = new THREE.PointsMaterial({ color: '#a5f3fc', size: 2.5, sizeAttenuation: false, fog: false });
    S.add(new THREE.Points(bg, bMat));
    this.anim.push((t) => { bMat.color.setHSL((0.5 + 0.12 * Math.sin(t * 0.3)) % 1, 0.8, 0.75); });
  }

  /* ------------------------------------------------ başlangıç çizgisi */
  buildStart() {
    const T = this.track;
    const S = this.scene;
    const tex = canvasTex(128, 32, (g) => { for (let i = 0; i < 16; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f8fafc'; g.fillRect(i * 8, j * 8, 8, 8); } });
    const p = T.point(0, 0);
    const line = new THREE.Mesh(new THREE.PlaneGeometry(T.width, 2.4), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5 }));
    line.rotation.x = -Math.PI / 2;
    line.rotation.z = -Math.atan2(p.tz, p.tx) + Math.PI / 2;
    line.position.set(p.x, 0.02, p.z);
    S.add(line);
    // takı (gantry): iki ayak, kiriş ve ışıklı pano
    const g = new THREE.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -Math.atan2(p.tz, p.tx);
    const mat = new THREE.MeshStandardMaterial({ color: '#1f2937', metalness: 0.7, roughness: 0.4 });
    for (const z of [-(T.half + 1.2), T.half + 1.2]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.8, 8, 0.8), mat); leg.position.set(0, 4, z); g.add(leg);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1.6, T.width + 3.2), mat); beam.position.set(0, 7.6, 0); g.add(beam);
    const sign = canvasTex(1024, 128, (c, w, h) => {
      c.fillStyle = '#050816'; c.fillRect(0, 0, w, h);
      c.font = '900 84px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.shadowColor = '#22d3ee'; c.shadowBlur = 24; c.fillStyle = '#e0f2fe'; c.fillText('SALLA SPOR GRAND PRİX', w / 2, h / 2 + 4);
    });
    for (const dx of [-0.52, 0.52]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(T.width + 2, 1.4), new THREE.MeshBasicMaterial({ map: sign }));
      pane.position.set(dx, 7.6, 0);
      pane.rotation.y = dx < 0 ? -Math.PI / 2 : Math.PI / 2;
      g.add(pane);
    }
    S.add(g);
  }

  update(t) { for (const f of this.anim) f(t); }
}
