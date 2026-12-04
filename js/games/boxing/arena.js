// Boks salonu (sadece görüntü): gece maçı. Karanlık salon, parlak ring, ışık iskelesi ve huzmeler,
// basamaklı tribünlerde seyirci (instanced, isabetlerde kollarını kaldırıp zıplar), dev ekran, flaşlar.
import * as THREE from '../../vendor/three.module.min.js';

export const RING = 5.8;   // ring içi kenar
const HALF = RING / 2;
const PLAT = 0.9;          // ring platform yüksekliği (zemin y = -PLAT, ring tabanı y = 0)

function canvasTex(w, h, draw, { repeat = null, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0, ...o });

/** Basit geometri birleştirme (aynı öznitelikler: position, normal, uv) */
function merge(parts) {
  const geos = parts.map(({ geo, m }) => { const g = (geo.index ? geo.toNonIndexed() : geo.clone()); if (m) g.applyMatrix4(m); return g; });
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const arrs = geos.map((g) => g.attributes[name].array);
    const total = arrs.reduce((a, b) => a + b.length, 0);
    const buf = new Float32Array(total);
    let o = 0;
    for (const a of arrs) { buf.set(a, o); o += a.length; }
    out.setAttribute(name, new THREE.BufferAttribute(buf, name === 'uv' ? 2 : 3));
  }
  for (const g of geos) g.dispose();
  return out;
}
const M = (x, y, z, rx = 0, ry = 0, rz = 0, s = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s));

/* ------------------------------------------------------------------ dokular */

function canvasFloorTex() {
  return canvasTex(1024, 1024, (g, W, H) => {
    // kanvas zemin: lacivert, ince dokuma
    g.fillStyle = '#1d3f8f'; g.fillRect(0, 0, W, H);
    for (let y = 0; y < H; y += 4) { g.fillStyle = `rgba(255,255,255,${0.018 + (y % 8 ? 0 : 0.012)})`; g.fillRect(0, y, W, 1); }
    for (let x = 0; x < W; x += 4) { g.fillStyle = 'rgba(0,0,0,0.03)'; g.fillRect(x, 0, 1, H); }
    // köşe üçgenleri (kırmızı / mavi köşe)
    const tri = (cx, cy, dx, dy, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + dx * 150, cy); g.lineTo(cx, cy + dy * 150); g.closePath(); g.fill(); };
    tri(0, 0, 1, 1, 'rgba(220,38,38,0.55)'); tri(W, H, -1, -1, 'rgba(37,99,235,0.6)');
    tri(W, 0, -1, 1, 'rgba(255,255,255,0.18)'); tri(0, H, 1, -1, 'rgba(255,255,255,0.18)');
    // orta logo
    g.save(); g.translate(W / 2, H / 2);
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 10;
    g.beginPath(); g.arc(0, 0, 250, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 230, 0, Math.PI * 2); g.stroke();
    g.font = '900 150px system-ui, -apple-system, Segoe UI, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(255,255,255,0.30)'; g.fillText('ITU', 0, -40);
    g.fillStyle = 'rgba(198,244,50,0.5)'; g.fillText('WII', 0, 95);
    g.restore();
    // kenar yazıları
    g.font = '800 40px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,0.22)'; g.textAlign = 'center';
    for (let k = 0; k < 4; k++) { g.save(); g.translate(W / 2, H / 2); g.rotate(k * Math.PI / 2); g.fillText('SALLA SPOR · BOKS', 0, H / 2 - 70); g.restore(); }
    // yıpranma
    for (let i = 0; i < 70; i++) {
      const r = 20 + Math.random() * 80;
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, r);
      gr.addColorStop(0, 'rgba(0,0,0,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.save(); g.translate(W * (0.2 + Math.random() * 0.6), H * (0.2 + Math.random() * 0.6)); g.fillStyle = gr; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore();
    }
  });
}

function skirtTex() {
  return canvasTex(1024, 128, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#0b1020'); gr.addColorStop(1, '#05070d');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c6f432'; g.fillRect(0, 6, W, 4); g.fillRect(0, H - 10, W, 4);
    g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.shadowColor = '#c6f432'; g.shadowBlur = 18;
    g.fillStyle = '#e8ffb0'; g.fillText('ITU WII  ·  BOKS GECESİ', W / 2, H / 2 + 2);
  });
}

