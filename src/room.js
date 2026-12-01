// Construction de la pièce (sol, murs, ouvertures, cotes). Unités : cm.
// Repère JSON : x vers la droite (en regardant la porte-fenêtre), z du mur du fond vers la porte-fenêtre.
// Repère three.js : x identique, z_three = -z_json (pour rester en repère direct).
import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mat } from './objects.js';
import { floorMaterial } from './floors.js';

export const V = (x, z, y = 0) => new THREE.Vector3(x, y, -z);

export function roomCorners(room) {
  const W = room.width;
  const right = room.longSide === 'left' ? room.lengthShort : room.lengthLong;
  const left = room.longSide === 'left' ? room.lengthLong : room.lengthShort;
  return { W, left, right, A: [0, 0], B: [W, 0], C: [W, right], D: [0, left] };
}

// Murs : départ → arrivée. "offset" des ouvertures = distance depuis le départ.
function wallDefs(c) {
  return {
    back: { label: 'Mur du fond', a: c.A, b: c.B },
    right: { label: 'Mur droit', a: c.B, b: c.C },
    window: { label: 'Mur porte-fenêtre', a: c.D, b: c.C },
    left: { label: 'Mur gauche', a: c.A, b: c.D },
  };
}

export function label(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'lbl ' + cls;
  el.textContent = text;
  return new CSS2DObject(el);
}

export function buildRoom(room) {
  const c = roomCorners(room);
  const H = room.height, T = room.wallThickness ?? 12;
  const group = new THREE.Group();
  const planLabels = [];
  const walls = [];
  const center = V(c.W / 2, (c.left + c.right) / 4);

  // --- Sol
  const shape = new THREE.Shape([c.A, c.B, c.C, c.D].map(([x, z]) => new THREE.Vector2(x, z)));
  const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMaterial(room.surface) ?? mat(room.floorColor ?? '#d6ccbe', { roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  floor.userData.isFloor = true;
  group.add(floor);

  // sol extérieur (sous les murs)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), mat('#c9c4bc', { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(c.W / 2, -0.5, -250);
  group.add(ground);

  // --- Quadrillage
  if (room.floorGrid) {
    const step = room.floorGrid, pts = [];
    const winZ = (x) => c.left + ((c.right - c.left) * x) / c.W;
    for (let x = step; x < c.W; x += step) pts.push(V(x, 0, 0.15), V(x, winZ(x), 0.15));
    for (let z = step; z < Math.max(c.left, c.right); z += step) {
      let x0 = 0, x1 = c.W;
      if (z > c.left || z > c.right) {
        const xs = ((z - c.left) * c.W) / (c.right - c.left);
        if (c.right > c.left) x0 = xs; else x1 = xs;
      }
      if (x1 > x0) pts.push(V(x0, z, 0.15), V(x1, z, 0.15));
    }
    const grid = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#000', transparent: true, opacity: 0.08 }));
    group.add(grid);
  }

  // --- Murs
  const wallM = mat(room.wallColor ?? '#efece6', { roughness: 0.95 });
  const capM = mat('#4a4a4a', { roughness: 1 });
  const defs = wallDefs(c);
  for (const [id, def] of Object.entries(defs)) {
    const a = V(...def.a), b = V(...def.b);
    const L = a.distanceTo(b);
    const u = b.clone().sub(a).normalize();
    const g = new THREE.Group();
    g.position.copy(a);
    g.rotation.y = Math.atan2(-u.z, u.x);
    // normale intérieure (vers le centre de la pièce)
    const localZ = new THREE.Vector3(Math.sin(g.rotation.y), 0, Math.cos(g.rotation.y));
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const nIn = center.clone().sub(mid).projectOnPlane(new THREE.Vector3(0, 1, 0));
    const zIn = localZ.dot(nIn) > 0 ? 1 : -1;
    const nInVec = localZ.clone().multiplyScalar(zIn);
    const zc = -zIn * T / 2; // l'épaisseur va vers l'extérieur

    const ops = (room.openings ?? []).filter((o) => o.wall === id).sort((p, q) => p.offset - q.offset);
    const piece = (x0, x1, y0, y1, cap) => {
      if (x1 - x0 < 0.01 || y1 - y0 < 0.01) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, T), wallM);
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, zc);
      m.receiveShadow = true;
      g.add(m);
      if (cap) {
        const k = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.4, T), capM);
        k.position.set((x0 + x1) / 2, H + 0.2, zc);
        g.add(k);
      }
    };
    let cur = -T;
    for (const o of ops) {
      piece(cur, o.offset, 0, H, true);
      piece(o.offset, o.offset + o.width, 0, o.sill ?? 0, false);
      piece(o.offset, o.offset + o.width, (o.sill ?? 0) + o.height, H, false);
      addOpening(g, o, zIn, T);
      cur = o.offset + o.width;
    }
    piece(cur, L + T, 0, H, true);
    group.add(g);
    walls.push({ id, group: g, mid, nIn: nInVec, length: L });

    // cote du mur (affichée en vue de dessus)
    const lblPos = mid.clone().add(nInVec.clone().multiplyScalar(-T - 14));
    let txt = `${Math.round(L * 10) / 10} cm`;
    if (id === 'back') txt += ` · HSP ${H} cm`;
    if (id === 'window') {
      const ang = Math.atan2(Math.abs(c.right - c.left), c.W) * 180 / Math.PI;
      txt = `${Math.round(L)} cm · biais ${ang.toFixed(1)}°`;
    }
    const l = label(txt, 'dim'); l.position.copy(lblPos); l.position.y = H + 5;
    group.add(l); planLabels.push(l);

    // ouvertures : arcs de débattement + cotes
    for (const o of ops) {
      const toW = (s, n = 0) => a.clone().add(u.clone().multiplyScalar(s)).add(nInVec.clone().multiplyScalar(n));
      if (o.swing === 'in') {
        const leaves = o.leaves ?? 1;
        const r = o.width / leaves;
        const hinges = leaves === 2 ? [[o.offset, 1], [o.offset + o.width, -1]]
          : [[o.hinge === 'end' ? o.offset + o.width : o.offset, o.hinge === 'end' ? -1 : 1]];
        for (const [s, dir] of hinges) {
          const p = toW(s);
          const along = u.clone().multiplyScalar(dir);
          group.add(swingArc(p, along, nInVec, r));
        }
      }
      const ol = label(`${o.label ?? o.id} ${o.width} cm`, 'dim');
      ol.position.copy(toW(o.offset + o.width / 2, 22)); ol.position.y = 1;
      group.add(ol); planLabels.push(ol);
    }
  }


  return { group, walls, planLabels, corners: c };
}

