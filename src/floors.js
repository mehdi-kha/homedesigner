// Revêtements de sol procéduraux (dessinés dans un canvas, sans image à télécharger).
//   "floor": { "type": "parquet" | "tiles" | "slabs", "dir": degrés, "color": "#…", "size": [l, L] (dalles/carreaux, cm) }
// Les UV des sols (ShapeGeometry) sont les coordonnées en cm : un motif de W × H cm se répète avec repeat = 1/W, 1/H.
// "dir" tourne le motif : 0 = lames dans le sens « v » de la forme (z), 90 = perpendiculaire.
import * as THREE from 'three';

const cache = new Map();

export function floorMaterial(spec, fallbackColor = '#d8c3a0') {
  const s = typeof spec === 'string' ? { type: spec } : spec ?? {};
  if (!s.type) return null;
  const key = JSON.stringify(s);
  if (cache.has(key)) return cache.get(key);
  const make = { parquet, tiles, slabs, deck }[s.type];
  if (!make) throw new Error(`Sol inconnu "${s.type}" (parquet, tiles, slabs, deck)`);
  const { canvas, w, h, roughness } = make(s, fallbackColor);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1 / w, 1 / h);
  tex.rotation = ((s.dir ?? 0) * Math.PI) / 180;
  tex.anisotropy = 8;
  const m = new THREE.MeshStandardMaterial({ map: tex, roughness, metalness: 0 });
  cache.set(key, m);
  return m;
}

// générateur pseudo-aléatoire déterministe (même parquet à chaque chargement)
function rng(seed = 7) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hsl = (h, s, l, a = 1) => `hsla(${h}, ${s}%, ${l}%, ${a})`;
function baseHsl(hex) {
  const c = new THREE.Color(hex), o = {};
  c.getHSL(o);
  return [o.h * 360, o.s * 100, o.l * 100];
}

// Parquet chêne 3 frises : lames de 7 cm, longueurs 35–80 cm décalées, veinage léger.
function parquet(s, fb) {
  const W = 140, H = 160, ppc = 7;               // motif 140 × 160 cm, 7 px/cm
  const cv = document.createElement('canvas');
  cv.width = W * ppc; cv.height = H * ppc;
  const g = cv.getContext('2d');
  const r = rng(s.seed ?? 11);
  const [bh, bs, bl] = baseHsl(s.color ?? '#e2c49b');
  const strip = s.strip ?? 7;
  const cols = Math.round(W / strip);
  for (let c = 0; c < cols; c++) {
    const x0 = c * strip * ppc, sw = strip * ppc;
    let y = -r() * 60;                             // départ décalé, le motif reboucle en hauteur
    while (y < H) {
      const len = 35 + r() * 45;
      const l = bl + (r() - 0.5) * 9, sat = bs + (r() - 0.5) * 8, hue = bh + (r() - 0.5) * 4;
      const seed = Math.floor(r() * 1e9);
      for (const off of [0, H]) {                  // dessine aussi la partie qui dépasse (raccord vertical)
        const r = rng(seed);                       // même veinage des deux côtés du raccord
        const yy = (y - off) * ppc, hh = len * ppc;
        if (yy + hh < 0 || yy > H * ppc) continue;
        g.fillStyle = hsl(hue, sat, l);
        g.fillRect(x0, yy, sw, hh);
        // veinage : traits fins ondulés dans le sens de la lame
        for (let k = 0; k < 7; k++) {
          const gx = x0 + 3 + r() * (sw - 6), amp = 1 + r() * 3, ph = r() * 6;
          g.strokeStyle = hsl(hue - 3, sat, l - 8 - r() * 6, 0.14 + r() * 0.16);
          g.lineWidth = 0.6 + r() * 1.2;
          g.beginPath();
          for (let t = 0; t <= hh; t += 6) g.lineTo(gx + Math.sin(t / 40 + ph) * amp, yy + t);
          g.stroke();
        }
        // quelques nœuds / maillures
        if (r() < 0.35) {
          g.fillStyle = hsl(hue - 6, sat + 8, l - 16, 0.35);
          g.beginPath(); g.ellipse(x0 + r() * sw, yy + r() * hh, 2 + r() * 3, 5 + r() * 9, 0, 0, Math.PI * 2); g.fill();
        }
        // joint de bout
        g.fillStyle = hsl(hue, sat, l - 28, 0.7);
        g.fillRect(x0, yy, sw, 1.5);
      }
      y += len;
    }
    // joint longitudinal
    g.fillStyle = hsl(bh, bs, bl - 30, 0.55);
    g.fillRect(x0, 0, 1.5, H * ppc);
  }
  return { canvas: cv, w: W, h: H, roughness: 0.55 };
}

