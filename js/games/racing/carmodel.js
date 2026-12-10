// Özgün, düşük poligonlu spor araba modeli (prosedürel). İleri = yerel +x, sağ = yerel +z, yukarı = +y.
// Gövde: yan profil şekli genişlik boyunca çekilir (ExtrudeGeometry). Farlar, stoplar, tekerlekler,
// alt neon ışığı, nitro alevi ve yumuşak gölge lekesi.
import * as THREE from '../../vendor/three.module.min.js';

const L = 4.4, W = 1.86;

let shared = null;
function sharedParts() {
  if (shared) return shared;
  // yan profil (x: uzunluk −L/2..L/2, y: yükseklik)
  const body = new THREE.Shape();
  const P = [
    [-2.2, 0.32], [-2.22, 0.72], [-2.05, 0.86], [-1.2, 0.92], [-0.55, 1.22], [0.35, 1.25], [0.95, 0.98],
    [1.9, 0.8], [2.2, 0.62], [2.22, 0.36], [2.05, 0.28], [-2.05, 0.28],
  ];
  body.moveTo(P[0][0], P[0][1]);
  for (let i = 1; i < P.length; i++) body.lineTo(P[i][0], P[i][1]);
  const bodyGeo = new THREE.ExtrudeGeometry(body, { depth: W - 0.12, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, steps: 1, curveSegments: 4 });
  bodyGeo.translate(0, 0, -(W - 0.12) / 2);
  bodyGeo.computeVertexNormals();
  // cam (kabin) profili: gövdenin biraz içinde ve üstünde
  const glass = new THREE.Shape();
  const G = [[-1.12, 0.93], [-0.55, 1.2], [0.33, 1.23], [0.9, 0.99], [-1.12, 0.99]];
  glass.moveTo(G[0][0], G[0][1]);
  for (let i = 1; i < G.length; i++) glass.lineTo(G[i][0], G[i][1]);
  const glassGeo = new THREE.ExtrudeGeometry(glass, { depth: W - 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 1 });
  glassGeo.translate(0, 0.02, -(W - 0.3) / 2);
  const tire = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 18, 1);
  tire.rotateX(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.22, 0.22, 0.27, 6, 1);
  rim.rotateX(Math.PI / 2);
  const soft = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  })();
  const flameGeo = new THREE.ConeGeometry(0.12, 1, 10, 1, true);
  flameGeo.rotateZ(Math.PI / 2); // uç −x yönünde
  flameGeo.translate(-0.5, 0, 0);
  shared = {
    bodyGeo, glassGeo, tire, rim, soft, flameGeo,
    glassMat: new THREE.MeshStandardMaterial({ color: '#0b1220', roughness: 0.05, metalness: 0.9, envMapIntensity: 1.6 }),
    tireMat: new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.85 }),
    rimMat: new THREE.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.25, metalness: 0.9 }),
    darkMat: new THREE.MeshStandardMaterial({ color: '#0f0f12', roughness: 0.6 }),
    headMat: new THREE.MeshBasicMaterial({ color: '#f8fbff' }),
    shadowMat: new THREE.MeshBasicMaterial({ color: '#000', map: soft, transparent: true, opacity: 0.55, depthWrite: false }),
    beamMat: new THREE.MeshBasicMaterial({ color: '#fff5d6', map: soft, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }),
  };
  return shared;
}

