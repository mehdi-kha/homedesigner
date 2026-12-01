// Builders paramétriques. Tout est en cm, dans le repère local de l'objet :
// origine = centre de l'emprise au sol, +y = haut, +z = face avant, +x = droite (vu de face).
// Chaque builder reçoit l'objet JSON et renvoie { body, anchorY, setHeight? }
//   body    : Object3D contenant la géométrie (remplaçable par un .glb)
//   anchorY : hauteur où se posent les enfants ("parent": "...")
import * as THREE from 'three';

const matCache = new Map();
export function mat(color = '#cccccc', opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) {
    matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...opts }));
  }
  return matCache.get(key);
}

function box(w, h, d, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
function cyl(rTop, rBot, h, material, x = 0, y = 0, z = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, seg), material);
  m.position.set(x, y + h / 2, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
const D = (o) => ({ w: o.dims?.w ?? 50, d: o.dims?.d ?? 50, h: o.dims?.h ?? 50 });

const builders = {
  box(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    g.add(box(w, h, d, mat(o.color, matOpts(o))));
    return { body: g, anchorY: h };
  },

  cylinder(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    g.add(cyl(w / 2, w / 2, h, mat(o.color, matOpts(o)), 0, 0, 0, 40));
    return { body: g, anchorY: h };
  },

  rug(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const m = box(w, h, d, mat(o.color, { roughness: 1 }));
    m.castShadow = false;
    g.add(m);
    return { body: g, anchorY: h };
  },

  kallax(o) {
    const { w, d, h } = D(o);
    const n = o.grid ?? 5;
    const T = 3.8, t = 1.6;
    const m = mat(o.color, { roughness: 0.55 });
    const g = new THREE.Group();
    g.add(box(T, h, d, m, -w / 2 + T / 2));
    g.add(box(T, h, d, m, w / 2 - T / 2));
    g.add(box(w - 2 * T, T, d, m, 0, 0));
    g.add(box(w - 2 * T, T, d, m, 0, h - T));
    const iw = w - 2 * T, ih = h - 2 * T;
    for (let i = 1; i < n; i++) {
      g.add(box(t, ih, d - 0.5, m, -iw / 2 + (iw * i) / n, T));
      g.add(box(iw, t, d - 0.5, m, 0, T + (ih * i) / n - t / 2));
    }
    return { body: g, anchorY: h };
  },

  desk(o) {
    const { w, d } = D(o);
    const top = 2.5;
    const g = new THREE.Group();
    const topM = mat(o.color, { roughness: 0.6 });
    const legM = mat(o.legColor ?? '#2a2a2a', { roughness: 0.5, metalness: 0.3 });
    const plate = box(w, top, d, topM);
    g.add(plate);
    const legX = w / 2 - 18;
    const legs = [], feet = [];
    for (const sx of [-1, 1]) {
      const leg = box(7, 1, 5, legM, sx * legX, 0, -4);
      legs.push(leg); g.add(leg);
      const foot = box(6, 3, d - 6, legM, sx * legX, 0, 0);
      feet.push(foot); g.add(foot);
    }
    const beam = box(2 * legX, 4, 4, legM, 0, 0, -4);
    g.add(beam);
    const setHeight = (H) => {
      plate.position.y = H - top / 2;
      for (const leg of legs) { leg.scale.y = H - top - 3; leg.position.y = 3 + (H - top - 3) / 2; }
      beam.position.y = H - top - 2;
    };
    setHeight(o.dims?.h ?? 72);
    return { body: g, anchorY: o.dims?.h ?? 72, setHeight };
  },

  chair(o) {
    const { w, d, h } = D(o);
    const seatH = o.seatHeight ?? 48;
    const m = mat(o.color, { roughness: 0.9 });
    const dark = mat('#1a1a1a', { roughness: 0.5, metalness: 0.4 });
    const g = new THREE.Group();
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const arm = box(w / 2 - 4, 3, 4, dark);
      arm.position.set(Math.cos(a) * (w / 4), 6, Math.sin(a) * (w / 4));
      arm.rotation.y = -a;
      g.add(arm);
      const wheel = new THREE.Mesh(new THREE.SphereGeometry(3, 12, 8), dark);
      wheel.position.set(Math.cos(a) * (w / 2 - 4), 3, Math.sin(a) * (w / 2 - 4));
      wheel.castShadow = true;
      g.add(wheel);
    }
    g.add(cyl(2.5, 2.5, seatH - 14, dark, 0, 8));
    g.add(box(w * 0.78, 8, d * 0.72, m, 0, seatH - 8, 2));
    const back = box(w * 0.7, h - seatH - 6, 7, m, 0, seatH + 4, -d * 0.36 + 3);
    back.rotation.x = -0.1;
    g.add(back);
    for (const sx of [-1, 1]) {
      g.add(box(4, 3, d * 0.45, dark, sx * w * 0.4, seatH + 18, 0));
      g.add(box(3, 18, 3, dark, sx * w * 0.4, seatH, -2));
    }
    return { body: g, anchorY: seatH };
  },

  monitor(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    g.add(box(w, h, d, mat(o.color, { roughness: 0.4 })));
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(w - 1.4, h - 2.2),
      mat('#0e1013', { roughness: 0.15, metalness: 0.1, emissive: '#1a2230', emissiveIntensity: 0.4 }));
    screen.position.set(0, h / 2 + 0.4, d / 2 + 0.05);
    g.add(screen);
    g.add(box(10, 10, 3, mat('#222'), 0, h / 2 - 5, -d / 2 - 1.5));
    return { body: g, anchorY: h };
  },

  monitorArm(o) {
    const { w, h } = D(o);
    const m = mat(o.color, { roughness: 0.4, metalness: 0.5 });
    const g = new THREE.Group();
    g.add(box(8, 2, 10, m));
    g.add(cyl(2, 2, h, m));
    for (const sx of [-1, 1]) {
      const arm = box(w / 2 - 10, 2.5, 3, m, sx * (w / 4 - 2), h * 0.55, 0);
      g.add(arm);
    }
    return { body: g, anchorY: h };
  },

  laptop(o) {
    const { w, d, h } = D(o);
    const m = mat(o.color, { roughness: 0.35, metalness: 0.6 });
    const g = new THREE.Group();
    g.add(box(w, h, d, m));
    const kb = new THREE.Mesh(new THREE.PlaneGeometry(w - 4, d * 0.45), mat('#2a2a2a'));
    kb.rotation.x = -Math.PI / 2; kb.position.set(0, h + 0.05, -d * 0.1);
    g.add(kb);
    const hinge = new THREE.Group();
    hinge.position.set(0, h, -d / 2);
    hinge.rotation.x = -(o.screenAngle ?? 110) * Math.PI / 180 + Math.PI / 2;
    const lid = box(w, d, 0.6, m, 0, 0, -0.3);
    hinge.add(lid);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, d - 3),
      mat('#0e1013', { emissive: '#1a2230', emissiveIntensity: 0.4, roughness: 0.2 }));
    scr.position.set(0, d / 2, 0.05);
    hinge.add(scr);
    g.add(hinge);
    return { body: g, anchorY: h };
  },

  amp(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    g.add(box(w, h, d, mat(o.color, { roughness: 0.7 })));
    const grille = new THREE.Mesh(new THREE.PlaneGeometry(w - 6, h * 0.62), mat(o.grilleColor ?? '#333', { roughness: 1 }));
    grille.position.set(0, h * 0.38, d / 2 + 0.05);
    g.add(grille);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(w - 6, h * 0.16), mat('#111', { roughness: 0.4 }));
    panel.position.set(0, h * 0.82, d / 2 + 0.05);
    g.add(panel);
    g.add(box(w * 0.35, 2, 3, mat('#111'), 0, h, 0));
    return { body: g, anchorY: h };
  },

  projector(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    g.add(box(w, h, d, mat(o.color, { roughness: 0.5 })));
    const lens = cyl(2.6, 2.6, 2, mat('#111', { roughness: 0.2 }));
    lens.rotation.x = Math.PI / 2; lens.position.set(w * 0.22, h / 2, d / 2 + 1);
    g.add(lens);
    return { body: g, anchorY: h, lens: new THREE.Vector3(w * 0.22, h / 2, d / 2 + 2) };
  },

  projection(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: o.color ?? '#fff', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide }));
    p.position.y = h / 2;
    g.add(p);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)),
      new THREE.LineBasicMaterial({ color: '#ffffff' }));
    edge.position.y = h / 2;
    g.add(edge);
    return { body: g, anchorY: h };
  },

  plant(o) {
    const { w, h } = D(o);
    const pd = o.potDiameter ?? 34, ph = o.potHeight ?? 32;
    const g = new THREE.Group();
    g.add(cyl(pd / 2, pd * 0.4, ph, mat(o.potColor ?? '#ddd', { roughness: 0.9 }), 0, 0, 0, 32));
    const soil = new THREE.Mesh(new THREE.CircleGeometry(pd / 2 - 1.5, 24), mat('#3b2f25'));
    soil.rotation.x = -Math.PI / 2; soil.position.y = ph - 2; g.add(soil);
    const leafM = mat(o.color, { roughness: 0.7, side: THREE.DoubleSide });
    const stemM = mat('#4d6b3c');
    const count = 11;
    for (let i = 0; i < count; i++) {
      const a = i * 2.39996; // angle d'or : répartition déterministe
      const t = (i + 0.5) / count;
      const size = Math.min(24, w * 0.2) * (0.6 + 0.4 * Math.sin(t * Math.PI));
      const reach = (w / 2 - size) * (0.5 + 0.5 * Math.sin(t * Math.PI));
      const top = ph + (h - ph) * (0.45 + 0.5 * t);
      const tip = new THREE.Vector3(Math.cos(a) * reach, top, Math.sin(a) * reach);
      const base = new THREE.Vector3(0, ph - 2, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.8, base.distanceTo(tip), 6), stemM);
      stem.position.copy(base).lerp(tip, 0.5);
      stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(base).normalize());
      stem.castShadow = true;
      g.add(stem);
      const leaf = new THREE.Mesh(new THREE.CircleGeometry(size, 14), leafM);
      leaf.scale.set(1, 0.8, 1);
      leaf.position.copy(tip);
      leaf.lookAt(tip.x * 2, top + 30, tip.z * 2);
      leaf.rotateX(-0.9);
      leaf.castShadow = true; leaf.receiveShadow = true;
      g.add(leaf);
    }
    return { body: g, anchorY: h };
  },

  shelf(o) {
    const { w, d, h } = D(o);
    const n = o.levels ?? 3, t = 1.8;
    const m = mat(o.color, { roughness: 0.6 });
    const g = new THREE.Group();
    g.add(box(t, h, d, m, -w / 2 + t / 2));
    g.add(box(t, h, d, m, w / 2 - t / 2));
    for (let i = 0; i <= n; i++) g.add(box(w - 2 * t, t, d, m, 0, i === 0 ? 4 : ((h - t) * i) / n));
    return { body: g, anchorY: h };
  },

  wallShelves(o) {
    const { w, d, h } = D(o);
    const n = o.levels ?? 3;
    const m = mat(o.color, { roughness: 0.6 });
    const g = new THREE.Group();
    const figM = [mat('#c9c3b8'), mat('#4a4a4a'), mat('#efe9df'), mat('#7a6f63')];
    for (let i = 0; i < n; i++) {
      const y = n > 1 ? (h - 2) * i / (n - 1) : 0;
      g.add(box(w, 2, d, m, 0, y));
      // quelques "figurines" pour l'ambiance
      for (let k = 0; k < 4; k++) {
        const fh = 9 + ((i * 7 + k * 3) % 8);
        g.add(cyl(2.4, 2.8, fh, figM[(i + k) % 4], -w / 2 + 10 + k * (w - 20) / 3, y + 2, 0, 10));
      }
    }
    return { body: g, anchorY: h };
  },

  guitar(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const bodyM = mat(o.color, { roughness: 0.3, metalness: 0.1 });
    const lower = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2, d, 32), bodyM);
    lower.rotation.x = Math.PI / 2; lower.position.set(0, w / 2, 0); lower.castShadow = true; g.add(lower);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.38, w * 0.38, d, 32), bodyM);
    upper.rotation.x = Math.PI / 2; upper.position.set(0, w * 0.95, 0); upper.castShadow = true; g.add(upper);
    const neckLen = h - w * 1.2 - 14;
    g.add(box(5, neckLen, 2.5, mat('#3b2a1e'), 0, w * 1.2, 0));
    g.add(box(8, 14, 2, mat('#1a1a1a'), 0, h - 14, 0));
    g.add(box(10, 3, 1, mat('#ddd'), 0, w * 0.35, d / 2));
    return { body: g, anchorY: h };
  },

  pendant(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    const shadeH = Math.min(25, h * 0.4);
    const shade = new THREE.Mesh(new THREE.ConeGeometry(w / 2, shadeH, 32, 1, true),
      mat(o.color, { roughness: 0.5, side: THREE.DoubleSide }));
    shade.position.y = shadeH / 2; shade.castShadow = true; g.add(shade);
    g.add(cyl(0.4, 0.4, h - shadeH, mat('#111'), 0, shadeH));
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(4, 16, 12),
      new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffd9a0', emissiveIntensity: 2 }));
    bulb.position.y = 3; g.add(bulb);
    const light = new THREE.PointLight('#ffe2b8', 0.6, 0, 2);
    light.position.y = 0;
    g.add(light);
    return { body: g, anchorY: h };
  },

  frame(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const m = mat(o.color, { roughness: 0.5 });
    const b = 2.5;
    g.add(box(w, b, d, m, 0, 0));
    g.add(box(w, b, d, m, 0, h - b));
    g.add(box(b, h - 2 * b, d, m, -w / 2 + b / 2, b));
    g.add(box(b, h - 2 * b, d, m, w / 2 - b / 2, b));
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * b, h - 2 * b), mat(o.posterColor ?? '#ddd', { roughness: 0.9 }));
    p.position.set(0, h / 2, d / 2 - 1);
    g.add(p);
    return { body: g, anchorY: h };
  },

  pegboard(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const tex = pegTexture();
    tex.repeat.set(w / 4, h / 4);
    const m = new THREE.MeshStandardMaterial({ color: o.color, map: tex, roughness: 0.6 });
    g.add(box(w, h, d, m));
    return { body: g, anchorY: h };
  },

  printer(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const frameM = mat(o.color, { roughness: 0.5 });
    const glass = new THREE.MeshStandardMaterial({ color: '#e8eef0', transparent: true, opacity: 0.18, roughness: 0.1, depthWrite: false });
    const e = 2;
    g.add(box(w, e, d, frameM));
    g.add(box(w, e, d, frameM, 0, h - e));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(e, h - 2 * e, e, frameM, sx * (w - e) / 2, e, sz * (d - e) / 2));
    const panes = [
      [w, h, 0, 0, d / 2], [w, h, 0, 0, -d / 2], [d, h, Math.PI / 2, -w / 2, 0], [d, h, Math.PI / 2, w / 2, 0],
    ];
    for (const [pw, ph, ry, px, pz] of panes) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), glass);
      p.rotation.y = ry; p.position.set(px, h / 2, pz); g.add(p);
    }
    const pm = mat('#3c3c3c', { roughness: 0.5 });
    g.add(box(w * 0.65, 8, d * 0.65, pm, 0, e));
    g.add(box(w * 0.6, 1, d * 0.5, mat('#888'), 0, e + 14));
    for (const sx of [-1, 1]) g.add(box(3, h * 0.6, 3, pm, sx * w * 0.3, e + 8, -d * 0.25));
    g.add(box(w * 0.63, 3, 3, pm, 0, e + 8 + h * 0.45, -d * 0.25));
    return { body: g, anchorY: h };
  },

  gltf(o) {
    // Boîte fil de fer en attendant le chargement du modèle
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)),
      new THREE.LineBasicMaterial({ color: o.color ?? '#888' }));
    wire.position.y = h / 2;
    g.add(wire);
    return { body: g, anchorY: h };
  },
};

function matOpts(o) {
  const m = o.material ?? {};
  const out = {};
  if (m.roughness != null) out.roughness = m.roughness;
  if (m.metalness != null) out.metalness = m.metalness;
  if (m.opacity != null && m.opacity < 1) { out.transparent = true; out.opacity = m.opacity; }
  return out;
}

let _peg;
function pegTexture() {
  if (_peg) return _peg.clone();
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, 32, 32);
  x.fillStyle = '#555555'; x.fillRect(13, 9, 6, 14);
  _peg = new THREE.CanvasTexture(c);
  _peg.wrapS = _peg.wrapT = THREE.RepeatWrapping;
  _peg.colorSpace = THREE.SRGBColorSpace;
  return _peg.clone();
}

export function buildObject(o) {
  const b = builders[o.type];
  if (!b) throw new Error(`Type inconnu "${o.type}" pour l'objet "${o.id}". Types : ${Object.keys(builders).join(', ')}`);
  return b(o);
}
export const objectTypes = Object.keys(builders);
