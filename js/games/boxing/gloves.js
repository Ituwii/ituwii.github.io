// Boks eldiveni modeli (kodla üretilir). Yerel çerçeve: kol -y yönünde uzanır,
// yumruk yüzü (parmak eklemleri) -y ucunda, el sırtı +z, avuç -z, bilek +y.
import * as THREE from '../../vendor/three.module.min.js';

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Yumruk gövdesi: deforme edilmiş küre (avuç düz, el sırtı dolgun, parmak ucu kıvrık) */
function fistGeometry() {
  const g = new THREE.SphereGeometry(1, 44, 32);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const y = v.y;
    let x = v.x * 0.088 * (1 - 0.12 * Math.max(0, y));
    let z = v.z * (v.z > 0 ? 0.098 : 0.072);
    let yy = y < 0 ? y * 0.128 : y * 0.1;
    // kıvrık parmaklar: avuç tarafında, yumruk ucunda dolgunluk
    if (v.z < 0) z -= 0.022 * smooth(-0.1, -0.75, y) * (1 - Math.abs(v.x) * 0.6);
    // bilek tarafında daralma
    const nk = smooth(0.35, 1, y);
    x *= 1 - 0.18 * nk; z *= 1 - 0.18 * nk;
    // parmak eklemlerinde hafif dikiş sırtı (el sırtı)
    if (v.z > 0.2) z += 0.006 * Math.cos(v.x * 9) * smooth(-0.2, -0.7, y);
    p.setXYZ(i, x, yy, z);
  }
  g.computeVertexNormals();
  return g;
}

/** Yumruğun yan kenarını dolaşan dikiş şeridi (biye) */
function seamGeometry() {
  const pts = [];
  for (let i = 0; i <= 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    const sy = Math.cos(a), sx = Math.sin(a);
    const y = sy < 0 ? sy * 0.128 : sy * 0.1;
    if (sy > 0.82) continue; // bilek tarafında açık
    const nk = smooth(0.35, 1, sy);
    pts.push(new THREE.Vector3(sx * 0.088 * (1 - 0.12 * Math.max(0, sy)) * (1 - 0.18 * nk) * 1.01, y, -0.004));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 80, 0.0045, 6, false);
}

let shared = null;
function sharedParts() {
  if (shared) return shared;
  // ince deri dokusu (bump)
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#808080'; x.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2600; i++) { const v = 100 + Math.random() * 60; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5); }
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 3);
  // el sırtı logosu
  const lc = document.createElement('canvas');
  lc.width = 256; lc.height = 128;
  const l = lc.getContext('2d');
  l.font = '900 86px system-ui, -apple-system, Segoe UI, sans-serif';
  l.textAlign = 'center'; l.textBaseline = 'middle';
  l.fillStyle = '#ffffff'; l.fillText('ITU', 128, 68);
  const logo = new THREE.CanvasTexture(lc);
  logo.colorSpace = THREE.SRGBColorSpace;
  const cuffProfile = [[0.064, 0.07], [0.07, 0.08], [0.073, 0.12], [0.072, 0.17], [0.066, 0.205], [0.058, 0.21]].map(([r, y]) => new THREE.Vector2(r, y));
  shared = {
    fist: fistGeometry(),
    seam: seamGeometry(),
    thumb: new THREE.CapsuleGeometry(0.03, 0.075, 6, 12),
    cuff: new THREE.LatheGeometry(cuffProfile, 32),
    strap: new THREE.CylinderGeometry(0.0765, 0.0765, 0.045, 32, 1, true),
    band: new THREE.TorusGeometry(0.073, 0.006, 6, 32),
    logoPlane: new THREE.PlaneGeometry(0.09, 0.045),
    bump, logo,
  };
  return shared;
}

/**
 * Bir eldiven. color: deri rengi. side: -1 sağ kol (model -x), +1 sol kol.
 * Döner: { group, mats: [...], leather }
 */
export function createGlove(color, side) {
  const S = sharedParts();
  const base = new THREE.Color(color);
  const leather = new THREE.MeshPhysicalMaterial({
    color: base, roughness: 0.42, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.28,
    bumpMap: S.bump, bumpScale: 0.6, emissive: new THREE.Color(0, 0, 0),
  });
  const dark = new THREE.MeshPhysicalMaterial({ color: base.clone().multiplyScalar(0.55), roughness: 0.55, clearcoat: 0.3, bumpMap: S.bump, bumpScale: 0.8 });
  const white = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.5 });
  const logoM = new THREE.MeshBasicMaterial({ map: S.logo, transparent: true, depthWrite: false, opacity: 0.92 });

  const g = new THREE.Group();
  const fist = new THREE.Mesh(S.fist, leather);
  const seam = new THREE.Mesh(S.seam, white);
  // başparmak: avucun iç tarafında, yumruğa yaslanmış
  const inner = -side;
  const thumb = new THREE.Mesh(S.thumb, leather);
  // grup kolda y ekseninde 180° döndürülür (el sırtı rakibe bakar); başparmak bu yüzden ters tarafta kurulur
  thumb.position.set(-inner * 0.07, -0.005, -0.035);
  thumb.rotation.set(0.25, 0, -inner * 0.42);
  const cuff = new THREE.Mesh(S.cuff, leather);
  const strap = new THREE.Mesh(S.strap, dark);
  strap.position.y = 0.14;
  const band1 = new THREE.Mesh(S.band, white); band1.position.y = 0.117; band1.rotation.x = Math.PI / 2;
  const band2 = new THREE.Mesh(S.band, white); band2.position.y = 0.163; band2.rotation.x = Math.PI / 2;
  const logo = new THREE.Mesh(S.logoPlane, logoM);
  logo.position.set(0, -0.035, 0.1);
  logo.rotation.set(-0.15, 0, Math.PI); // yumruk yukarıdayken düz okunur
  g.add(fist, seam, thumb, cuff, strap, band1, band2, logo);
  g.rotation.y = Math.PI; // el sırtı (+z) gardda rakibe, avuç oyuncuya bakar
  for (const m of [fist, thumb, cuff, strap, seam]) m.castShadow = true;
  return { group: g, mats: [leather, dark, white, logoM], leather };
}