// Grands carreaux (60 × 60 par défaut), joints fins, légère variation de teinte et de nuage.
function tiles(s, fb) {
  const [tw, th] = s.size ?? [60, 60];
  const nx = 2, ny = 2, ppc = 5;
  const W = tw * nx, H = th * ny;
  const cv = document.createElement('canvas');
  cv.width = W * ppc; cv.height = H * ppc;
  const g = cv.getContext('2d');
  const r = rng(s.seed ?? 5);
  const [bh, bs, bl] = baseHsl(s.color ?? '#d9d5cd');
  g.fillStyle = hsl(bh, bs, bl - 12);              // joint
  g.fillRect(0, 0, cv.width, cv.height);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    const x = i * tw * ppc + 1.5, y = j * th * ppc + 1.5, w = tw * ppc - 3, h = th * ppc - 3;
    g.fillStyle = hsl(bh, bs, bl + (r() - 0.5) * 3);
    g.fillRect(x, y, w, h);
    for (let k = 0; k < 40; k++) {                 // nuage léger (aspect pierre)
      g.fillStyle = hsl(bh, bs, bl + (r() - 0.5) * 6, 0.08);
      g.beginPath(); g.ellipse(x + r() * w, y + r() * h, 10 + r() * 40, 6 + r() * 25, r() * 3, 0, Math.PI * 2); g.fill();
    }
  }
  return { canvas: cv, w: W, h: H, roughness: 0.4 };
}

// Caillebotis bois (dalles 30 × 30 à 5 lattes, sens alterné en damier), brun foncé.
function deck(s, fb) {
  const t = s.size?.[0] ?? 30, n = 2, ppc = 8;
  const cv = document.createElement('canvas');
  cv.width = cv.height = t * n * ppc;
  const g = cv.getContext('2d');
  const r = rng(s.seed ?? 9);
  const [bh, bs, bl] = baseHsl(s.color ?? '#5e4535');
  g.fillStyle = hsl(bh, bs, bl - 20);
  g.fillRect(0, 0, cv.width, cv.height);
  const slats = 5, sw = (t * ppc) / slats;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const x0 = i * t * ppc, y0 = j * t * ppc, vert = (i + j) % 2 === 0;
    for (let k = 0; k < slats; k++) {
      g.fillStyle = hsl(bh + (r() - 0.5) * 6, bs, bl + (r() - 0.5) * 10);
      if (vert) g.fillRect(x0 + k * sw + 1.5, y0 + 2, sw - 3, t * ppc - 4);
      else g.fillRect(x0 + 2, y0 + k * sw + 1.5, t * ppc - 4, sw - 3);
    }
  }
  return { canvas: cv, w: t * n, h: t * n, roughness: 0.85 };
}

// Dalles béton (40 × 60, posées à joints décalés), aspect strié gris.
function slabs(s, fb) {
  const [sw, sh] = s.size ?? [60, 40];             // longueur × largeur d'une dalle
  const cols = 2, rows = 4, ppc = 4;
  const W = sw * cols, H = sh * rows;
  const cv = document.createElement('canvas');
  cv.width = W * ppc; cv.height = H * ppc;
  const g = cv.getContext('2d');
  const r = rng(s.seed ?? 3);
  const [bh, bs, bl] = baseHsl(s.color ?? '#c6c5c1');
  g.fillStyle = hsl(bh, bs, bl - 18);
  g.fillRect(0, 0, cv.width, cv.height);
  for (let j = 0; j < rows; j++) {
    const shift = (j % 2) * sw / 2;
    for (let i = 0; i < cols; i++) {
     const seed = Math.floor(r() * 1e9);
     for (const off of [0, W]) {                   // la dalle qui dépasse à droite revient à gauche
      const r = rng(seed);
      const x = (i * sw + shift - off) * ppc + 1.5, y = j * sh * ppc + 1.5, w = sw * ppc - 3, h = sh * ppc - 3;
      if (x > W * ppc || x + w < 0) continue;
      const l = bl + (r() - 0.5) * 8;
      g.fillStyle = hsl(bh, bs, l);
      g.fillRect(x, y, w, h);
      for (let k = 0; k < 28; k++) {               // stries claires / sombres dans la longueur
        g.strokeStyle = hsl(bh, bs, l + (r() - 0.5) * 22, 0.25);
        g.lineWidth = 1 + r() * 4;
        const yy = y + r() * h;
        g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy + (r() - 0.5) * 10); g.stroke();
      }
     }
    }
  }
  return { canvas: cv, w: W, h: H, roughness: 0.95 };
}
