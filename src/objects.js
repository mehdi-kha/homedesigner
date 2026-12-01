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

  // Tapis. "pattern" : "waves" (relief ondulé ton sur ton) | "maze" (motif graphique, patternColor) ; sinon uni.
  rug(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    let rm = mat(o.color, { roughness: 1 });
    if (o.pattern) {
      const tex = rugTexture(o);
      rm = new THREE.MeshStandardMaterial({ map: tex, bumpMap: tex, bumpScale: 1.5, roughness: 1 });
    }
    const m = box(w, h, d, rm);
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
    // Contenu des cases : "fill" = une chaîne par rangée (du haut vers le bas), un caractère par colonne
    //   b = livres · k = boîte tissu (binColor) · d = petits objets · . = vide
    if (o.fill) {
      const cw = iw / n, ch = ih / n, rnd = seeded(o.id);
      o.fill.forEach((row, r) => [...row].forEach((code, c) => {
        const rb = n - 1 - r;
        const x0 = -iw / 2 + cw * c + t / 2, y0 = T + ch * rb + (rb > 0 ? t / 2 : 0);
        const cellW = cw - t, cellH = ch - t;
        if (code === 'b') g.add(bookRow(cellW - 1, cellH * 0.92, d * 0.75, rnd, x0 + 0.5, y0, -d / 2 + d * 0.75 / 2 + 1, o.bookColors));
        else if (code === 'k') {
          const bin = box(cellW - 1.5, cellH - 1, d - 4, mat(o.binColor ?? '#1b1b1b', { roughness: 1 }), x0 + cellW / 2, y0, 0.5);
          g.add(bin);
          const hole = new THREE.Mesh(new THREE.PlaneGeometry(9, 2.5), mat('#0a0a0a'));
          hole.position.set(x0 + cellW / 2, y0 + cellH * 0.8, d / 2 - 1.4); g.add(hole);
        } else if (code === 'd') {
          g.add(bookRow(cellW * 0.4, cellH * 0.8, d * 0.7, rnd, x0 + 1, y0, -2, o.bookColors));
          g.add(cyl(4, 5, cellH * 0.45, mat(['#e9e1d3', '#3b3b3b', '#c9b79c'][Math.floor(rnd() * 3)], { roughness: 0.5 }), x0 + cellW * 0.72, y0, 2, 16));
        }
      }));
    }
    return { body: g, anchorY: h };
  },

  // Rangée de livres posée (dims : w = longueur de la rangée, h = hauteur max, d = profondeur)
  books(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    g.add(bookRow(w, h, d, seeded(o.id), -w / 2, 0, 0, o.bookColors));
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

  // Guitare électrique (corps double pan coupé). "stand": true = posée sur un stand au sol (sinon accrochée : y = bas du corps).
  guitar(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const gt = new THREE.Group();
    const bodyM = mat(o.color, { roughness: 0.25, metalness: 0.15 });
    const bd = Math.min(d, 5);
    const s = new THREE.Shape();
    const r = w / 2;
    s.moveTo(0, 0);
    s.bezierCurveTo(r * 1.15, 0, r * 1.05, r * 0.9, r * 0.62, r * 1.05);
    s.bezierCurveTo(r * 0.85, r * 1.35, r * 0.75, r * 1.75, r * 0.42, r * 2.05);   // corne droite
    s.bezierCurveTo(r * 0.3, r * 1.7, r * 0.2, r * 1.55, 0, r * 1.55);
    s.bezierCurveTo(-r * 0.25, r * 1.55, -r * 0.3, r * 1.75, -r * 0.5, r * 1.85);  // corne gauche (plus courte)
    s.bezierCurveTo(-r * 0.8, r * 1.5, -r * 0.8, r * 1.2, -r * 0.62, r * 1.05);
    s.bezierCurveTo(-r * 1.05, r * 0.9, -r * 1.15, 0, 0, 0);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: bd, bevelEnabled: true, bevelSize: 0.8, bevelThickness: 0.8, bevelSegments: 2 }), bodyM);
    body.position.z = -bd / 2; body.castShadow = true; gt.add(body);
    const neckLen = h - r * 1.5 - 17;
    gt.add(box(4.8, neckLen, 2.2, mat('#2a1c14', { roughness: 0.6 }), 0, r * 1.5, bd / 2 - 1));
    const head = box(8, 17, 1.6, mat(o.color, { roughness: 0.3 }), 1.5, h - 17, bd / 2 - 1.5);
    head.rotation.z = -0.12; gt.add(head);
    const chrome = mat('#c9c9c9', { roughness: 0.25, metalness: 0.9 });
    for (const py of [0.55, 0.95]) gt.add(box(8, 3.5, 1, mat('#111'), 0, r * py, bd / 2 + 0.6));
    gt.add(box(7, 2, 1, chrome, 0, r * 0.3, bd / 2 + 0.6));
    for (let k = 0; k < 2; k++) gt.add(cyl(1.1, 1.1, 1.5, chrome, r * 0.55, r * (0.25 + k * 0.28), bd / 2 + 0.3).rotateX(Math.PI / 2));
    if (o.stand) {
      gt.position.y = 9; gt.rotation.x = -0.22;
      const st = mat('#151515', { roughness: 0.5, metalness: 0.4 });
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094 + Math.PI / 2, leg = box(1.5, 1.5, 26, st, 0, 1, 0);
        leg.position.set(Math.cos(a) * 9, 1, Math.sin(a) * 9 - 6); leg.rotation.y = -a + Math.PI / 2; g.add(leg);
      }
      const post = box(2, h * 0.62, 2, st, 0, 0, -8); post.rotation.x = -0.22; g.add(post);
      g.add(box(w * 0.75, 2.5, 6, st, 0, 10, 1));
    }
    g.add(gt);
    return { body: g, anchorY: h };
  },

  // Housse de guitare rembourrée (posée contre le mur : utiliser "tilt")
  gigBag(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#141414', { roughness: 1 });
    const lower = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), m);
    lower.scale.set(w / 2, h * 0.24, d / 2); lower.position.y = h * 0.24; lower.castShadow = true; g.add(lower);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.16, w * 0.3, h * 0.55, 16), m);
    neck.scale.z = d / (w * 0.5); neck.position.y = h * 0.42 + h * 0.275; neck.castShadow = true; g.add(neck);
    if (o.accentColor) {
      const zip = new THREE.Mesh(new THREE.TorusGeometry(1, 0.03, 6, 40), mat(o.accentColor));
      zip.scale.set(w / 2 * 0.98, h * 0.235, 1); zip.position.set(0, h * 0.24, d / 2 * 0.2); g.add(zip);
    }
    return { body: g, anchorY: h };
  },

  // Clavier MIDI. "upright": true = debout sur sa tranche (dims : w = longueur, d = profondeur, h = épaisseur)
  synth(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group(), k = new THREE.Group();
    k.add(box(w, h, d, mat(o.color ?? '#161616', { roughness: 0.5 })));
    const nKeys = o.keys ?? 25, kw = (w - 16) / nKeys;
    const white = mat('#f3f3f0', { roughness: 0.4 }), black = mat('#0b0b0b', { roughness: 0.4 });
    for (let i = 0; i < nKeys; i++) k.add(box(kw - 0.3, 0.8, d * 0.55, white, -w / 2 + 12 + kw * (i + 0.5), h, d / 2 - d * 0.28));
    for (let i = 0; i < nKeys; i++) if ([1, 3, 6, 8, 10].includes(i % 12)) k.add(box(kw * 0.6, 1.6, d * 0.33, black, -w / 2 + 12 + kw * i, h, d / 2 - d * 0.38));
    for (let i = 0; i < 4; i++) k.add(cyl(0.9, 0.9, 1.2, mat('#444'), -w / 2 + 3 + (i % 2) * 4, h, -d / 2 + 4 + Math.floor(i / 2) * 4));
    if (o.upright) {
      // debout sur la tranche : longueur verticale, touches vers l'avant (+z), dos à z = 0
      k.rotation.x = Math.PI / 2;
      const up = new THREE.Group();
      up.add(k); up.rotation.z = Math.PI / 2; up.position.y = w / 2;
      g.add(up);
      return { body: g, anchorY: w };
    }
    g.add(k);
    return { body: g, anchorY: o.upright ? w : h };
  },

  // Plante retombante (pothos) : pot + feuillage + lianes qui tombent vers l'avant (trail = longueur)
  trailingPlant(o) {
    const { w, h } = D(o);
    const pd = o.potDiameter ?? 16, ph = o.potHeight ?? 14;
    const g = new THREE.Group();
    g.add(cyl(pd / 2, pd * 0.38, ph, mat(o.potColor ?? '#b4603a', { roughness: 0.9 }), 0, 0, 0, 24));
    const leafM = mat(o.color ?? '#4f7a35', { roughness: 0.6, side: THREE.DoubleSide });
    const leafM2 = mat('#9fb877', { roughness: 0.6, side: THREE.DoubleSide });
    const rnd = seeded(o.id);
    const leaf = (p, s) => {
      const l = new THREE.Mesh(new THREE.CircleGeometry(s, 8), rnd() > 0.6 ? leafM2 : leafM);
      l.scale.set(0.8, 1, 1); l.position.copy(p);
      l.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); l.castShadow = true; g.add(l);
    };
    for (let i = 0; i < 14; i++) leaf(new THREE.Vector3((rnd() - 0.5) * w * 0.6, ph + rnd() * (h - ph), (rnd() - 0.5) * w * 0.6), 3.5);
    const vines = o.vines ?? 4, trail = o.trail ?? 60;
    const stemM = mat('#5d7a3a');
    for (let v = 0; v < vines; v++) {
      const sx = (v - (vines - 1) / 2) * (w / vines);
      const pts = [new THREE.Vector3(sx * 0.3, ph, pd / 2 - 2), new THREE.Vector3(sx, ph + 2, pd / 2 + 8),
        new THREE.Vector3(sx * 1.2, ph - trail * 0.5, (o.overhang ?? 20) + 2), new THREE.Vector3(sx * 1.3, ph - trail * (0.7 + 0.3 * rnd()), (o.overhang ?? 20) + 4)];
      const curve = new THREE.CatmullRomCurve3(pts);
      g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.3, 4), stemM));
      for (let i = 1; i <= 9; i++) leaf(curve.getPoint(i / 10).add(new THREE.Vector3(1.5 * (i % 2 ? 1 : -1), 0, 1)), 3);
    }
    return { body: g, anchorY: ph };
  },

  // Petite sculpture : style "wire" (polyèdre fil de fer, impression 3D) ou "lowpoly" (facettes pleines)
  sculpture(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    const geo = new THREE.IcosahedronGeometry(1, o.detail ?? 0);
    let m;
    if (o.style === 'wire') m = new THREE.LineSegments(new THREE.WireframeGeometry(geo), new THREE.LineBasicMaterial({ color: o.color ?? '#111' }));
    else { m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: o.color ?? '#c9a24a', metalness: o.metal ?? 0.6, roughness: 0.35, flatShading: true })); m.castShadow = true; }
    m.scale.set(w / 2, h / 2, (o.dims?.d ?? w) / 2); m.position.y = h / 2;
    g.add(m);
    return { body: g, anchorY: h };
  },

  // Lampe de bureau barre LED
  deskLamp(o) {
    const { w, h } = D(o);
    const m = mat(o.color ?? '#151515', { roughness: 0.4, metalness: 0.3 });
    const g = new THREE.Group();
    g.add(box(14, 1.5, 14, m));
    g.add(box(1.6, h, 1.6, m, 0, 0, -4));
    const head = box(w, 1.5, 4, m, w / 2 - 4, h - 1, -4);
    g.add(head);
    const led = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, 2.5),
      new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff3dc', emissiveIntensity: 0.8 }));
    led.rotation.x = Math.PI / 2; led.position.set(w / 2 - 4, h - 1.1, -4); g.add(led);
    return { body: g, anchorY: h };
  },

  // Imprimante 3D ouverte (type "bedslinger" : plateau mobile + portique + bobine)
  printer3d(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const dark = mat(o.color ?? '#1e1e1e', { roughness: 0.5 }), metal = mat('#9a9a9a', { metalness: 0.7, roughness: 0.3 });
    g.add(box(w, 6, d, dark));
    g.add(box(w * 0.75, 1, d * 0.75, mat('#2c2c2c', { roughness: 0.3, metalness: 0.4 }), 0, 8, 2));
    g.add(box(4, h - 12, 4, dark, -w / 2 + 3, 6, -d / 2 + 4));
    g.add(box(w * 0.85, 3, 3, metal, -w * 0.05, h * 0.55, -d / 2 + 4));
    g.add(box(6, 7, 6, dark, w * 0.1, h * 0.5, -d / 2 + 7));
    const spool = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 6, 24), mat(o.spoolColor ?? '#1a1a1a', { roughness: 0.6 }));
    spool.rotation.z = Math.PI / 2; spool.position.set(-w / 2 + 3, h - 4, -d / 2 + 4); spool.castShadow = true; g.add(spool);
    return { body: g, anchorY: 6 };
  },

  // Imprimante laser / multifonction
  laserPrinter(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#efefec', { roughness: 0.5 });
    g.add(box(w, h * 0.7, d, m));
    g.add(box(w, h * 0.3, d * 0.85, m, 0, h * 0.7, -d * 0.075));
    g.add(box(w * 0.7, 0.4, d * 0.5, mat('#ffffff'), 0, h * 0.7, d * 0.1));
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.8, 2), mat('#2a2a2a'));
    slot.position.set(0, h * 0.25, d / 2 + 0.05); g.add(slot);
    g.add(box(w * 0.25, 1, 4, mat('#3a3a3a'), w * 0.3, h - 0.5, d * 0.25));
    return { body: g, anchorY: h };
  },

  // Sac posé au sol : style "plastic" (translucide froissé) ou "paper" (kraft / couleur, anses)
  bag(o) {
    const { w, d, h } = D(o);
    const g = new THREE.Group();
    const plastic = o.style === 'plastic';
    const m = new THREE.MeshStandardMaterial({ color: o.color ?? (plastic ? '#f2f2f2' : '#e9c331'), roughness: plastic ? 0.4 : 0.9,
      transparent: plastic, opacity: plastic ? 0.85 : 1 });
    const geo = new THREE.BoxGeometry(w, h, d, 4, 4, 2);
    if (plastic) { const p = geo.attributes.position; const rnd = seeded(o.id); for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) * (0.9 + rnd() * 0.2), p.getY(i), p.getZ(i) * (0.85 + rnd() * 0.3)); geo.computeVertexNormals(); }
    const b = new THREE.Mesh(geo, m); b.position.y = h / 2; b.castShadow = true; g.add(b);
    for (const sx of [-1, 1]) {
      const handle = new THREE.Mesh(new THREE.TorusGeometry(w * 0.18, 0.4, 6, 16, Math.PI), plastic ? m : mat('#e9c331'));
      handle.position.set(sx * w * 0.15, h, 0); g.add(handle);
    }
    return { body: g, anchorY: h };
  },

  // Étagère échelle : montants métal (frameColor) légèrement inclinés, tablettes bois (color), plus profondes en bas.
  ladderShelf(o) {
    const { w, d, h } = D(o);
    const n = o.levels ?? 5, t = 2.2, u = 3;
    const wood = mat(o.color, { roughness: 0.7 });
    const metal = mat(o.frameColor ?? '#1a1a1a', { roughness: 0.5, metalness: 0.3 });
    const g = new THREE.Group();
    const top = Math.max(12, d * 0.35);
    const lean = Math.atan2(d - top, h); // montants : pied à l'avant, tête contre le mur
    for (const sx of [-1, 1]) {
      const len = Math.hypot(h, d - top);
      const up = new THREE.Mesh(new THREE.BoxGeometry(u, len, u), metal);
      // pied à l'avant (z = d/2), tête contre le mur (z = -d/2 + top) : milieu en z = top/2
      up.position.set(sx * (w / 2 - u / 2), h / 2, top / 2);
      up.rotation.x = -lean;
      up.castShadow = true; g.add(up);
    }
    for (let i = 0; i < n; i++) {
      const y = 4 + (h - 14) * i / (n - 1);
      const depth = d - (d - top) * (y / h);
      g.add(box(w - 2 * u, t, depth, wood, 0, y, -d / 2 + depth / 2));
    }
    return { body: g, anchorY: 4 + (h - 14) + t }; // objets posés sur la tablette du haut
  },

  // Lampe à poser : pied (baseColor) + abat-jour (color) "mushroom" (dôme opalin) ou "drum" (cylindre).
  lamp(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    const baseM = mat(o.baseColor ?? '#4a2f1d', { roughness: 0.5 });
    const shadeM = new THREE.MeshStandardMaterial({ color: o.color ?? '#f2ebdd', emissive: o.glow ?? '#ffd9a8',
      emissiveIntensity: o.glowIntensity ?? 0.35, roughness: o.material?.roughness ?? 0.6 });
    if (o.shape === 'globe') {
      // globe lumineux posé sur un petit socle
      const r = w / 2;
      g.add(cyl(r * 0.45, r * 0.55, Math.max(2, h - 2 * r), baseM, 0, 0, 0, 24));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), shadeM);
      ball.position.y = h - r; g.add(ball);
    } else if (o.shape === 'drum') {
      const sh = h * 0.4;
      g.add(cyl(w * 0.12, w * 0.18, h - sh, baseM));
      const s = cyl(w / 2, w / 2, sh, shadeM, 0, h - sh, 0, 32); s.material = shadeM; g.add(s);
    } else {
      const r = w / 2;
      g.add(cyl(r * 0.45, r * 0.6, h - r, baseM, 0, 0, 0, 32));
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), shadeM);
      dome.position.y = h - r; dome.castShadow = true; g.add(dome);
    }
    const light = new THREE.PointLight(o.lightColor ?? '#ffd6a0', o.light ?? 0.5, 250, 2);
    light.position.y = h * 0.8; g.add(light);
    return { body: g, anchorY: h };
  },

  // Vase + tiges séchées (pampa) : potColor/potHeight/potDiameter pour le vase, color pour les plumets.
  vase(o) {
    const { w, h } = D(o);
    const pd = o.potDiameter ?? 11, ph = o.potHeight ?? 26;
    const g = new THREE.Group();
    g.add(cyl(pd / 2, pd / 2 * 0.9, ph, mat(o.potColor ?? '#f1ede6', { roughness: 0.4 }), 0, 0, 0, 32));
    const stemM = mat(o.stemColor ?? '#b59a72', { roughness: 0.9 });
    const plumeM = mat(o.color ?? '#e6d6b8', { roughness: 1 });
    const n = o.stems ?? 7;
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996, spread = (w / 2) * (0.4 + 0.6 * ((i % 3) / 2));
      const tip = new THREE.Vector3(Math.cos(a) * spread, h - (i % 4) * 6, Math.sin(a) * spread * 0.6);
      const base = new THREE.Vector3(0, ph - 3, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.35, base.distanceTo(tip), 5), stemM);
      stem.position.copy(base).lerp(tip, 0.5);
      stem.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(base).normalize());
      g.add(stem);
      const plume = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), plumeM);
      plume.scale.set(1, 3, 1); plume.position.copy(tip);
      plume.quaternion.copy(stem.quaternion);
      plume.castShadow = true; g.add(plume);
    }
    return { body: g, anchorY: ph };
  },

  // Voilage : tissu plissé translucide, accroché en haut (y = bas du tissu).
  curtain(o) {
    const { w, h } = D(o);
    const folds = o.folds ?? Math.round(w / 12);
    const geo = new THREE.PlaneGeometry(w, h, folds * 6, 1);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / w) * folds * Math.PI * 2) * 2.5);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: o.color ?? '#efe8dc', transparent: true,
      opacity: o.material?.opacity ?? 0.6, roughness: 1, side: THREE.DoubleSide, depthWrite: false }));
    m.position.y = h / 2;
    const g = new THREE.Group();
    g.add(m);
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, w + 10, 8), mat('#1a1a1a'));
    rod.rotation.z = Math.PI / 2; rod.position.y = h + 1;
    g.add(rod);
    return { body: g, anchorY: h };
  },

  pendant(o) {
    const { w, h } = D(o);
    const g = new THREE.Group();
    if (o.shape === 'lantern') {
      // lanterne papier (boule) : y = bas de la boule
      const ball = new THREE.Mesh(new THREE.SphereGeometry(w / 2, 32, 20),
        new THREE.MeshStandardMaterial({ color: o.color ?? '#f3eee4', emissive: '#ffdcae', emissiveIntensity: 0.45, roughness: 1 }));
      ball.scale.y = 0.95; ball.position.y = w / 2; g.add(ball);
      g.add(cyl(0.4, 0.4, Math.max(1, h - w), mat('#111'), 0, w));
      const light = new THREE.PointLight('#ffe2b8', 0.8, 0, 2);
      light.position.y = w / 2; g.add(light);
      return { body: g, anchorY: h };
    }
    if (o.shape === 'bulb') {
      // ampoule nue sur douille (y = bas de l'ampoule)
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(3.5, 16, 12),
        new THREE.MeshStandardMaterial({ color: '#fffaf0', emissive: '#fff2d6', emissiveIntensity: 2.5 }));
      bulb.scale.y = 1.3; bulb.position.y = 4.5; g.add(bulb);
      g.add(cyl(1.6, 1.6, 4, mat(o.color ?? '#f2f2f2'), 0, 9));
      g.add(cyl(0.3, 0.3, Math.max(1, h - 13), mat('#ddd'), 0, 13));
      g.add(cyl(5, 5, 1, mat(o.color ?? '#f2f2f2'), 0, h - 1));
      const light = new THREE.PointLight('#fff2dc', 0.9, 0, 2); light.position.y = 4; g.add(light);
      return { body: g, anchorY: h };
    }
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
    const pm = o.art ? new THREE.MeshStandardMaterial({ map: artTexture(o), roughness: 0.9 }) : mat(o.posterColor ?? '#ddd', { roughness: 0.9 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 2 * b, h - 2 * b), pm);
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
    if (o.accessories) {
      const hookM = mat('#111', { roughness: 0.4, metalness: 0.4 });
      const clear = new THREE.MeshStandardMaterial({ color: '#e9f0f2', transparent: true, opacity: 0.35, roughness: 0.1, depthWrite: false });
      for (let i = 0; i < 3; i++) {
        const bin = box(w * 0.22, h * 0.14, 8, clear, -w / 2 + w * 0.16, h * (0.1 + i * 0.3), d / 2 + 4);
        g.add(bin);
      }
      for (const [hx, hy] of [[0.15, 0.75], [0.35, 0.75], [0.05, 0.4], [0.25, 0.4], [0.4, 0.4]]) {
        const hook = new THREE.Mesh(new THREE.TorusGeometry(1.6, 0.35, 6, 10, Math.PI), hookM);
        hook.rotation.z = Math.PI; hook.position.set(w * hx, h * hy, d / 2 + 1.8); g.add(hook);
        g.add(box(0.7, 0.7, 3, hookM, w * hx + 1.6, h * hy, d / 2 + 1.5));
      }
    }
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