function padTex(color, label) {
  return canvasTex(128, 512, (g, W, H) => {
    g.fillStyle = color; g.fillRect(0, 0, W, H);
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.save(); g.translate(W / 2, H / 2); g.rotate(-Math.PI / 2);
    g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = color === '#f8fafc' ? '#0f172a' : '#ffffff'; g.fillText(label, 0, 4);
    g.restore();
  });
}

function screenTex(names) {
  return canvasTex(1024, 512, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, '#0b1a3a'); gr.addColorStop(1, '#02050c');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c6f432'; g.font = '900 64px system-ui, sans-serif'; g.textAlign = 'center';
    g.fillText('ITU WII BOKS', W / 2, 92);
    g.font = '900 84px system-ui, sans-serif';
    const [a, b] = names;
    g.fillStyle = '#60a5fa'; g.fillText(a.slice(0, 12), W / 2, 230);
    g.fillStyle = '#ffffff'; g.font = '900 54px system-ui, sans-serif'; g.fillText('VS', W / 2, 315);
    g.fillStyle = '#f87171'; g.font = '900 84px system-ui, sans-serif'; g.fillText(b.slice(0, 12), W / 2, 410);
    // LED ızgarası
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
  });
}

function beamTexture() {
  return canvasTex(64, 256, (g, W, H) => {
    const gr = g.createLinearGradient(0, 0, 0, H);
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, W, H);
    const gx = g.createLinearGradient(0, 0, W, 0);
    gx.addColorStop(0, 'rgba(0,0,0,1)'); gx.addColorStop(0.5, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)');
    g.globalCompositeOperation = 'destination-out'; g.fillStyle = gx; g.fillRect(0, 0, W, H);
  });
}

function glowTex() {
  return canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  });
}

/* ------------------------------------------------------------------- salon */

/**
 * Sahneye salonu kurar. names: [boksör1, boksör2]. Döner: { update(dt, time, cheer), dispose() }
 */