/** Araba modeli. Döner: { group, update(car, {brake, nitro, dt}) } */
export function createCar(color) {
  const S = sharedParts();
  const group = new THREE.Group();
  const tilt = new THREE.Group(); // yalpa / yunuslama için
  group.add(tilt);
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.35, envMapIntensity: 2.2 });
  const body = new THREE.Mesh(S.bodyGeo, paint);
  tilt.add(body);
  const glass = new THREE.Mesh(S.glassGeo, S.glassMat);
  tilt.add(glass);
  // alt etek / tampon şeridi
  const skirt = new THREE.Mesh(new THREE.BoxGeometry(L - 0.2, 0.12, W + 0.02), S.darkMat);
  skirt.position.y = 0.3;
  tilt.add(skirt);
  // arka kanat
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.05, W - 0.1), paint);
  wing.position.set(-2.0, 1.08, 0);
  tilt.add(wing);
  for (const z of [-0.65, 0.65]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.06), S.darkMat);
    st.position.set(-2.0, 0.96, z);
    tilt.add(st);
  }
  // farlar ve stoplar
  const tailMat = new THREE.MeshBasicMaterial({ color: '#b91c1c' });
  for (const z of [-0.62, 0.62]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.42), S.headMat);
    hl.position.set(2.19, 0.66, z);
    tilt.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.46), tailMat);
    tl.position.set(-2.25, 0.74, z);
    tilt.add(tl);
    // egzoz
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 8), S.rimMat);
    ex.rotation.z = Math.PI / 2; ex.position.set(-2.22, 0.4, z * 0.72);
    tilt.add(ex);
  }
  // arka ışık bandı (bütün genişlik) ve difüzör
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.035, W - 0.25), tailMat);
  bar.position.set(-2.26, 0.74, 0);
  tilt.add(bar);
  const diff = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.16, W - 0.2), S.darkMat);
  diff.position.set(-2.1, 0.36, 0);
  tilt.add(diff);
  // tavan çizgisi (yarış şeridi)
  const stripeMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.3, metalness: 0.2 });
  for (const z of [-0.16, 0.16]) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.02, 0.12), stripeMat);
    st.position.set(1.45, 0.89, z); st.rotation.z = -0.17;
    tilt.add(st);
  }
  // far huzmesi (yolda sahte ışık lekesi)
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), S.beamMat);
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(9, 0.05, 0);
  group.add(beam);
  // alt neon
  const glowMat = new THREE.MeshBasicMaterial({ color, map: S.soft, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 3.2), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.04;
  group.add(glow);
  // gölge
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 2.6), S.shadowMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);
  // tekerlekler: [x, z, ön mü]
  const wheels = [];
  for (const [x, z, front] of [[1.38, -0.8, true], [1.38, 0.8, true], [-1.35, -0.8, false], [-1.35, 0.8, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.34, z);
    const spin = new THREE.Group();
    spin.add(new THREE.Mesh(S.tire, S.tireMat));
    const r = new THREE.Mesh(S.rim, S.rimMat);
    spin.add(r);
    pivot.add(spin);
    group.add(pivot);
    wheels.push({ pivot, spin, front });
  }
  // nitro alevi (iki egzoz)
  const flameMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending });
  const flames = [-0.45, 0.45].map((z) => {
    const f = new THREE.Mesh(S.flameGeo, flameMat);
    f.position.set(-2.25, 0.42, z);
    f.visible = false;
    tilt.add(f);
    return f;
  });

  let flick = 0;
  return {
    group,
    update(car, { brake = false, nitro = false, pad = false, dt = 0 } = {}) {
      group.position.set(car.x, 0, car.z);
      group.rotation.y = -car.h;
      for (const w of wheels) {
        w.spin.rotation.z = -car.wheelSpin;
        if (w.front) w.pivot.rotation.y = -car.delta;
      }
      // gövde yalpası (dönüşte dışa yatar) ve yunuslama (frende öne eğilir)
      const lat = car.vx * car.r;
      tilt.rotation.x += ((Math.max(-0.06, Math.min(0.06, -lat * 0.006))) - tilt.rotation.x) * Math.min(1, dt * 8);
      tilt.rotation.z += ((Math.max(-0.05, Math.min(0.05, (car.ax || 0) * 0.005))) - tilt.rotation.z) * Math.min(1, dt * 8);
      tailMat.color.set(brake ? '#ff3b3b' : '#991b1b');
      flick += dt * 40;
      const on = nitro || pad;
      for (const f of flames) {
        f.visible = on;
        if (on) { const k = (nitro ? 1.6 : 0.9) * (0.8 + 0.25 * Math.sin(flick + f.position.z * 7)); f.scale.set(k, 1 + k * 0.4, 1 + k * 0.4); }
      }
      flameMat.color.set(nitro ? '#93c5fd' : '#fcd34d');
    },
    dispose() { paint.dispose(); tailMat.dispose(); glowMat.dispose(); flameMat.dispose(); },
  };
}
