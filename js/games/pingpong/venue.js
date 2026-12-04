// Masa tenisi mekânı: Boğaz kıyısında açık hava stadı (özgün tasarım).
// Güneşli gökyüzü, biçilmiş çim saha, mavi saha çemberi, tribün ve seyirci, cam korkuluk,
// arkada deniz, karşı kıyıda tepeler ve evler, uzakta asma köprü silüeti.
// Takım 0'ın kamerası −z'ye bakar: denizi ve köprüyü görür. Takım 1 +z'ye bakar: tribünü görür.
import * as THREE from '../../vendor/three.module.min.js';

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
const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...o });

// basit tohumlu rastgele (her açılışta aynı görünüm)
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

const SHIRTS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#f8fafc', '#334155', '#facc15'];
const SKINS = ['#f1c7a3', '#d9a27b', '#b97a56', '#8d5a3b', '#f5d6bd'];
const HAIRS = ['#2b1d14', '#5a3a22', '#c9913f', '#1c1c1c', '#7a2f1b', '#d8c9a0', '#e5e7eb'];

export class Venue {
  constructor(scene, { quality = 1 } = {}) {
    this.scene = scene;
    this.time = 0;
    this.cheer = 0;
    this.build(quality);
  }

  build(quality) {
    const s = this.scene;
    const R = rng(7);

    /* ---------------------------------------------------------- gökyüzü */
    const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#3f8fe0') }, mid: { value: new THREE.Color('#9fd0f5') }, bottom: { value: new THREE.Color('#fdf2dc') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 bottom; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h > 0.12 ? mix(mid, top, clamp((h-0.12)*2.2,0.0,1.0)) : mix(bottom, mid, clamp((h+0.02)/0.14,0.0,1.0)); gl_FragColor = vec4(c,1.0);}',
    }));
    s.add(sky);
    // bulutlar: yumuşak beyaz lekeler
    const cloudTex = canvasTex(256, 128, (g, w, h) => {
      for (let i = 0; i < 9; i++) {
        const x = 40 + Math.random() * (w - 80), y = 50 + Math.random() * 40, r = 22 + Math.random() * 30;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
      }
    });
    for (let i = 0; i < 9; i++) {
      const c = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
      const a = (i / 9) * Math.PI * 2 + R();
      c.position.set(Math.cos(a) * 260, 70 + R() * 50, Math.sin(a) * 260);
      c.scale.set(90 + R() * 60, 32 + R() * 18, 1);
      s.add(c);
    }
    s.fog = new THREE.Fog('#d9ecfa', 90, 380);

    /* ---------------------------------------------------------- ışık */
    s.add(new THREE.HemisphereLight('#e6f2ff', '#6b8f4e', 0.95));
    const sun = new THREE.DirectionalLight('#fff4dc', 2.3);
    sun.position.set(-6, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(quality > 0.5 ? 2048 : 1024, quality > 0.5 ? 2048 : 1024);
    Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -7, near: 2, far: 30 });
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.02;
    s.add(sun);
    this.sun = sun;

    /* ---------------------------------------------------------- deniz */
    const seaMat = new THREE.ShaderMaterial({
      uniforms: { time: { value: 0 }, deep: { value: new THREE.Color('#1f5f9e') }, shallow: { value: new THREE.Color('#3f97c9') }, fogColor: { value: new THREE.Color('#d9ecfa') } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float time; uniform vec3 deep; uniform vec3 shallow; uniform vec3 fogColor; varying vec3 vW;
        void main(){
          float d = length(vW.xz);
          float w = sin(vW.x*0.35 + time*1.3)*0.5 + sin(vW.z*0.5 - time*0.9 + vW.x*0.1)*0.5;
          float spark = smoothstep(0.92, 1.0, sin(vW.x*1.7 + time*2.1)*sin(vW.z*1.3 - time*1.7));
          vec3 c = mix(shallow, deep, clamp((-vW.z-20.0)/120.0, 0.0, 1.0)) + w*0.025 + spark*0.25;
          float f = clamp((d-90.0)/260.0, 0.0, 1.0);
          gl_FragColor = vec4(mix(c, fogColor, f*0.85), 1.0);
        }`,
    });
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(800, 400), seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -1.2, -215);
    s.add(sea);
    this.seaMat = seaMat;

    /* ---------------------------------------------------------- karşı kıyı */
    const hillMat = mat('#6f8f6a', { roughness: 1, flatShading: true });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
      const h = new THREE.Mesh(g, hillMat);
      h.position.set(-260 + i * 65 + R() * 20, -1.2, -175 - R() * 25);
      h.scale.set(55 + R() * 30, 14 + R() * 14, 30);
      s.add(h);
    }
    // evler: beyaz duvar, kiremit çatı
    const houseGeo = new THREE.BoxGeometry(1, 1, 1);
    const n = quality > 0.5 ? 260 : 140;
    const houses = new THREE.InstancedMesh(houseGeo, mat('#ffffff', { roughness: 0.9 }), n);
    const roofs = new THREE.InstancedMesh(new THREE.ConeGeometry(0.8, 0.6, 4), mat('#c2563b', { roughness: 0.9 }), n);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3();
    const wallCols = ['#f8fafc', '#fef3c7', '#fde68a', '#fecaca', '#e0f2fe', '#f5f5f4'];
    for (let i = 0; i < n; i++) {
      const x = -280 + R() * 560, z = -160 - R() * 30;
      const w = 3 + R() * 4, hh = 3 + R() * 6;
      p.set(x, 1 + hh / 2 + R() * 6, z);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 0.6);
      sc.set(w, hh, w * 0.8);
      m4.compose(p, q, sc);
      houses.setMatrixAt(i, m4);
      houses.setColorAt(i, new THREE.Color(wallCols[(R() * wallCols.length) | 0]));
      p.y += hh / 2 + 0.3 * w * 0.5;
      sc.set(w * 0.9, w * 0.5, w * 0.75);
      q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4));
      m4.compose(p, q, sc);
      roofs.setMatrixAt(i, m4);
    }
    s.add(houses, roofs);

    /* ---------------------------------------------------------- asma köprü */
    const bridge = new THREE.Group();
    const steel = mat('#e5e7eb', { roughness: 0.5, metalness: 0.3 });
    const deck = new THREE.Mesh(new THREE.BoxGeometry(420, 2.2, 7), steel);
    deck.position.set(0, 14, 0);
    bridge.add(deck);
    const towerH = 64;
    for (const tx of [-80, 80]) {
      for (const dz of [-3, 3]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(3, towerH, 3), steel);
        leg.position.set(tx, towerH / 2 - 1, dz);
        bridge.add(leg);
      }
      for (const y of [20, 44, towerH - 2]) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(3, 2.5, 9), steel);
        beam.position.set(tx, y, 0);
        bridge.add(beam);
      }
    }
    // ana kablolar ve askılar
    const cableMat = new THREE.LineBasicMaterial({ color: '#f1f5f9' });
    const sag = (x) => {
      if (Math.abs(x) <= 80) return 14 + 4 + (towerH - 20) * (x / 80) ** 2;
      const k = (Math.abs(x) - 80) / 130;
      return towerH - 2 - (towerH - 18) * Math.min(1, k);
    };
    for (const dz of [-3, 3]) {
      const pts = [];
      for (let x = -210; x <= 210; x += 4) pts.push(new THREE.Vector3(x, sag(x), dz));
      bridge.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), cableMat));
      const hang = [];
      for (let x = -76; x <= 76; x += 6) { hang.push(new THREE.Vector3(x, 15, dz), new THREE.Vector3(x, sag(x), dz)); }
      bridge.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(hang), cableMat));
    }
    bridge.position.set(70, -1.2, -135);
    bridge.rotation.y = -0.18;
    s.add(bridge);
    // birkaç küçük tekne
    const boatGeo = new THREE.BoxGeometry(6, 1.2, 2);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(boatGeo, mat(i % 2 ? '#f8fafc' : '#fca5a5'));
      b.position.set(-150 + R() * 300, -0.8, -60 - R() * 70);
      b.rotation.y = R() * Math.PI;
      s.add(b);
    }

    /* ---------------------------------------------------------- saha */
    // biçilmiş çim: açık / koyu şeritler
    const grass = canvasTex(1024, 1024, (g, w, h) => {
      const bands = 16;
      for (let i = 0; i < bands; i++) {
        g.fillStyle = i % 2 ? '#5fae3c' : '#6dbd45';
        g.fillRect(0, (i * h) / bands, w, h / bands);
      }
      for (let i = 0; i < 26000; i++) {
        const v = Math.random();
        g.fillStyle = v < 0.5 ? `rgba(30,70,20,${Math.random() * 0.18})` : `rgba(220,255,170,${Math.random() * 0.12})`;
        g.fillRect(Math.random() * w, Math.random() * h, 2, 3);
      }
    });
    grass.rotation = 0.35;
    grass.center.set(0.5, 0.5);
    const field = new THREE.Mesh(new THREE.CircleGeometry(16, 64), mat('#ffffff', { map: grass, roughness: 0.95 }));
    field.rotation.x = -Math.PI / 2;
    field.receiveShadow = true;
    s.add(field);
    // saha çemberi (mavi bant + beyaz çizgiler)
    const ring = new THREE.Mesh(new THREE.RingGeometry(16, 19, 96), mat('#1e4f9c', { roughness: 0.7 }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    ring.receiveShadow = true;
    s.add(ring);
    for (const r of [16.1, 18.9]) {
      const l = new THREE.Mesh(new THREE.RingGeometry(r - 0.06, r + 0.06, 96), new THREE.MeshBasicMaterial({ color: '#f8fafc' }));
      l.rotation.x = -Math.PI / 2;
      l.position.y = 0.02;
      s.add(l);
    }
    // turuncu dış zemin (tribün önü)
    const apron = new THREE.Mesh(new THREE.RingGeometry(19, 23, 96), mat('#e8a25c', { roughness: 0.9 }));
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = 0.005;
    s.add(apron);

    /* ---------------------------------------------------------- tribün + seyirci */
    // deniz tarafı (−z, ±55°) açık: cam korkuluk; geri kalanı basamaklı tribün
    const openA = Math.PI / 2, openW = 0.95; // açı: −z yönü = −π/2 (x = cos, z = sin)
    const isOpen = (a) => Math.abs(Math.atan2(Math.sin(a + openA), Math.cos(a + openA))) < openW;
    const tiers = 6;
    const stepMat = mat('#f1f5f9', { roughness: 0.85 });
    const stepGeo = new THREE.BoxGeometry(1, 1, 1);
    const segs = 90;
    const steps = new THREE.InstancedMesh(stepGeo, stepMat, segs * tiers);
    let si = 0;
    const seats = [];
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      if (isOpen(a)) continue;
      for (let t = 0; t < tiers; t++) {
        const r = 24 + t * 1.1, y = 0.35 + t * 0.55;
        const arc = (Math.PI * 2 * r) / segs;
        p.set(Math.cos(a) * r, y / 2, Math.sin(a) * r);
        q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
        sc.set(1.15, y, arc + 0.05);
        m4.compose(p, q, sc);
        steps.setMatrixAt(si++, m4);
        seats.push({ a, r: r - 0.25, y, t });
      }
    }
    steps.count = si;
    steps.receiveShadow = true;
    s.add(steps);
    // arka duvar (tribünün tepesinde renkli bant)
    const wallTex = canvasTex(1024, 64, (g, w, h) => {
      g.fillStyle = '#0ea5e9'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f8fafc'; g.fillRect(0, h * 0.75, w, h * 0.25);
      g.font = '900 34px system-ui, sans-serif'; g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
      for (let x = 30; x < w; x += 512) g.fillText('SALLA SPOR', x, h * 0.38);
    }, [-5, 1]); // içeriden bakılıyor: yazı ters görünmesin
    // silindir açısı θ: x = r·sin θ, z = r·cos θ; deniz tarafı (−z) θ = π
    const back = new THREE.Mesh(new THREE.CylinderGeometry(31, 31, 2.2, 96, 1, true, Math.PI + openW, Math.PI * 2 - openW * 2), mat('#ffffff', { map: wallTex, side: THREE.BackSide, roughness: 0.8 }));
    back.position.y = 3.9;
    s.add(back);
    // açık tarafta cam korkuluk + alçak duvar
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(23.2, 23.2, 1.2, 48, 1, true, Math.PI - openW, openW * 2),
      new THREE.MeshStandardMaterial({ color: '#bae6fd', transparent: true, opacity: 0.25, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.y = 0.9;
    s.add(glass);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(23.2, 0.06, 6, 64, openW * 2), mat('#e2e8f0', { metalness: 0.6, roughness: 0.3 }));
    rail.rotation.x = Math.PI / 2;               // xy düzlemi → xz (y → z)
    rail.rotation.z = Math.PI / 2 - openW;       // yayın ortası −z'ye gelsin
    rail.position.y = 1.5;
    s.add(rail);
    const curb = new THREE.Mesh(new THREE.CylinderGeometry(23.2, 23.2, 0.35, 48, 1, true, Math.PI - openW, openW * 2), mat('#e8a25c'));
    curb.position.y = 0.17;
    s.add(curb);

    // seyirci: gövde (kapsül) + kafa (küre), örnekli
    const fill = quality > 0.5 ? 0.62 : 0.4;
    const crowdSeats = seats.filter(() => R() < fill);
    const bodyGeo = new THREE.CapsuleGeometry(0.2, 0.32, 3, 8);
    const headGeo = new THREE.SphereGeometry(0.15, 10, 8);
    const hairGeo = new THREE.SphereGeometry(0.16, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2);
    const nC = crowdSeats.length;
    this.bodies = new THREE.InstancedMesh(bodyGeo, mat('#ffffff', { roughness: 0.8 }), nC);
    this.heads = new THREE.InstancedMesh(headGeo, mat('#ffffff', { roughness: 0.7 }), nC);
    this.hairs = new THREE.InstancedMesh(hairGeo, mat('#ffffff', { roughness: 0.9 }), nC);
    this.crowd = crowdSeats.map((c, i) => {
      const col = new THREE.Color(SHIRTS[(R() * SHIRTS.length) | 0]);
      this.bodies.setColorAt(i, col);
      this.heads.setColorAt(i, new THREE.Color(SKINS[(R() * SKINS.length) | 0]));
      this.hairs.setColorAt(i, new THREE.Color(HAIRS[(R() * HAIRS.length) | 0]));
      return { x: Math.cos(c.a) * c.r, z: Math.sin(c.a) * c.r, y: c.y, ph: R() * 6.28, amp: 0.5 + R() * 0.8, i, a: c.a };
    });
    this.bodies.castShadow = false;
    s.add(this.bodies, this.heads, this.hairs);
    this.updateCrowd(0);

    // köşelerde bayrak direkleri
    const poleMat = mat('#e2e8f0', { metalness: 0.5, roughness: 0.4 });
    const flagCols = ['#ef4444', '#f8fafc', '#0ea5e9', '#facc15'];
    this.flags = [];
    for (let i = 0; i < 4; i++) {
      const a = Math.PI * 0.25 + i * Math.PI * 0.5;
      if (isOpen(a)) continue;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 9, 8), poleMat);
      pole.position.set(Math.cos(a) * 31.5, 4.5, Math.sin(a) * 31.5);
      s.add(pole);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 1.1, 8, 1), mat(flagCols[i], { side: THREE.DoubleSide, roughness: 0.8 }));
      flag.position.set(pole.position.x, 8.3, pole.position.z);
      flag.geometry.translate(0.9, 0, 0);
      s.add(flag);
      this.flags.push(flag);
    }
  }

  updateCrowd(dt) {
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const hype = this.cheer;
    for (const c of this.crowd) {
      const bounce = Math.max(0, Math.sin(this.time * (hype > 0.05 ? 10 : 1.6) * c.amp + c.ph)) * (0.03 + hype * 0.32);
      q.setFromAxisAngle(up, -c.a - Math.PI / 2);
      p.set(c.x, c.y + 0.36 + bounce, c.z);
      m4.compose(p, q, sc);
      this.bodies.setMatrixAt(c.i, m4);
      p.y += 0.43;
      m4.compose(p, q, sc);
      this.heads.setMatrixAt(c.i, m4);
      p.y += 0.03;
      m4.compose(p, q, sc);
      this.hairs.setMatrixAt(c.i, m4);
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    this.heads.instanceMatrix.needsUpdate = true;
    this.hairs.instanceMatrix.needsUpdate = true;
    void dt;
  }

  update(dt) {
    this.time += dt;
    this.cheer = Math.max(0, this.cheer - dt * 0.5);
    this.seaMat.uniforms.time.value = this.time;
    for (const [i, f] of this.flags.entries()) f.rotation.y = Math.sin(this.time * 2.2 + i) * 0.25;
    this.crowdT = (this.crowdT || 0) + dt;
    if (this.crowdT > 1 / 30) { this.crowdT = 0; this.updateCrowd(dt); }
  }
}
