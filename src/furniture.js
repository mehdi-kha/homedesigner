// Mobilier de l'appartement (types paramétriques). Unités : cm.
// Repère local : x = largeur (face avant), z = profondeur avec la FACE AVANT vers +z, y = hauteur depuis la base.
import * as THREE from 'three';
import { mat, registerTypes } from './objects.js';
import { floorMaterial } from './floors.js';

const D = (o, w = 50, d = 50, h = 50) => ({ w: o.dims?.w ?? w, d: o.dims?.d ?? d, h: o.dims?.h ?? h });

function box(w, h, d, m, x = 0, y = 0, z = 0) {
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  b.position.set(x, y + h / 2, z);
  b.castShadow = b.receiveShadow = true;
  return b;
}
function cyl(r, h, m, x = 0, y = 0, z = 0, seg = 20) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, seg), m);
  c.position.set(x, y + h / 2, z);
  c.castShadow = c.receiveShadow = true;
  return c;
}
// tube horizontal le long de x
function rodX(len, r, m, x, y, z) {
  const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 10), m);
  c.rotation.z = Math.PI / 2; c.position.set(x, y, z); c.castShadow = true;
  return c;
}
const legs4 = (g, w, d, h, s, m, inset = 3) => {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(s, h, s, m, sx * (w / 2 - inset - s / 2), 0, sz * (d / 2 - inset - s / 2)));
};
const white = () => mat('#f3f2ef', { roughness: 0.55 });
const dark = (c = '#202022') => mat(c, { roughness: 0.6 });
const chrome = () => mat('#c9cbcd', { metalness: 0.8, roughness: 0.25 });
const porcelain = () => mat('#fbfbfa', { roughness: 0.25 });