export function buildArena(scene, { names = ['', ''] } = {}) {
  const disposables = [];
  const keep = (o) => { disposables.push(o); return o; };
  const add = (o) => { scene.add(o); return o; };

  scene.background = new THREE.Color('#04060b');
  scene.fog = new THREE.Fog('#04060b', 11, 34);

  /* ---- ışıklar ---- */
  add(new THREE.HemisphereLight('#8fa6d8', '#0a0710', 0.22));
  const key = new THREE.SpotLight('#fff3e0', 340, 24, 0.55, 0.55, 1.5);
  key.position.set(0.4, 10, 1.2);
  key.target.position.set(0, 0, 0);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 5; key.shadow.camera.far = 14;
  key.shadow.bias = -0.0003;
  add(key); add(key.target);
  // köşelerden yardımcı spotlar (gölgesiz): ring parlak, tribün karanlık
  for (const [x, z, c] of [[6, 6, '#bcd4ff'], [-6, -6, '#ffd2c2'], [-6, 6, '#ffffff'], [6, -6, '#ffffff']]) {
    const s = new THREE.SpotLight(c, 85, 20, 0.3, 0.6, 1.5);
    s.position.set(x, 8, z);
    s.target.position.set(0, 0.8, 0);
    add(s); add(s.target);
  }
  // tribünü hafifçe aydınlatan halka ışıklar
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4;
    const l = new THREE.PointLight(i % 2 ? '#3b5bdb' : '#7c3aed', 30, 16, 1.4);
    l.position.set(Math.sin(a) * 10, 5, Math.cos(a) * 10);
    add(l);
  }

  /* ---- salon zemini ---- */
  const floor = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(60, 60)), keep(std('#0a0c12', { roughness: 0.55, metalness: 0.2 }))));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -PLAT;
  floor.receiveShadow = true;

  /* ---- ring platformu ---- */
  const topTex = keep(canvasFloorTex());
  const sideM = keep(std('#0b1020'));
  const platform = add(new THREE.Mesh(keep(new THREE.BoxGeometry(RING + 0.9, PLAT, RING + 0.9)), [sideM, sideM, keep(std('#8ea2d0', { map: topTex, roughness: 0.85 })), sideM, sideM, sideM]));
  platform.position.y = -PLAT / 2;
  platform.receiveShadow = true;
  const skirtM = keep(new THREE.MeshStandardMaterial({ color: '#ffffff', map: keep(skirtTex()), emissive: '#ffffff', emissiveMap: null, emissiveIntensity: 0.0, roughness: 0.6 }));
  skirtM.emissiveMap = skirtM.map; skirtM.emissiveIntensity = 0.55;
  const skirtG = keep(new THREE.PlaneGeometry(RING + 0.9, PLAT - 0.06));
  for (let i = 0; i < 4; i++) {
    const p = add(new THREE.Mesh(skirtG, skirtM));
    const a = (i * Math.PI) / 2;
    p.position.set(Math.sin(a) * (HALF + 0.452), -PLAT / 2 - 0.01, Math.cos(a) * (HALF + 0.452));
    p.rotation.y = a;
  }
  // kanvas kenarındaki şerit (apron)
  const apronM = keep(std('#111827', { roughness: 0.9 }));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const ap = add(new THREE.Mesh(keep(new THREE.BoxGeometry(RING + 0.9, 0.03, 0.3)), apronM));
    ap.position.set(Math.sin(a) * (HALF + 0.3), 0.005, Math.cos(a) * (HALF + 0.3));
    ap.rotation.y = a;
    ap.receiveShadow = true;
  }

  /* ---- köşeler: direk + minderli yastık ---- */
  const corners = [[HALF, HALF, '#dc2626', 'ITU'], [-HALF, HALF, '#f8fafc', 'WII'], [-HALF, -HALF, '#2563eb', 'ITU'], [HALF, -HALF, '#f8fafc', 'WII']];
  const postM = keep(std('#cbd5e1', { metalness: 0.7, roughness: 0.3 }));
  const postG = keep(new THREE.CylinderGeometry(0.055, 0.055, 1.75, 12));
  const padG = keep(new THREE.BoxGeometry(0.24, 1.25, 0.24));
  const posts = [];
  for (const [x, z, col, lbl] of corners) {
    const post = add(new THREE.Mesh(postG, postM));
    post.position.set(x, 0.87, z); post.castShadow = true;
    const pm = keep(new THREE.MeshPhysicalMaterial({ color: '#ffffff', map: keep(padTex(col, lbl)), roughness: 0.45, clearcoat: 0.4 }));
    const pad = add(new THREE.Mesh(padG, pm));
    pad.position.set(x * 0.975, 0.9, z * 0.975);
    pad.rotation.y = Math.atan2(x, z) + Math.PI / 4;
    pad.castShadow = true;
    posts.push(new THREE.Vector3(x, 0, z));
  }

  /* ---- halatlar: 4 sıra, hafif sarkık, ayraçlarla ---- */
  const ropeCols = ['#dc2626', '#f8fafc', '#2563eb', '#f8fafc'];
  const ropeYs = [0.42, 0.78, 1.14, 1.5];
  ropeYs.forEach((y, k) => {
    const m = keep(new THREE.MeshPhysicalMaterial({ color: ropeCols[k], roughness: 0.4, clearcoat: 0.5 }));
    for (let i = 0; i < 4; i++) {
      const a = posts[i], b = posts[(i + 1) % 4];
      const mid = a.clone().lerp(b, 0.5);
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x * 0.985, y, a.z * 0.985), new THREE.Vector3(mid.x, y - 0.05, mid.z), new THREE.Vector3(b.x * 0.985, y, b.z * 0.985));
      const r = add(new THREE.Mesh(keep(new THREE.TubeGeometry(curve, 24, 0.024, 8)), m));
      r.castShadow = true;
    }
  });
  const strapM = keep(std('#e5e7eb', { roughness: 0.8 }));
  const strapG = keep(new THREE.BoxGeometry(0.07, ropeYs[3] - ropeYs[0] + 0.06, 0.02));
  for (let i = 0; i < 4; i++) {
    const a = posts[i], b = posts[(i + 1) % 4];
    for (const t of [1 / 3, 2 / 3]) {
      const s = add(new THREE.Mesh(strapG, strapM));
      const p = a.clone().lerp(b, t).multiplyScalar(0.985);
      s.position.set(p.x, (ropeYs[0] + ropeYs[3]) / 2 - 0.04, p.z);
      s.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) + Math.PI / 2;
    }
  }

  /* ---- ring merdiveni (iki köşede) ---- */
  const stepM = keep(std('#1f2937', { metalness: 0.4, roughness: 0.5 }));
  for (const sgn of [1, -1]) {
    for (let k = 0; k < 3; k++) {
      const st = add(new THREE.Mesh(keep(new THREE.BoxGeometry(0.7, 0.3, 0.35)), stepM));
      st.position.set(sgn * (HALF - 0.2), -PLAT + 0.15 + k * 0.3 - 0.0, sgn * (HALF + 0.45 + 0.35 * (2 - k) + 0.18));
      st.scale.y = (k + 1);
      st.position.y = -PLAT + 0.15 * (k + 1);
    }
  }

  /* ---- bariyer, hakem / basın masaları ---- */
  const barM = keep(std('#111827', { roughness: 0.6 }));
  const barTopM = keep(new THREE.MeshStandardMaterial({ color: '#c6f432', emissive: '#c6f432', emissiveIntensity: 0.6 }));
  const R2 = HALF + 2.2;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const w = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2 * R2, 0.9, 0.08)), barM));
    w.position.set(Math.sin(a) * R2, -PLAT + 0.45, Math.cos(a) * R2);
    w.rotation.y = a;
    const t = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2 * R2, 0.04, 0.1)), barTopM));
    t.position.set(Math.sin(a) * R2, -PLAT + 0.92, Math.cos(a) * R2);
    t.rotation.y = a;
  }
  const deskM = keep(std('#1e293b', { roughness: 0.5 }));
  const screenM = keep(new THREE.MeshBasicMaterial({ color: '#60a5fa' }));
  for (const [x, z, ry] of [[0, HALF + 1.4, 0], [HALF + 1.4, 0, Math.PI / 2], [-HALF - 1.4, 0, Math.PI / 2]]) {
    const d = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2.4, 0.75, 0.6)), deskM));
    d.position.set(x, -PLAT + 0.375, z); d.rotation.y = ry;
    for (const o of [-0.7, 0, 0.7]) {
      const sc = add(new THREE.Mesh(keep(new THREE.PlaneGeometry(0.4, 0.25)), screenM));
      const off = new THREE.Vector3(o, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
      sc.position.set(x + off.x, -PLAT + 0.9, z + off.z);
      sc.rotation.y = ry; sc.rotation.x = -0.2;
    }
  }

  /* ---- basamaklı tribünler ---- */
  const ROWS = 9, R0 = HALF + 3.6, STEP_D = 0.85, STEP_H = 0.42;
  const tierM = keep(std('#0d1220', { roughness: 0.85 }));
  const stairs = [];
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2;
    for (let r = 0; r < ROWS; r++) {
      const d = R0 + r * STEP_D;
      const len = 2 * d - 1.6;
      const box = add(new THREE.Mesh(keep(new THREE.BoxGeometry(len, STEP_H * (r + 1), STEP_D)), tierM));
      box.position.set(Math.sin(a) * (d + STEP_D / 2), -PLAT + STEP_H * (r + 1) / 2, Math.cos(a) * (d + STEP_D / 2));
      box.rotation.y = a;
      box.receiveShadow = false;
      stairs.push({ a, d, y: -PLAT + STEP_H * (r + 1), len });
    }
  }

  /* ---- seyirci: instanced basit insanlar ---- */
  const bodyG = keep(merge([
    { geo: new THREE.CapsuleGeometry(0.17, 0.32, 3, 8), m: M(0, 0.62, 0) },       // gövde
    { geo: new THREE.CapsuleGeometry(0.075, 0.36, 3, 6), m: M(-0.1, 0.18, 0) },   // bacaklar
    { geo: new THREE.CapsuleGeometry(0.075, 0.36, 3, 6), m: M(0.1, 0.18, 0) },
  ]));
  const headG = keep(new THREE.SphereGeometry(0.14, 10, 8));
  headG.translate(0, 1.06, 0);
  const armsDownG = keep(merge([
    { geo: new THREE.CapsuleGeometry(0.055, 0.36, 3, 6), m: M(-0.22, 0.6, 0, 0, 0, 0.12) },
    { geo: new THREE.CapsuleGeometry(0.055, 0.36, 3, 6), m: M(0.22, 0.6, 0, 0, 0, -0.12) },
  ]));
  const armsUpG = keep(merge([
    { geo: new THREE.CapsuleGeometry(0.055, 0.38, 3, 6), m: M(-0.24, 1.05, 0, 0, 0, -0.35) },
    { geo: new THREE.CapsuleGeometry(0.055, 0.38, 3, 6), m: M(0.24, 1.05, 0, 0, 0, 0.35) },
  ]));
  const people = [];
  for (const s of stairs) {
    const n = Math.floor(s.len / 0.62);
    for (let k = 0; k < n; k++) {
      if (Math.random() < 0.08) continue; // boş koltuk
      const along = -s.len / 2 + (k + 0.5) * (s.len / n) + (Math.random() - 0.5) * 0.12;
      const c = Math.cos(s.a), sn = Math.sin(s.a);
      const px = sn * (s.d + 0.42) + c * along, pz = c * (s.d + 0.42) - sn * along;
      people.push({ x: px, y: s.y, z: pz, yaw: Math.atan2(-px, -pz) + (Math.random() - 0.5) * 0.4, ph: Math.random() * 6.28, fan: Math.random(), sc: 0.9 + Math.random() * 0.2 });
    }
  }
  const N = people.length;
  const crowdM = keep(new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  const headM = keep(new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  const bodies = add(new THREE.InstancedMesh(bodyG, crowdM, N));
  const heads = add(new THREE.InstancedMesh(headG, headM, N));
  const armsD = add(new THREE.InstancedMesh(armsDownG, crowdM, N));
  const armsU = add(new THREE.InstancedMesh(armsUpG, crowdM, N));
  const SHIRTS = ['#ef4444', '#3b82f6', '#f8fafc', '#facc15', '#22c55e', '#a855f7', '#f97316', '#0ea5e9', '#e11d48', '#64748b', '#111827', '#c6f432'];
  const SKIN = ['#f1c7a3', '#d9a27b', '#b97a56', '#8d5a3b', '#f5d6bd'];
  const col = new THREE.Color();
  people.forEach((p, i) => {
    col.set(SHIRTS[(Math.random() * SHIRTS.length) | 0]).multiplyScalar(0.28 + Math.random() * 0.16);
    bodies.setColorAt(i, col); armsD.setColorAt(i, col); armsU.setColorAt(i, col);
    col.set(SKIN[(Math.random() * SKIN.length) | 0]).multiplyScalar(0.42);
    heads.setColorAt(i, col);
  });
  for (const im of [bodies, heads, armsD, armsU]) { im.instanceColor.needsUpdate = true; im.frustumCulled = false; }

  const dummy = new THREE.Object3D();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  function placeCrowd(time, cheer) {
    for (let i = 0; i < N; i++) {
      const p = people[i];
      const excited = p.fan < 0.25 + cheer * 0.7;
      const jump = excited ? Math.max(0, Math.sin(time * (7 + p.fan * 3) + p.ph)) * (0.05 + 0.18 * cheer) : Math.sin(time * 1.3 + p.ph) * 0.01;
      dummy.position.set(p.x, p.y + jump, p.z);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.setScalar(p.sc);
      dummy.updateMatrix();
      bodies.setMatrixAt(i, dummy.matrix);
      heads.setMatrixAt(i, dummy.matrix);
      const up = excited && cheer > 0.15;
      armsU.setMatrixAt(i, up ? dummy.matrix : hidden);
      armsD.setMatrixAt(i, up ? hidden : dummy.matrix);
    }
    for (const im of [bodies, heads, armsD, armsU]) im.instanceMatrix.needsUpdate = true;
  }
  placeCrowd(0, 0);

  /* ---- tavan: ışık iskelesi, huzmeler, dev ekran ---- */
  const trussM = keep(std('#2b3240', { metalness: 0.6, roughness: 0.4 }));
  const TR = 3.6, TY = 7.2;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    for (const dy of [0, 0.4]) {
      const t = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2 * TR + 0.3, 0.07, 0.07)), trussM));
      t.position.set(Math.sin(a) * TR, TY + dy, Math.cos(a) * TR);
      t.rotation.y = a;
    }
  }
  const lampM = keep(new THREE.MeshBasicMaterial({ color: '#fff7e0' }));
  const housingM = keep(std('#111827', { metalness: 0.5 }));
  const beamM = keep(new THREE.MeshBasicMaterial({ map: keep(beamTexture()), color: '#fff2d6', transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
  const beams = [];
  const lampPos = [];
  for (let i = 0; i < 4; i++) for (const t of [-0.55, 0, 0.55]) {
    const a = (i * Math.PI) / 2;
    const c = Math.cos(a), sn = Math.sin(a);
    lampPos.push(new THREE.Vector3(sn * TR + c * t * TR, TY - 0.15, c * TR - sn * t * TR));
  }
  const lampG = keep(new THREE.CylinderGeometry(0.16, 0.22, 0.32, 12));
  const lensG = keep(new THREE.CircleGeometry(0.15, 16));
  for (const [k, p] of lampPos.entries()) {
    const h = add(new THREE.Mesh(lampG, housingM));
    h.position.copy(p);
    h.lookAt(0, 0, 0); h.rotateX(Math.PI / 2);
    const lens = add(new THREE.Mesh(lensG, lampM));
    const dir = new THREE.Vector3(0, 0.6, 0).sub(p).normalize();
    lens.position.copy(p).addScaledVector(dir, 0.17);
    lens.lookAt(lens.position.clone().add(dir));
    if (k % 2 === 0) {
      const len = p.distanceTo(new THREE.Vector3(0, 0.3, 0));
      const cone = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.15, 1.15, len, 20, 1, true)), beamM);
      cone.geometry.translate(0, -len / 2, 0);
      cone.position.copy(p);
      cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir);
      add(cone);
      beams.push(cone);
    }
  }
  // dev ekran (4 yüzlü)
  const scr = keep(new THREE.MeshBasicMaterial({ map: keep(screenTex(names)), fog: false }));
  const cube = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2.6, 1.3, 2.6)), [scr, scr, housingM, housingM, scr, scr]));
  cube.position.set(0, 9.4, 0);
  const rim = add(new THREE.Mesh(keep(new THREE.BoxGeometry(2.75, 0.1, 2.75)), keep(new THREE.MeshBasicMaterial({ color: '#c6f432', fog: false }))));
  rim.position.set(0, 8.7, 0);

  /* ---- kamera flaşları ---- */
  const flashTex = keep(glowTex());
  const flashes = [];
  for (let i = 0; i < 14; i++) {
    const sp = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: flashTex, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
    sp.scale.setScalar(0.6);
    add(sp);
    flashes.push({ sp, t: 1, next: Math.random() * 3 });
  }

  let acc = 0;
  return {
    update(dt, time, cheer) {
      acc += dt;
      if (acc > 1 / 30) { placeCrowd(time, cheer); acc = 0; }
      for (const [k, b] of beams.entries()) b.material.opacity = 0.13 + 0.03 * Math.sin(time * 0.7 + k);
      for (const f of flashes) {
        f.next -= dt * (1 + cheer * 6);
        if (f.next <= 0) {
          const p = people[(Math.random() * N) | 0];
          if (p) f.sp.position.set(p.x, p.y + 1.1, p.z);
          f.t = 0; f.next = 0.8 + Math.random() * 4;
        }
        f.t += dt;
        f.sp.material.opacity = f.t < 0.09 ? 1 - f.t / 0.09 : 0;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose && d.dispose();
    },
  };
}