function swingArc(hinge, along, nIn, r) {
  const a0 = Math.atan2(-along.z, along.x);
  const a1 = Math.atan2(-nIn.z, nIn.x);
  let d = a1 - a0;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  const start = d > 0 ? a0 : a1;
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.8, r + 0.8, 40, 1, start, Math.abs(d)),
    new THREE.MeshBasicMaterial({ color: '#7a756d', side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(hinge).setY(0.3);
  g.add(ring);
  const fill = new THREE.Mesh(new THREE.CircleGeometry(r, 40, start, Math.abs(d)),
    new THREE.MeshBasicMaterial({ color: '#7a756d', transparent: true, opacity: 0.08, depthWrite: false, side: THREE.DoubleSide }));
  fill.rotation.x = -Math.PI / 2;
  fill.position.copy(hinge).setY(0.25);
  g.add(fill);
  return g;
}

function addOpening(g, o, zIn, T) {
  const sill = o.sill ?? 0;
  const frameM = mat('#f7f6f3', { roughness: 0.6 });
  const f = 5, fd = T + 1;
  const fr = (w, h, x, y) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, fd), frameM);
    m.position.set(x, y, -zIn * T / 2); m.castShadow = false; m.receiveShadow = true; g.add(m);
  };
  fr(f, o.height, o.offset + f / 2, sill + o.height / 2);
  fr(f, o.height, o.offset + o.width - f / 2, sill + o.height / 2);
  fr(o.width, f, o.offset + o.width / 2, sill + o.height - f / 2);
  if (o.kind === 'window') {
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(o.width - 2 * f, o.height - f),
      new THREE.MeshStandardMaterial({ color: '#cfe3ea', transparent: true, opacity: 0.25, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }));
    glass.position.set(o.offset + o.width / 2, sill + (o.height - f) / 2, -zIn * T / 2);
    g.add(glass);
    if ((o.leaves ?? 1) === 2) fr(4, o.height - f, o.offset + o.width / 2, sill + (o.height - f) / 2);
  } else {
    const leaf = new THREE.Mesh(new THREE.BoxGeometry(o.width - 2 * f, o.height - f, 4), mat('#f2efe9', { roughness: 0.5 }));
    leaf.position.set(o.offset + o.width / 2, sill + (o.height - f) / 2, -zIn * (T - 2));
    leaf.receiveShadow = true;
    g.add(leaf);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(2.5, 12, 8), mat('#9a9a9a', { metalness: 0.6, roughness: 0.3 }));
    const hx = o.hinge === 'end' ? o.offset + 12 : o.offset + o.width - 12;
    knob.position.set(hx, 100, -zIn * (T - 2) + zIn * 4);
    g.add(knob);
  }
}