const types = {
  // Canapé : "seats" (coussins d'assise), "arms" (accoudoirs, défaut false), "seatHeight", "legColor".
  sofa(o) {
    const { w, d, h } = D(o, 260, 100, 80);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#d9cfc0', { roughness: 1 });
    const sh = o.seatHeight ?? 44, arm = o.arms ? 18 : 0, back = 24;
    g.add(box(w, sh - 14, d, m, 0, 2));
    const n = o.seats ?? 3, cw = (w - 2 * arm) / n;
    for (let i = 0; i < n; i++) g.add(box(cw - 1.5, 14, d - back - 2, m, -w / 2 + arm + cw * (i + 0.5), sh - 14, back / 2));
    g.add(box(w, h * 0.72, back, m, 0, 2, -d / 2 + back / 2));
    // coussins de dossier (un par place), légèrement inclinés
    for (let i = 0; i < n; i++) {
      const c = box(cw - 3, h - sh - 2, 14, m, -w / 2 + arm + cw * (i + 0.5), sh, -d / 2 + back + 5);
      c.rotation.x = -0.12; g.add(c);
    }
    if (arm) for (const s of [-1, 1]) {
      const x = s * (w / 2 - arm / 2);
      g.add(box(arm, sh + 6, d, m, x, 2));
      const top = new THREE.Mesh(new THREE.CylinderGeometry(arm / 2, arm / 2, d, 20), m);
      top.rotation.x = Math.PI / 2; top.position.set(x, sh + 8, 0); top.castShadow = true; g.add(top);
    }
    if (o.legColor) legs4(g, w, d, 2, 4, dark(o.legColor), 6);
    return { body: g, anchorY: sh };
  },

  // Lit : dims = cadre (w × d), h = hauteur de la tête de lit. "frameColor", "sheetColor", "duvetColor", "pillows".
  bed(o) {
    const { w, d, h } = D(o, 176, 209, 100);
    const g = new THREE.Group();
    const fm = mat(o.frameColor ?? o.color ?? '#f1f0ec', { roughness: 0.55 });
    const fh = o.frameHeight ?? 38;
    g.add(box(w, fh, d, fm));
    g.add(box(w - 14, 20, d - 16, mat(o.sheetColor ?? '#f7f7f5', { roughness: 1 }), 0, fh - 6, 2));
    g.add(box(w, h, 6, fm, 0, 0, -d / 2 + 3));
    const n = o.pillows ?? 2, pw = (w - 30) / n;
    for (let i = 0; i < n; i++) g.add(box(pw - 6, 12, 42, mat(o.pillowColor ?? '#e8e1d2', { roughness: 1 }), -w / 2 + 15 + pw * (i + 0.5), fh + 13, -d / 2 + 32));
    if (o.duvetColor) g.add(box(w - 10, 6, d * 0.55, mat(o.duvetColor, { roughness: 1 }), 0, fh + 13, d * 0.2));
    return { body: g, anchorY: fh + 14 };
  },

  // Armoire : "doors", "mirror" (portes miroir), "grid": [colonnes, rangées] par porte (croisillons, "gridColor").
  wardrobe(o) {
    const { w, d, h } = D(o, 200, 58, 236);
    const g = new THREE.Group();
    g.add(box(w, h, d - 2, mat(o.color ?? '#f1f0ec', { roughness: 0.6 }), 0, 0, -1));
    const n = o.doors ?? 2, dw = w / n;
    const dm = o.mirror ? mat('#dde4e6', { metalness: 0.15, roughness: 0.18 }) : mat(o.doorColor ?? o.color ?? '#f1f0ec', { roughness: 0.5 });
    const lm = dark(o.gridColor ?? '#1a1a1a');
    const [gc, gr] = o.grid ?? [1, 1];
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + dw * (i + 0.5);
      g.add(box(dw - 0.6, h - 2, 2, dm, cx, 1, d / 2 - 1));
      if (o.grid) {
        for (let c = 0; c <= gc; c++) g.add(box(1.2, h - 2, 0.6, lm, cx - dw / 2 + 0.6 + ((dw - 1.2) * c) / gc, 1, d / 2 + 0.2));
        for (let r = 0; r <= gr; r++) g.add(box(dw - 0.6, 1.2, 0.6, lm, cx, 1 + ((h - 3.2) * r) / gr, d / 2 + 0.2));
      }
    }
    return { body: g, anchorY: h };
  },

  // Meuble à façades. "rows" : une chaîne par rangée, du haut ; chaque caractère = une colonne :
  //   d tiroir · D porte · f abattant · o niche ouverte. Ex. Hemnes 2 cases : ["d", "f", "f"] ; Malm 2 tiroirs : ["d", "d"].
  // "rowHeights" (fractions), "legs" (hauteur des pieds), "legColor", "knobColor", "topColor", "frontColor".
  cabinet(o) {
    const { w, d, h } = D(o, 80, 40, 80);
    const g = new THREE.Group();
    const bm = mat(o.color ?? '#f3f2ef', { roughness: 0.55 });
    const fm = mat(o.frontColor ?? o.color ?? '#f3f2ef', { roughness: 0.45 });
    const km = mat(o.knobColor ?? '#3a3a3a', { metalness: 0.4, roughness: 0.4 });
    const legs = o.legs ?? 0;
    if (legs) legs4(g, w, d, legs, 4, o.legColor ? mat(o.legColor, { roughness: 0.7 }) : bm, 2);
    const bh = h - legs;
    g.add(box(w, bh, d - 2, bm, 0, legs, -1));
    if (o.topColor) g.add(box(w + 1, 2, d + 1, mat(o.topColor, { roughness: 0.5 }), 0, h - 2));
    const rows = o.rows ?? ['D'];
    const fr = o.rowHeights ?? rows.map(() => 1 / rows.length);
    let top = h - (o.topColor ? 2 : 0);
    rows.forEach((row, ri) => {
      const rh = (bh - (o.topColor ? 2 : 0)) * fr[ri];
      const cols = [...row], cw = w / cols.length;
      cols.forEach((k, ci) => {
        const cx = -w / 2 + cw * (ci + 0.5), y0 = top - rh;
        if (k === 'o') {
          g.add(box(cw - 3, rh - 3, 1, dark('#d9d7d2'), cx, y0 + 1.5, -d / 2 + 2));
          return;
        }
        g.add(box(cw - 0.8, rh - 0.8, 2, fm, cx, y0 + 0.4, d / 2 - 1));
        const ky = k === 'D' ? y0 + rh * 0.55 : y0 + rh / 2;
        const kx = k === 'D' ? cx + (ci % 2 ? -1 : 1) * (cw / 2 - 6) : cx;
        if (o.handles !== false) {
          const kn = new THREE.Mesh(new THREE.SphereGeometry(1.6, 10, 8), km);
          kn.position.set(kx, ky, d / 2 + 1.2); g.add(kn);
        }
      });
      top -= rh;
    });
    return { body: g, anchorY: h };
  },

  // Table : "legColor", "clothColor" (nappe qui retombe), "thickness".
  table(o) {
    const { w, d, h } = D(o, 140, 80, 75);
    const g = new THREE.Group();
    const t = o.thickness ?? 3;
    g.add(box(w, t, d, mat(o.color ?? '#9a7b56', { roughness: 0.7 }), 0, h - t));
    legs4(g, w, d, h - t, 6, mat(o.legColor ?? o.color ?? '#9a7b56', { roughness: 0.7 }), 4);
    if (o.clothColor) {
      const cm = mat(o.clothColor, { roughness: 1 }), drop = o.clothDrop ?? 25;
      g.add(box(w + 4, 0.6, d + 4, cm, 0, h));
      for (const s of [-1, 1]) {
        g.add(box(w + 4, drop, 0.6, cm, 0, h - drop, s * (d / 2 + 2)));
        g.add(box(0.6, drop, d + 4, cm, s * (w / 2 + 2), h - drop, 0));
      }
    }
    return { body: g, anchorY: h + (o.clothColor ? 0.6 : 0) };
  },

  // Chaise de salle à manger (dossier côté -z). "seatHeight", "legColor", "folding" (chaise pliante fine).
  diningChair(o) {
    const { w, d, h } = D(o, 45, 50, 88);
    const g = new THREE.Group();
    const sh = o.seatHeight ?? 46;
    const m = mat(o.color ?? '#5b5f63', { roughness: 0.9 });
    const lm = mat(o.legColor ?? '#b48b5e', { roughness: 0.7 });
    const s = o.folding ? 2.5 : 4;
    g.add(box(w, o.folding ? 2 : 6, d - 4, m, 0, sh - (o.folding ? 2 : 6), 2));
    legs4(g, w, d, sh - (o.folding ? 2 : 6), s, lm, 1);
    g.add(box(w, h - sh, o.folding ? 2 : 5, m, 0, sh, -d / 2 + 3));
    if (o.folding) for (const x of [-1, 1]) g.add(box(s, h, s, lm, x * (w / 2 - 2), 0, -d / 2 + 2));
    return { body: g, anchorY: sh };
  },

  // Téléviseur : w × h écran, "stand" (pied central, défaut true).
  tv(o) {
    const { w, d, h } = D(o, 145, 6, 85);
    const g = new THREE.Group();
    const lift = o.stand === false ? 0 : 8;
    g.add(box(w, h, 4, dark('#111'), 0, lift, 0));
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(w - 2, h - 2), mat('#1c2128', { roughness: 0.15, metalness: 0.3 }));
    scr.position.set(0, lift + h / 2, 2.05); g.add(scr);
    if (lift) { g.add(box(8, lift, 4, dark('#111'), 0, 0, 0)); g.add(box(40, 1.2, d + 18, dark('#111'), 0, 0, 0)); }
    return { body: g, anchorY: h + lift };
  },

  // Électroménager : "kind" = fridge | washer | oven | dishwasher.
  appliance(o) {
    const { w, d, h } = D(o, 60, 60, 85);
    const g = new THREE.Group();
    const kind = o.kind ?? 'fridge';
    const m = mat(o.color ?? (kind === 'fridge' ? '#1d1e20' : '#f4f4f2'), { roughness: kind === 'fridge' ? 0.35 : 0.4, metalness: kind === 'fridge' ? 0.3 : 0 });
    g.add(box(w, h, d, m));
    const z = d / 2 + 0.3;
    if (kind === 'fridge') {
      g.add(box(w - 1, 0.6, 0.6, dark('#000'), 0, h * 0.62, z));
      g.add(box(2, 30, 2.5, chrome(), -w / 2 + 5, h * 0.62 + 6, z + 1));
      g.add(box(2, 30, 2.5, chrome(), -w / 2 + 5, h * 0.62 - 36, z + 1));
    } else if (kind === 'washer') {
      g.add(box(w - 2, 12, 0.6, dark('#2a2b2e'), 0, h - 14, z));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(17, 3, 10, 32), dark('#1a1a1a'));
      ring.position.set(0, h * 0.42, z + 2); g.add(ring);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(15, 32), mat('#4a5560', { roughness: 0.1, metalness: 0.3 }));
      glass.position.set(0, h * 0.42, z + 1); g.add(glass);
    } else if (kind === 'oven') {
      // colonne : micro-ondes + four noirs encastrés à hauteur des yeux
      const y0 = o.ovenAt ?? 80;
      g.add(box(w - 4, 60, 0.8, dark('#111'), 0, y0, z));
      g.add(box(w - 4, 38, 0.8, dark('#111'), 0, y0 + 62, z));
      g.add(box(w - 12, 1.5, 3, chrome(), 0, y0 + 52, z + 1));
      g.add(box(w - 1, 0.6, 0.6, dark('#c9c6c0'), 0, y0 / 2, z));            // 2 tiroirs sous le four
      g.add(box(w - 1, 0.6, 0.6, dark('#c9c6c0'), 0, y0 + 102, z));          // porte haute au-dessus du micro-ondes
      g.add(box(w - 2, 8, 0.6, dark('#d7d4ce'), 0, 0, z - 3));               // socle
    } else if (kind === 'dishwasher') {
      g.add(box(w - 1, 8, 0.6, dark('#2a2b2e'), 0, h - 9, z));
    }
    return { body: g, anchorY: h };
  },

  // Plan de travail : caissons bas + plan (topColor) + socle. "units" (nb de façades), "sink"/"hob" : décalage x depuis le centre.
  counter(o) {
    const { w, d, h } = D(o, 240, 60, 90);
    const g = new THREE.Group();
    const fm = mat(o.color ?? '#f4f3f0', { roughness: 0.35 });
    const plinth = 10, top = o.topThickness ?? 4;
    g.add(box(w, plinth, d - 6, dark('#d7d4ce'), 0, 0, -3));
    g.add(box(w, h - plinth - top, d - 2, fm, 0, plinth, -1));
    const n = o.units ?? Math.max(1, Math.round(w / 60));
    const lineM = dark('#c9c6c0');
    for (let i = 1; i < n; i++) g.add(box(0.6, h - plinth - top - 2, 0.6, lineM, -w / 2 + (w * i) / n, plinth + 1, d / 2));
    const rows = o.rows ?? 1, fh = h - plinth - top - 4;
    for (let k = 1; k < rows; k++) g.add(box(w, 0.6, 0.6, lineM, 0, plinth + (fh * k) / rows, d / 2));
    g.add(box(w, 2.5, 0.6, dark('#9a9893'), 0, h - top - 4, d / 2)); // gorge de prise (façades sans poignée)
    g.add(box(w, top, d, mat(o.topColor ?? '#4a4d52', { roughness: 0.6 }), 0, h - top));
    if (o.sink != null) {
      g.add(box(50, 0.4, 40, dark('#2b2c2f'), o.sink, h, 0));
      g.add(cyl(1.4, 28, dark('#222'), o.sink, h, -d / 2 + 8));
    }
    if (o.hob != null) {
      g.add(box(58, 0.6, 50, mat('#0d0d0e', { roughness: 0.15 }), o.hob, h, 0));
      for (const [dx, dz, rr] of [[-14, -11, 9], [14, -11, 7], [-14, 12, 7], [14, 12, 9]]) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(rr - 0.6, rr, 32), mat('#5a5a5e', { roughness: 0.4 }));
        ring.rotation.x = -Math.PI / 2; ring.position.set(o.hob + dx, h + 0.7, dz); g.add(ring);
      }
    }
    return { body: g, anchorY: h };
  },

  // Hotte inclinée noire (y = bas de la hotte).
  hood(o) {
    const { w, d, h } = D(o, 60, 40, 70);
    const g = new THREE.Group();
    const m = mat('#121214', { roughness: 0.2, metalness: 0.2 });
    g.add(box(26, h - 25, 22, m, 0, 25, -d / 2 + 11));
    const glass = box(w, 30, 4, m, 0, 0, 0);
    glass.rotation.x = -0.6; glass.position.set(0, 14, -d / 2 + 16);
    g.add(glass);
    return { body: g, anchorY: h };
  },

  bathtub(o) {
    const { w, d, h } = D(o, 180, 75, 58);
    const g = new THREE.Group();
    const m = porcelain(), t = 7;
    g.add(box(w, 6, d, m));
    g.add(box(w, h, t, m, 0, 0, -d / 2 + t / 2), box(w, h, t, m, 0, 0, d / 2 - t / 2));
    g.add(box(t, h, d - 2 * t, m, -w / 2 + t / 2), box(t, h, d - 2 * t, m, w / 2 - t / 2));
    g.add(box(w - 2 * t, 1, d - 2 * t, mat('#e9eef0', { roughness: 0.2 }), 0, 8));
    return { body: g, anchorY: h };
  },

  // WC suspendu (mur côté -z) avec plaque de commande.
  toilet(o) {
    const { w, d, h } = D(o, 37, 54, 40);
    const g = new THREE.Group();
    const m = porcelain();
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2.6, 30, 28), m);
    bowl.scale.z = (d - 6) / w; bowl.position.set(0, h - 15, 3); bowl.castShadow = true; g.add(bowl);
    g.add(box(w - 2, 3, d - 8, m, 0, h, 3));
    g.add(box(w - 4, 34, 3, m, 0, h + 3, -d / 2 + 4));
    g.add(box(25, 16, 1, mat('#f7f7f7', { roughness: 0.3 }), 0, h + 52, -d / 2 + 0.5));
    return { body: g, anchorY: h + 3 };
  },

  // Lavabo : h = hauteur du bord. "cabinet" (meuble dessous, "cabinetColor", "legColor").
  washbasin(o) {
    const { w, d, h } = D(o, 60, 46, 85);
    const g = new THREE.Group();
    if (o.cabinet) {
      const cw = w - 6, ch = h - 18;
      legs4(g, cw, d - 10, 12, 3, mat(o.legColor ?? '#c9a77c', { roughness: 0.7 }), 1);
      g.add(box(cw, ch - 12, d - 10, mat(o.cabinetColor ?? '#f3f2ef', { roughness: 0.5 }), 0, 12, -4));
    }
    g.add(box(w, 14, d, porcelain(), 0, h - 14));
    g.add(box(w - 10, 0.5, d - 14, mat('#eceff0', { roughness: 0.2 }), 0, h, 2));
    g.add(cyl(1.5, 18, chrome(), 0, h, -d / 2 + 6));
    return { body: g, anchorY: h };
  },

  // Sèche-serviettes (à plat contre le mur, face +z). "bars".
  towelRadiator(o) {
    const { w, d, h } = D(o, 50, 8, 120);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#f5f5f5', { roughness: 0.4 });
    for (const s of [-1, 1]) g.add(cyl(1.6, h, m, s * (w / 2 - 2), 0, 0));
    const n = o.bars ?? 14;
    for (let i = 0; i < n; i++) g.add(rodX(w - 4, 1, m, 0, 8 + ((h - 12) * i) / (n - 1), 0));
    return { body: g, anchorY: h };
  },

  // Miroir mural (y = bas). "shape": oval | rect ; "frameColor".
  mirror(o) {
    const { w, d, h } = D(o, 45, 3, 70);
    const g = new THREE.Group();
    const fm = mat(o.frameColor ?? '#c9a26b', { roughness: 0.6 });
    const gm = mat('#dde4e6', { metalness: 0.15, roughness: 0.18 });
    if (o.shape === 'rect') {
      g.add(box(w, h, d, fm, 0, 0, 0));
      const gl = new THREE.Mesh(new THREE.PlaneGeometry(w - 6, h - 6), gm);
      gl.position.set(0, h / 2, d / 2 + 0.1); g.add(gl);
    } else {
      const ring = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), fm);
      ring.scale.set(w, h, 1); ring.position.set(0, h / 2, d / 2); g.add(ring);
      const gl = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), gm);
      gl.scale.set(w - 5, h - 5, 1); gl.position.set(0, h / 2, d / 2 + 0.2); g.add(gl);
    }
    return { body: g, anchorY: h };
  },

  // Étendoir à linge vertical (fil métallique). "levels".
  dryingRack(o) {
    const { w, d, h } = D(o, 70, 60, 170);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#f2f2f2', { roughness: 0.4 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(cyl(1, h, m, sx * (w / 2 - 1), 0, sz * (d / 2 - 1), 6));
    const n = o.levels ?? 4;
    for (let i = 1; i <= n; i++) for (let k = 0; k < 6; k++) g.add(rodX(w - 2, 0.4, m, 0, (h * i) / (n + 0.3), -d / 2 + 3 + ((d - 6) * k) / 5));
    if (o.clothColor) g.add(box(w - 6, h * 0.45, 1, mat(o.clothColor, { roughness: 1 }), 0, h * 0.42, 0));
    return { body: g, anchorY: h };
  },

  // Caillebotis (dalles bois clipsables) : plaque texturée w × d, épaisseur h.
  deckTiles(o) {
    const { w, d, h } = D(o, 120, 90, 2.5);
    const g = new THREE.Group();
    g.add(box(w, h - 0.2, d, dark('#3a2a20')));
    const shape = new THREE.Shape([[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
    const top = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMaterial({ type: 'deck', color: o.color ?? '#5e4535' }));
    top.rotation.x = -Math.PI / 2; top.position.y = h; top.receiveShadow = true; g.add(top);
    return { body: g, anchorY: h };
  },

  // Sapin (cônes empilés) sur pied.
  tree(o) {
    const { w, h } = D(o, 70, 70, 150);
    const g = new THREE.Group();
    const m = mat(o.color ?? '#2f4a32', { roughness: 0.9 });
    g.add(cyl(2, 14, dark('#222'), 0, 0, 0));
    for (let i = 0; i < 4; i++) {
      const r = (w / 2) * (1 - i * 0.22), ch = (h - 14) * 0.42;
      const c = new THREE.Mesh(new THREE.ConeGeometry(r, ch, 18), m);
      c.position.y = 14 + ch / 2 + i * (h - 14 - ch) / 3; c.castShadow = true; g.add(c);
    }
    return { body: g, anchorY: h };
  },
};

registerTypes(types);
export const furnitureTypes = Object.keys(types);