// Affiches "organiques" du moodboard : formes brun/noyer sur fond crème.
//   art: "arches" (demi-cercles + barres, façon panneau bois) | "blobs" (formes galets) | "lines" (arcs concentriques)
function artTexture(o) {
  const W = 256, H = Math.round(256 * (o.dims?.h ?? 70) / (o.dims?.w ?? 50));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = o.posterColor ?? '#ece3d3'; x.fillRect(0, 0, W, H);
  x.fillStyle = x.strokeStyle = o.artColor ?? '#5a3a26';
  let seed = [...(o.id ?? 'a')].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  if (o.art === 'text') {
    x.fillStyle = o.artColor ?? '#161616';
    const lines = String(o.artText ?? 'Keep it simple').split(/\s+/);
    const fs = Math.min(W * 0.2, H * 0.6 / lines.length);
    x.font = `800 ${fs}px Helvetica, Arial, sans-serif`;
    lines.forEach((l, i) => x.fillText(l, W * 0.1, H * 0.12 + fs * (i + 1)));
  } else if (o.art === 'sun') {
    x.fillStyle = o.artColor ?? '#e2631c';
    x.beginPath(); x.arc(W * 0.5, H * 0.45, W * 0.3, 0, Math.PI * 2); x.fill();
    x.fillStyle = o.accentColor ?? '#f3a21b'; x.fillRect(W * 0.2, H * 0.45, W * 0.6, H * 0.03);
  } else if (o.art === 'sunset') {
    const grad = x.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#5a1f2b'); grad.addColorStop(0.45, '#c8452c'); grad.addColorStop(0.75, '#f0a040'); grad.addColorStop(1, '#2a1a1a');
    x.fillStyle = grad; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffd27a'; x.beginPath(); x.arc(W * 0.5, H * 0.7, W * 0.12, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#1a1010';
    x.beginPath(); x.moveTo(0, H); x.lineTo(0, H * 0.8); x.quadraticCurveTo(W * 0.3, H * 0.68, W * 0.55, H * 0.82); x.lineTo(W * 0.75, H * 0.55); x.lineTo(W * 0.8, H * 0.82); x.quadraticCurveTo(W * 0.9, H * 0.78, W, H * 0.8); x.lineTo(W, H); x.fill();
  } else if (o.art === 'arches') {
    const cols = 4, rows = Math.max(3, Math.round(4 * H / W)), cw = W * 0.8 / cols, rh = H * 0.84 / rows;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
      const cx = W * 0.1 + k * cw, cy = H * 0.08 + r * rh, kind = Math.floor(rnd() * 3);
      x.beginPath();
      if (kind === 0) { x.arc(cx + cw * 0.5, cy + rh * 0.85, cw * 0.42, Math.PI, 0); x.fill(); }
      else if (kind === 1) { x.arc(cx + cw * 0.1, cy + rh * 0.45, rh * 0.4, -Math.PI / 2, Math.PI / 2); x.fill(); }
      else for (let s = 0; s < 3; s++) x.fillRect(cx + cw * (0.08 + s * 0.3), cy + rh * 0.1, cw * 0.2, rh * 0.75);
    }
  } else if (o.art === 'lines') {
    x.lineWidth = W * 0.035;
    for (let i = 1; i < 9; i++) { x.beginPath(); x.arc(W * 0.5, H * 0.95, i * W * 0.07, Math.PI, 0); x.stroke(); }
  } else {
    for (let i = 0; i < 3; i++) {
      x.beginPath();
      x.ellipse(W * (0.3 + 0.4 * rnd()), H * (0.2 + 0.3 * i), W * (0.18 + 0.12 * rnd()), H * (0.08 + 0.06 * rnd()), rnd() * 3, 0, Math.PI * 2);
      x.fill();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Générateur pseudo-aléatoire déterministe (même rendu à chaque chargement)
function seeded(key = 'x') {
  let s = [...String(key)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 233280, 7);
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

const BOOK_COLORS = ['#2f5d8a', '#c33d2e', '#e0b23a', '#3f7d4a', '#ece6da', '#1d1d1d', '#e2702c', '#7a3b6d', '#9cc0d6', '#d9d2c2', '#5d4a3a', '#2c8a8a'];
function bookRow(len, maxH, depth, rnd, x0, y0, z, colors = BOOK_COLORS) {
  const g = new THREE.Group();
  let x = 0;
  while (x < len - 1.5) {
    const bw = Math.min(1.5 + rnd() * 3.5, len - x), bh = maxH * (0.62 + rnd() * 0.38);
    const m = mat(colors[Math.floor(rnd() * colors.length)], { roughness: 0.8 });
    const b = box(bw - 0.15, bh, depth * (0.8 + rnd() * 0.2), m, x0 + x + bw / 2, y0, z);
    g.add(b);
    x += bw;
    if (rnd() > 0.93 && x < len - 8) x += 4; // un trou de temps en temps
  }
  return g;
}

function rugTexture(o) {
  const W = 512, H = Math.round(512 * (o.dims?.d ?? 200) / (o.dims?.w ?? 140));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = o.color ?? '#e6ddcc'; x.fillRect(0, 0, W, H);
  if (o.pattern === 'waves') {
    x.strokeStyle = o.patternColor ?? 'rgba(120,100,70,0.22)'; x.lineWidth = 5;
    for (let i = -2; i < 14; i++) {
      x.beginPath();
      for (let yy = 0; yy <= H; yy += 8) {
        const xx = (i / 12) * W + Math.sin(yy / H * Math.PI * 3 + i * 0.7) * W * 0.06;
        yy === 0 ? x.moveTo(xx, yy) : x.lineTo(xx, yy);
      }
      x.stroke();
    }
  } else if (o.pattern === 'checker') {
    const n = o.cells ?? 7, cw = W / n;
    x.fillStyle = o.patternColor ?? '#1d1d1d';
    for (let r = 0; r * cw < H; r++) for (let k = 0; k < n; k++) if ((r + k) % 2) {
      // bords légèrement irréguliers (tissé main)
      x.beginPath();
      x.moveTo(k * cw + 2, r * cw + 3); x.lineTo((k + 1) * cw - 3, r * cw + 1); x.lineTo((k + 1) * cw - 1, (r + 1) * cw - 2); x.lineTo(k * cw + 1, (r + 1) * cw - 1);
      x.fill();
    }
  } else if (o.pattern === 'berber') {
    x.strokeStyle = o.patternColor ?? '#1d1d1d'; x.lineWidth = 4;
    const rnd = seeded(o.id);
    for (let i = 0; i < 10; i++) {
      const cx = W * (0.15 + 0.7 * rnd()), cy = H * (0.1 + 0.8 * rnd()), sz = W * (0.04 + 0.05 * rnd());
      x.beginPath(); x.moveTo(cx, cy - sz); x.lineTo(cx + sz, cy); x.lineTo(cx, cy + sz); x.lineTo(cx - sz, cy); x.closePath(); x.stroke();
      x.beginPath(); x.moveTo(cx - sz * 2, cy + sz * 1.8); x.lineTo(cx + sz * 2, cy + sz * 1.3); x.stroke();
    }
  } else if (o.pattern === 'maze') {
    x.fillStyle = o.patternColor ?? '#6b3a26';
    const rnd = seeded(o.id), cell = W / 8;
    for (let r = 0; r < H / cell; r++) for (let k = 0; k < 8; k++) {
      const v = rnd();
      if (v < 0.5) x.fillRect(k * cell + cell * 0.15, r * cell, cell * 0.25, cell);
      else x.fillRect(k * cell, r * cell + cell * 0.6, cell, cell * 0.22);
    }
  }
  x.strokeStyle = o.borderColor ?? 'rgba(0,0,0,0)'; x.lineWidth = 14; x.strokeRect(7, 7, W - 14, H - 14);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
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

// Types ajoutés par d'autres modules (ex. furniture.js : canapé, lit, cuisine, sanitaires…).
export function registerTypes(more) {
  for (const [k, f] of Object.entries(more)) {
    builders[k] = f;
    if (!objectTypes.includes(k)) objectTypes.push(k);
  }
}
