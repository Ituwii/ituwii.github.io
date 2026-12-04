// Boks yüz ifadeleri (sadece görünüm). Ortak karakterin (tennis/characters.js) kafasına takılır:
// varsayılan göz ve ağız gizlenir, yerine ifadeye göre değişen parçalar konur.
// İfadeler: focus (odaklı), pain (acı), dizzy (sersem: spiral göz + yıldızlar), ko (X göz),
// joy (sevinç), sad (yenik).
import * as THREE from '../../vendor/three.module.min.js';

const R = 0.22; // kafa yarıçapı (characters.js ile aynı)

let spiralTex = null;
function spiral() {
  if (spiralTex) return spiralTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.beginPath(); g.arc(64, 64, 62, 0, Math.PI * 2); g.fill();
  g.strokeStyle = '#111827'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath();
  for (let a = 0; a < Math.PI * 6; a += 0.08) {
    const r = 4 + a * 3.0;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r;
    if (a === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  spiralTex = new THREE.CanvasTexture(c);
  spiralTex.colorSpace = THREE.SRGBColorSpace;
  return spiralTex;
}

function starShape(r1 = 0.05, r2 = 0.022) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/**
 * headG: karakterin kafa grubu. guardColor: dişlik rengi.
 * Döner: { root, set(expr, t), dispose() }
 */
export function createFace(headG, { guardColor = '#2563eb', browColor = '#2b1d14' } = {}) {
  const geos = [], mats = [];
  const G = (g) => (geos.push(g), g);
  const M = (m) => (mats.push(m), m);

  // varsayılan gözleri ve ağzı gizle
  for (const o of headG.children) {
    if (!o.isMesh) continue;
    const p = o.geometry.parameters || {};
    if (o.geometry.type === 'SphereGeometry' && Math.abs(p.radius - 0.03) < 1e-4 && o.position.z > 0.18 && Math.abs(o.position.y) < 0.01) o.visible = false;
    if (o.geometry.type === 'TorusGeometry' && Math.abs(p.radius - 0.035) < 1e-4) o.visible = false;
  }

  const root = new THREE.Group(); // tüm yüz parçaları (birinci şahısta topluca gizlenir)
  headG.add(root);
  const dark = M(new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.35 }));
  const white = M(new THREE.MeshBasicMaterial({ color: '#ffffff' }));
  const browM = M(new THREE.MeshStandardMaterial({ color: browColor, roughness: 0.9 }));
  const lipM = M(new THREE.MeshStandardMaterial({ color: '#7f1d1d', roughness: 0.6 }));
  const holeM = M(new THREE.MeshBasicMaterial({ color: '#3b0a0a' }));
  const guardM = M(new THREE.MeshStandardMaterial({ color: guardColor, roughness: 0.4 }));
  const spiralM = M(new THREE.MeshBasicMaterial({ map: spiral(), transparent: true }));
  const starM = M(new THREE.MeshBasicMaterial({ color: '#fde047', side: THREE.DoubleSide }));

  const bar = G(new THREE.BoxGeometry(1, 1, 1));
  const eyeG = G(new THREE.SphereGeometry(0.032, 12, 10));
  const glintG = G(new THREE.SphereGeometry(0.009, 6, 6));
  const arcG = G(new THREE.TorusGeometry(0.028, 0.008, 5, 12, Math.PI));
  const discG = G(new THREE.CircleGeometry(0.04, 18));
  const halfG = G(new THREE.CircleGeometry(0.052, 18, Math.PI, Math.PI));
  const planeG = G(new THREE.PlaneGeometry(0.078, 0.078));
  const starG = G(new THREE.ShapeGeometry(starShape()));

  const box = (w, h, m) => { const b = new THREE.Mesh(bar, m); b.scale.set(w, h, 0.012); return b; };

  /** Kafa yüzeyinde (x, y) noktasına, yüzeye dik yönlenmiş bir yuva */
  const slot = (x, y, lift = 0.004) => {
    const s = new THREE.Group();
    const z = Math.sqrt(Math.max(0, R * R - x * x - y * y));
    const n = new THREE.Vector3(x, y, z).normalize();
    s.position.copy(n).multiplyScalar(R + lift);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    root.add(s);
    return s;
  };

  const eyes = [-1, 1].map((sx) => {
    const s = slot(sx * 0.075, 0.005, 0);
    // odaklı göz: koyu oval + parıltı
    const open = new THREE.Group();
    const ball = new THREE.Mesh(eyeG, dark);
    ball.scale.set(1, 1.25, 0.5);
    const glint = new THREE.Mesh(glintG, white);
    glint.position.set(sx * -0.008 + 0.008, 0.014, 0.017);
    open.add(ball, glint);
    // acı: > <
    const squint = new THREE.Group();
    for (const k of [1, -1]) {
      const b = box(0.042, 0.011, dark);
      b.position.set(-sx * 0.008, k * 0.01, 0.004);
      b.rotation.z = k * sx * 0.5;
      squint.add(b);
    }
    // KO: X
    const cross = new THREE.Group();
    for (const k of [1, -1]) { const b = box(0.05, 0.011, dark); b.rotation.z = k * 0.785; b.position.z = 0.004; cross.add(b); }
    // sevinç: ^
    const happy = new THREE.Mesh(arcG, dark);
    happy.position.set(0, -0.008, 0.004);
    // sersem: spiral
    const sp = new THREE.Mesh(planeG, spiralM);
    sp.position.z = 0.005;
    s.add(open, squint, cross, happy, sp);
    return { s, sx, open, squint, cross, happy, sp };
  });

  const brows = [-1, 1].map((sx) => {
    const s = slot(sx * 0.08, 0.072, 0.004);
    const b = box(0.075, 0.017, browM);
    b.scale.z = 0.016;
    s.add(b);
    return { s, b, sx };
  });

  const mouthS = slot(0, -0.088, 0.002);
  const line = box(0.065, 0.013, lipM);
  const open = new THREE.Group();
  const hole = new THREE.Mesh(discG, holeM);
  hole.scale.set(0.95, 0.75, 1);
  const guard = box(0.06, 0.017, guardM);
  guard.position.set(0, 0.014, 0.003);
  open.add(hole, guard);
  const grin = new THREE.Group();
  const gHole = new THREE.Mesh(halfG, holeM);
  gHole.position.y = 0.012;
  const teeth = box(0.09, 0.014, white);
  teeth.position.set(0, 0.005, 0.002);
  grin.add(gHole, teeth);
  const frown = new THREE.Mesh(arcG, lipM);
  frown.position.y = -0.012;
  frown.scale.set(1.2, 0.9, 1);
  mouthS.add(line, open, grin, frown);

  // sersemlik yıldızları
  const stars = new THREE.Group();
  stars.position.y = 0.3;
  const starMs = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(starG, starM);
    stars.add(m);
    starMs.push(m);
  }
  root.add(stars);

  let cur = null;
  let blinkAt = 2 + Math.random() * 3;

  function show(expr) {
    for (const e of eyes) {
      e.open.visible = expr === 'focus' || expr === 'sad';
      e.squint.visible = expr === 'pain';
      e.cross.visible = expr === 'ko';
      e.happy.visible = expr === 'joy';
      e.sp.visible = expr === 'dizzy';
    }
    line.visible = expr === 'focus';
    open.visible = expr === 'pain' || expr === 'ko' || expr === 'dizzy';
    grin.visible = expr === 'joy';
    frown.visible = expr === 'sad';
    stars.visible = expr === 'dizzy';
    for (const b of brows) {
      b.b.visible = expr !== 'ko';
      // +x ucunu kaldırmak için rz > 0. sx: kaşın yanı. "iç uç aşağı" = kızgın/odaklı
      const ang = { focus: 0.32, pain: -0.38, dizzy: b.sx * 0.25, joy: -0.12, sad: -0.4, ko: 0 }[expr] || 0;
      b.b.rotation.z = expr === 'dizzy' ? ang : b.sx * ang;
      b.b.position.y = { focus: -0.004, pain: 0.012, joy: 0.016, sad: 0.008 }[expr] || 0;
    }
    if (expr === 'ko') { hole.scale.set(0.6, 0.5, 1); guard.visible = false; }
    else if (expr === 'dizzy') { hole.scale.set(0.7, 0.55, 1); guard.visible = true; }
    else { hole.scale.set(0.95, 0.75, 1); guard.visible = true; }
  }

  return {
    root,
    get expr() { return cur; },
    set(expr, t) {
      if (expr !== cur) { cur = expr; show(expr); }
      // göz kırpma (odaklı ifadede)
      if (expr === 'focus' || expr === 'sad') {
        const blink = t > blinkAt && t < blinkAt + 0.12;
        if (t > blinkAt + 0.12) blinkAt = t + 2.5 + Math.random() * 3;
        for (const e of eyes) e.open.scale.y = blink ? 0.12 : 1;
      }
      if (expr === 'dizzy') {
        for (const e of eyes) e.sp.rotation.z = -t * 9 * e.sx;
        stars.rotation.y = t * 3.2;
        starMs.forEach((m, i) => {
          const a = (i / starMs.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.22, Math.sin(t * 6 + i) * 0.03, Math.sin(a) * 0.22);
          m.rotation.y = -t * 3.2 - a + Math.PI / 2;
          m.rotation.z = t * 4;
        });
      }
      if (expr === 'pain') {
        // ağız titrer
        open.scale.y = 1 + Math.sin(t * 40) * 0.08;
      }
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
