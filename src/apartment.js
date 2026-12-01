// Appartement : plan + mobilier de toutes les pièces (section "apartment" + versions de scene.json). Unités : cm.
// Repère appartement : x vers l'est, z de la façade (loggia) vers l'entrée ; three.js = (x, y, z) × 0,01.
// Bureau : ses objets (sans "room") restent dans son repère (scene.json → room) et sont décalés de 456 cm en z.
// Autres pièces : objets avec "room": "<id de pièce>", positions dans le repère appartement.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildObject, objectTypes, mat } from './objects.js';
import './furniture.js';
import { floorMaterial } from './floors.js';
import { ensureFresh } from './fresh.js';

const CM = 0.01;
const OFFICE_Z = 456; // z_appart = 456 - z_bureau
const $ = (s) => document.querySelector(s);
const rad = (d) => (d * Math.PI) / 180;
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const m2 = (v) => v.toFixed(1).replace('.', ',');

// ---------- erreurs visibles
const errors = [];
function showError(msg) {
  errors.push(msg);
  $('#error').textContent = '⚠ ' + errors.join('\n\n⚠ ');
  $('#error').hidden = false;
}
window.addEventListener('error', (e) => showError(e.message));
window.addEventListener('unhandledrejection', (e) => showError(String(e.reason?.message ?? e.reason)));

function label(text, cls = '') {
  const el = document.createElement('div');
  el.className = 'lbl ' + cls;
  el.textContent = text;
  return new CSS2DObject(el);
}

// ---------- géométrie 2D
const polyArea = (p) => Math.abs(p.reduce((s, [x, z], i) => { const [x2, z2] = p[(i + 1) % p.length]; return s + x * z2 - x2 * z; }, 0)) / 2;
function centroid(p) {
  let a = 0, cx = 0, cz = 0;
  p.forEach(([x, z], i) => {
    const [x2, z2] = p[(i + 1) % p.length];
    const k = x * z2 - x2 * z;
    a += k; cx += (x + x2) * k; cz += (z + z2) * k;
  });
  return [cx / (3 * a), cz / (3 * a)];
}
function inPoly([x, z], p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, zi] = p[i], [xj, zj] = p[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function segDist([px, pz], [ax, az], [bx, bz]) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L2)) : 0;
  return Math.hypot(px - ax - t * dx, pz - az - t * dz);
}
const edgeDist = (pt, p) => Math.min(...p.map((a, i) => segDist(pt, a, p[(i + 1) % p.length])));
function bbox(p) {
  const xs = p.map((q) => q[0]), zs = p.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

// ---------- rendu
const container = $('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.localClippingEnabled = true;
container.appendChild(renderer.domElement);
const labelRenderer = new CSS2DRenderer();
Object.assign(labelRenderer.domElement.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dcd8d2');
const persp = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
let camera = persp;
const controls = new OrbitControls(persp, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.12;
const world = new THREE.Group();
world.scale.setScalar(CM);
scene.add(world);
const aptLayer = new THREE.Group();          // objets en repère appartement
const officeLayer = new THREE.Group();       // objets du bureau (repère bureau)
officeLayer.position.z = OFFICE_Z;
world.add(aptLayer, officeLayer);

// ---------- état
let data, apt, versions = [], version = null;
const rooms = new Map();   // id -> { r, poly, area, bb, c, floor, label, walls: Set }
const walls = [];          // { w, g, h, a, b, rooms: Set }
const objs = new Map();    // id -> { o, root, anchor, room, label }
let focus = null;          // pièce affichée seule (ou null = tout l'appartement)
let mode = 'orbit';
let lowWalls = true;       // vue d'ensemble : murs coupés à mi-hauteur
let decoOn = true;
let selected = null, selBox = null, tween = null;

init().catch((e) => showError(e.message));

async function init() {
  if (await ensureFresh()) return; // code périmé après un déploiement : rechargement
  const res = await fetch('scene.json', { cache: 'no-store' });
  const txt = await res.text();
  try { data = JSON.parse(txt); } catch (e) { throw new Error(`scene.json invalide : ${e.message}`); }
  apt = data.apartment;
  if (!apt) throw new Error('scene.json : section "apartment" manquante');
  versions = Array.isArray(data.versions) && data.versions.length ? data.versions : [{ id: 'scene', label: 'Scène', objects: data.objects ?? [] }];
  buildShell();
  buildLights();
  const want = new URLSearchParams(location.search);
  showVersion(versions.find((v) => v.id === (want.get('v') ?? localStorage.getItem('homedesigner.version'))) ?? versions[0], false);
  $('#loading').remove();
  onResize();
  const start = want.get('piece');
  if (start && rooms.has(start)) enterRoom(start, false, false); else showOverview(false, false);
  history.replaceState({ piece: focus }, '');
  renderer.setAnimationLoop(loop);
  window.apartment = { THREE, scene, world, rooms, walls, objs, enterRoom, showOverview, setMode, get focus() { return focus; } };
}

// ---------- coque : sols + murs
function buildShell() {
  const H = apt.height ?? 260;
  for (const r of apt.rooms ?? []) {
    if (!Array.isArray(r.polygon) || r.polygon.length < 3) { showError(`apartment.rooms "${r.id}" : polygon invalide`); continue; }
    const shape = new THREE.Shape(r.polygon.map(([x, z]) => new THREE.Vector2(x, -z)));
    const floor = new THREE.Mesh(new THREE.ShapeGeometry(shape), floorMaterial(r.surface) ?? mat(r.floor ?? '#d8c3a0', { roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = r.outdoor ? -2 : 0;
    floor.receiveShadow = true;
    floor.userData.roomId = r.id;
    world.add(floor);
    const area = polyArea(r.polygon) / 1e4;
    const [cx, cz] = centroid(r.polygon);
    // pastille courte (sans le nom allemand du plan entre parenthèses) ; nom complet dans l'en-tête
    const l = label(`${(r.label ?? r.id).replace(/\s*\(.*\)$/, '')} · ${m2(area)} m²`, 'room');
    l.element.addEventListener('click', (e) => { e.stopPropagation(); enterRoom(r.id); });
    l.position.set(cx, 5, cz);
    world.add(l);
    rooms.set(r.id, { r, poly: r.polygon, area, bb: bbox(r.polygon), c: [cx, cz], floor, label: l, walls: new Set() });
  }

  const wallM = mat(apt.wallColor ?? '#efece6', { roughness: 0.95 });
  const extM = mat('#e2ddd5', { roughness: 1 });
  const frameM = mat('#f7f6f3', { roughness: 0.6 });
  const glassM = new THREE.MeshStandardMaterial({ color: '#cfe3ea', transparent: true, opacity: 0.25, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
  for (const w of apt.walls ?? []) {
    const a = w.from, b = w.to;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
    const T = w.thickness ?? (w.exterior ? apt.exteriorThickness ?? 24 : apt.wallThickness ?? 12);
    const h = w.height ?? H;
    const g = new THREE.Group();
    g.position.set(a[0], 0, a[1]);
    g.rotation.y = Math.atan2(-uz, ux);
    const m = w.exterior ? extM : wallM;
    const piece = (x0, x1, y0, y1) => {
      if (x1 - x0 < 0.5 || y1 - y0 < 0.5) return;
      const bx = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, T), m);
      bx.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      bx.castShadow = bx.receiveShadow = true;
      g.add(bx);
    };
    const labels = [];
    let cur = -T / 2;
    for (const o of [...(w.openings ?? [])].sort((p, q) => p.offset - q.offset)) {
      const sill = o.sill ?? 0, top = sill + o.height, f = 5;
      piece(cur, o.offset, 0, h);
      piece(o.offset, o.offset + o.width, 0, sill);
      piece(o.offset, o.offset + o.width, top, h);
      const fr = (fw, fh, x, y) => { const k = new THREE.Mesh(new THREE.BoxGeometry(fw, fh, T + 1), frameM); k.position.set(x, y, 0); g.add(k); };
      fr(f, o.height, o.offset + f / 2, sill + o.height / 2);
      fr(f, o.height, o.offset + o.width - f / 2, sill + o.height / 2);
      fr(o.width, f, o.offset + o.width / 2, top - f / 2);
      if (o.kind === 'window') {
        const gl = new THREE.Mesh(new THREE.PlaneGeometry(o.width - 2 * f, o.height - f), glassM);
        gl.position.set(o.offset + o.width / 2, sill + (o.height - f) / 2, 0);
        g.add(gl);
        if ((o.leaves ?? 1) === 2) fr(4, o.height - f, o.offset + o.width / 2, sill + (o.height - f) / 2);
      }
      const ol = label(`${o.label ?? o.id} ${o.width}`, 'dim');
      ol.position.set(o.offset + o.width / 2, 3, 0);
      g.add(ol);
      const s = o.offset + o.width / 2;
      labels.push({ l: ol, pt: [a[0] + ux * s, a[1] + uz * s] });
      cur = o.offset + o.width;
    }
    piece(cur, L + T / 2, 0, h);
    world.add(g);
    const entry = { w, g, h, a, b, T, labels, rooms: new Set() };
    walls.push(entry);
    // pièces bordées par ce mur (un point du mur à moins de T/2 + 8 cm du contour)
    for (const [id, rm] of rooms) {
      for (let s = 0; s <= L; s += 10) {
        const pt = [a[0] + ux * s, a[1] + uz * s];
        if (edgeDist(pt, rm.poly) <= T / 2 + 8) { entry.rooms.add(id); rm.walls.add(entry); break; }
      }
    }
  }
}

function buildLights() {
  scene.add(new THREE.HemisphereLight('#ffffff', '#b9b1a5', 1.5));
  const sun = new THREE.DirectionalLight('#fff4e6', 1.5);
  sun.position.set(-2, 12, -4);
  sun.target.position.set(4.5, 0, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
  scene.add(sun, sun.target);
}

// ---------- versions et objets
// Pour chaque pièce : ses objets dans la version choisie, sinon ceux de la première version (état actuel).
function roomOf(o) { return o.room ?? 'bureau'; }
function objectsFor(v) {
  const base = versions[0];
  const own = v.objects ?? [];
  const roomsIn = new Set(own.map(roomOf));
  return v === base ? own : [...own, ...(base.objects ?? []).filter((o) => !roomsIn.has(roomOf(o)))];
}

function showVersion(v, remember = true) {
  clearObjects();
  version = v;
  const list = objectsFor(v);
  const ids = new Set();
  for (const o of list) {
    if (ids.has(o.id)) showError(`id en double : "${o.id}"`);
    ids.add(o.id);
    if (!objectTypes.includes(o.type)) showError(`"${o.id}" : type inconnu "${o.type}"`);
    if (o.room && !rooms.has(o.room)) showError(`"${o.id}" : pièce "${o.room}" introuvable dans apartment.rooms`);
  }
  const pending = list.filter((o) => objectTypes.includes(o.type));
  let guard = 0;
  while (pending.length && guard++ < 5000) {
    const o = pending.shift();
    if (o.parent && !objs.has(o.parent)) { if (list.some((p) => p.id === o.parent)) pending.push(o); else showError(`"${o.id}" : parent "${o.parent}" introuvable`); continue; }
    try { addObject(o); } catch (e) { showError(e.message); }
  }
  $('#version-btn').textContent = `${v.label ?? v.id} ▾`;
  $('#version-btn').hidden = versions.length < 2;
  if (remember) localStorage.setItem('homedesigner.version', v.id);
  applyVisibility();
  updateHeader();
}

function clearObjects() {
  select(null);
  for (const e of objs.values()) if (!e.o.parent) e.root.removeFromParent();
  objs.clear();
}

function addObject(o) {
  const built = buildObject(o);
  const root = new THREE.Group();
  root.userData.objId = o.id;
  root.add(built.body);
  const anchor = new THREE.Object3D();
  anchor.position.y = built.anchorY;
  root.add(anchor);
  const p = o.position ?? {};
  const room = o.parent ? objs.get(o.parent).room : roomOf(o);
  if (o.parent) {
    root.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    objs.get(o.parent).anchor.add(root);
  } else if (o.room) {
    root.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
    aptLayer.add(root);
  } else {
    root.position.set(p.x ?? 0, p.y ?? 0, -(p.z ?? 0)); // repère du bureau (cf. room.js)
    officeLayer.add(root);
  }
  root.rotation.y = rad(o.rotation ?? 0);
  if (o.tilt) { root.rotation.order = 'YXZ'; root.rotation.x = -rad(o.tilt); }
  const entry = { o, root, anchor, room };
  if (o.type === 'desk' && o.heights) {
    const h = o.heights[o.mode ?? 'sitting'] ?? o.dims?.h ?? 72;
    built.setHeight?.(h); anchor.position.y = h;
  }
  if (!o.parent) {
    const l = label(o.label ?? o.id);
    l.position.set(0, (o.dims?.h ?? 50) + 5, 0);
    root.add(l);
    entry.label = l;
  }
  objs.set(o.id, entry);
}

// ---------- visibilité (pièce isolée, déco, plan)
function applyVisibility() {
  const plan = mode === 'top';
  for (const [id, rm] of rooms) {
    const on = !focus || id === focus;
    rm.floor.visible = on;
    rm.label.visible = !focus;
  }
  for (const w of walls) {
    w.g.visible = !focus || w.rooms.has(focus);
    w.g.scale.y = !focus && lowWalls ? Math.min(1, 110 / w.h) : 1;
    // cotes d'ouvertures : seulement celles de la pièce isolée (ou toutes en vue d'ensemble, murs hauts)
    for (const { l, pt } of w.labels) l.visible = plan && w.g.visible && (focus ? edgeDist(pt, rooms.get(focus).poly) <= w.T / 2 + 8 : !lowWalls);
  }
  for (const e of objs.values()) {
    if (e.o.parent) continue;
    const vis = e.o.visible !== false && (e.o.category !== 'deco' || decoOn) && (!focus || e.room === focus);
    e.root.visible = vis && !(plan && e.o.type === 'pendant') && !(!focus && lowWalls && e.o.type === 'pendant');
    // étiquettes en plan : meubles posés au sol seulement (ni déco, ni objets muraux / suspendus)
    if (e.label) e.label.visible = plan && !!focus && e.o.category !== 'deco' && (e.o.position?.y ?? 0) < 100;
  }
  // découpe au ras de la pièce isolée (murs qui la dépassent)
  if (focus) {
    const { x0, x1, z0, z1 } = rooms.get(focus).bb, k = 30;
    renderer.clippingPlanes = [
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -(x0 - k) * CM), new THREE.Plane(new THREE.Vector3(-1, 0, 0), (x1 + k) * CM),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -(z0 - k) * CM), new THREE.Plane(new THREE.Vector3(0, 0, -1), (z1 + k) * CM),
    ];
  } else renderer.clippingPlanes = [];
  $('#bar [data-action="low"]').hidden = !!focus;
  $('#bar [data-action="low"]').classList.toggle('active', lowWalls);
  $('#bar [data-action="back"]').hidden = !focus;
  $('#bar [data-action="deco"]').classList.toggle('off', !decoOn);
}

// murs côté caméra masqués quand une pièce est isolée
const _cam = new THREE.Vector3();
function updateCutaway() {
  if (!focus || mode !== 'orbit') return;
  const rm = rooms.get(focus);
  _cam.copy(persp.position).divideScalar(CM);
  for (const w of rm.walls) {
    // point du mur le plus proche du centre de la pièce, normale vers l'extérieur
    const [ax, az] = w.a, [bx, bz] = w.b, [cx, cz] = rm.c;
    const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
    const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / L2));
    const px = ax + t * dx, pz = az + t * dz;
    let nx = -dz, nz = dx;
    if (nx * (px - cx) + nz * (pz - cz) < 0) { nx = -nx; nz = -nz; }
    w.g.visible = (_cam.x - px) * nx + (_cam.z - pz) * nz < 0;
  }
}

// ---------- navigation pièce / appartement
let lastFocus = null;
const focusWasSet = () => lastFocus !== null;
function enterRoom(id, animate = true, push = true) {
  if (!rooms.has(id)) return;
  lastFocus = focus;
  focus = id;
  select(null);
  if (push) history.pushState({ piece: id, fromOverview: !focusWasSet() }, '', urlFor(id));
  applyVisibility();
  updateHeader();
  setMode(mode, animate);
}
function showOverview(animate = true, push = true) {
  focus = null;
  select(null);
  if (push) history.pushState({ piece: null }, '', urlFor(null));
  applyVisibility();
  updateHeader();
  setMode(mode, animate);
}
function urlFor(id) {
  const u = new URL(location.href);
  if (id) u.searchParams.set('piece', id); else u.searchParams.delete('piece');
  return u;
}
window.addEventListener('popstate', (e) => {
  const id = e.state?.piece ?? new URLSearchParams(location.search).get('piece');
  if (id && rooms.has(id)) enterRoom(id, true, false); else showOverview(true, false);
});

function updateHeader() {
  const head = $('#apt-head');
  if (!focus) {
    const inside = [...rooms.values()].filter((r) => !r.r.outdoor).reduce((s, r) => s + r.area, 0);
    head.querySelector('.t').textContent = apt.title ?? 'Appartement';
    head.querySelector('.s').innerHTML = `${m2(inside)} m² habitables · ${rooms.size} espaces<br><span class="hint">Touchez une pièce pour la voir seule</span>`;
    return;
  }
  const rm = rooms.get(focus);
  const n = [...objs.values()].filter((e) => !e.o.parent && e.room === focus).length;
  const { x0, x1, z0, z1 } = rm.bb;
  head.querySelector('.t').textContent = rm.r.label ?? focus;
  let s = `${m2(rm.area)} m² · env. ${Math.round(x1 - x0)} × ${Math.round(z1 - z0)} cm · ${n} objet${n > 1 ? 's' : ''}`;
  if (rm.r.notes) s += `<br><span class="hint">${esc(rm.r.notes)}</span>`;
  if (focus === 'bureau') s += `<br><a class="chip" href="index.html${version ? `?v=${encodeURIComponent(version.id)}` : ''}">Ouvrir le bureau détaillé (vues, VR, assis/debout) ↗</a>`;
  head.querySelector('.s').innerHTML = s;
}

// ---------- caméras
function frameBox() {
  if (focus) {
    const { x0, x1, z0, z1 } = rooms.get(focus).bb;
    return { cx: (x0 + x1) / 2 * CM, cz: (z0 + z1) / 2 * CM, sx: (x1 - x0) * CM, sz: (z1 - z0) * CM };
  }
  const all = [...rooms.values()].map((r) => r.bb);
  const x0 = Math.min(...all.map((b) => b.x0)), x1 = Math.max(...all.map((b) => b.x1));
  const z0 = Math.min(...all.map((b) => b.z0)), z1 = Math.max(...all.map((b) => b.z1));
  return { cx: (x0 + x1) / 2 * CM, cz: (z0 + z1) / 2 * CM, sx: (x1 - x0) * CM, sz: (z1 - z0) * CM };
}

function setMode(m, animate = true) {
  mode = m;
  document.querySelectorAll('#bar [data-action="orbit"], #bar [data-action="top"]').forEach((b) => b.classList.toggle('active', b.dataset.action === m));
  const f = frameBox();
  const c = new THREE.Vector3(f.cx, 0, f.cz);
  if (m === 'top') {
    tween = null;
    camera = ortho;
    controls.object = ortho;
    controls.enabled = true;
    controls.enableRotate = false;
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    ortho.position.set(c.x, 30, c.z + 0.0001);
    ortho.zoom = 1;
    fitOrtho();
    controls.target.copy(c);
    for (const w of walls) if (!focus || w.rooms.has(focus)) w.g.visible = true;
  } else {
    camera = persp;
    controls.object = persp;
    controls.enableRotate = true;
    controls.maxPolarAngle = rad(85);
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const portrait = window.innerHeight > window.innerWidth;
    const size = Math.max(f.sx, f.sz, focus ? 2.6 : 0);
    const dist = size * (portrait ? (focus ? 1.55 : 1.15) : 1.05) + (focus ? 1.2 : 0.5);
    // vue plongeante depuis le sud-est (côté entrée), un peu plus basse quand une pièce est isolée
    const elev = focus ? 0.95 : 1.15;
    const [dx, dz] = focus ? viewDir(focus) : [0.38, 0.78];
    const pos = new THREE.Vector3(c.x + dist * dx, dist * elev, c.z + dist * dz);
    flyTo(pos, c.clone().setY(focus ? 0.7 : 0.3), animate);
  }
  applyVisibility();
}

// Direction de la caméra pour une pièce : "view": [dx, dz] dans apartment.rooms, sinon la diagonale
// qui laisse les meubles hauts (armoire, frigo…) au fond plutôt que devant la caméra.
function viewDir(id) {
  const rm = rooms.get(id);
  if (Array.isArray(rm.r.view)) { const [x, z] = rm.r.view, n = Math.hypot(x, z) || 1; return [x / n * 0.86, z / n * 0.86]; }
  const tall = [...objs.values()].filter((e) => !e.o.parent && e.room === id && (e.o.dims?.h ?? 0) >= 120 && (e.o.position?.y ?? 0) < 100);
  const local = (e) => (e.o.room ? [e.o.position.x, e.o.position.z] : [e.o.position.x, OFFICE_Z - e.o.position.z]);
  let best = [0.38, 0.78], bestScore = Infinity;
  for (const [x, z] of [[0.38, 0.78], [-0.38, 0.78], [0.38, -0.78], [-0.38, -0.78], [0.78, 0.38], [-0.78, 0.38], [0.78, -0.38], [-0.78, -0.38]]) {
    const score = tall.reduce((sum, e) => { const [px, pz] = local(e); return sum + Math.max(0, (px - rm.c[0]) * x + (pz - rm.c[1]) * z) * (e.o.dims.h / 100); }, 0);
    if (score < bestScore - 1) { bestScore = score; best = [x, z]; }
  }
  return best;
}

function fitOrtho() {
  const f = frameBox();
  const aspect = window.innerWidth / window.innerHeight;
  const pad = focus ? 0.9 : 0.6;
  let hh = (f.sz + pad) / 2;
  if ((f.sx + pad) / 2 / aspect > hh) hh = (f.sx + pad) / 2 / aspect;
  hh *= 1.3; // place pour l'en-tête et la barre
  const shift = hh * 0.05;
  Object.assign(ortho, { left: -hh * aspect, right: hh * aspect, top: hh + shift, bottom: -hh + shift });
  ortho.updateProjectionMatrix();
}

function flyTo(pos, target, animate) {
  if (!animate) { persp.position.copy(pos); controls.target.copy(target); controls.update(); return; }
  tween = { p0: persp.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, start: performance.now(), dur: 650 };
  controls.enabled = false;
}
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
function stepTween(now) {
  if (!tween) return;
  const k = Math.min(1, (now - tween.start) / tween.dur), e = ease(k);
  persp.position.lerpVectors(tween.p0, tween.p1, e);
  controls.target.lerpVectors(tween.t0, tween.t1, e);
  persp.lookAt(controls.target);
  if (k >= 1) { tween = null; controls.enabled = true; controls.update(); }
}

function loop(now) {
  stepTween(now);
  if (!tween) controls.update();
  updateCutaway();
  if (selBox && selected) selBox.setFromObject(selected.root);
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  persp.aspect = w / h;
  persp.fov = h > w ? 62 : 50;
  persp.updateProjectionMatrix();
  if (rooms.size) fitOrtho();
}
window.addEventListener('resize', onResize);

// ---------- toucher : pièce (vue d'ensemble) ou objet (pièce isolée)
const ray = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y), dt = performance.now() - down.t;
  down = null;
  if (moved > 10 || dt > 500) return;
  pick(e.clientX, e.clientY);
});
function isShown(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }
function pick(x, y) {
  const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const targets = [aptLayer, officeLayer, ...[...rooms.values()].map((r) => r.floor), ...walls.map((w) => w.g)];
  for (const h of ray.intersectObjects(targets, true)) {
    if (!h.object.isMesh || !isShown(h.object)) continue;
    if (renderer.clippingPlanes.some((pl) => pl.distanceToPoint(h.point) < 0)) continue;
    let p = h.object;
    while (p && !p.userData.objId && !p.userData.roomId) p = p.parent;
    if (!p) { // un mur : en vue d'ensemble, la pièce sous le point touché
      if (!focus) roomAt(h.point);
      return focus ? select(null) : undefined;
    }
    if (p.userData.roomId) return focus ? select(null) : enterRoom(p.userData.roomId);
    const entry = objs.get(p.userData.objId);
    if (!focus) return enterRoom(entry.room);
    return select(entry);
  }
  select(null);
}
function roomAt(pt) {
  const q = [pt.x / CM, pt.z / CM];
  for (const [id, rm] of rooms) if (inPoly(q, rm.poly)) return enterRoom(id);
}

function select(entry) {
  selected = entry;
  if (selBox) { scene.remove(selBox); selBox = null; }
  if (!entry) { $('#sheet').hidden = true; return; }
  selBox = new THREE.BoxHelper(entry.root, '#f0b429');
  scene.add(selBox);
  const { o } = entry, d = o.dims ?? {}, p = o.position ?? {};
  const fmt = (v) => (v == null ? '–' : Math.round(v * 10) / 10);
  let h = `<h3>${esc(o.label ?? o.id)}</h3>`;
  h += `<div class="sub">${esc(o.id)} · ${esc(o.type)}${o.parent ? ` · posé sur ${esc(objs.get(o.parent)?.o.label ?? o.parent)}` : ''}${o.category ? ` · ${esc(o.category)}` : ''}</div>`;
  h += `<div class="dims">${fmt(d.w)} × ${fmt(d.d)} × ${fmt(d.h)} cm <small style="font-weight:400;color:var(--muted)">(L × P × H)</small></div>`;
  h += `<div class="sub">Position x ${fmt(p.x)} · z ${fmt(p.z)} · y ${fmt(p.y)} · rot ${o.rotation ?? 0}°${o.room ? '' : ' (repère du bureau)'}</div>`;
  if (o.toMeasure?.length) h += `<div>${o.toMeasure.map((t) => `<span class="tag">À MESURER : ${esc(t)}</span>`).join('')}</div>`;
  if (o.notes) h += `<div class="notes">${esc(o.notes)}</div>`;
  $('#sheet-body').innerHTML = h;
  $('#versions').hidden = true;
  $('#sheet').hidden = false;
}

// ---------- barre et menus
$('#bar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]');
  if (!b) return;
  const a = b.dataset.action;
  if (a === 'back') { if (history.state?.fromOverview) history.back(); else showOverview(); }
  else if (a === 'orbit' || a === 'top') setMode(a);
  else if (a === 'low') { lowWalls = !lowWalls; applyVisibility(); }
  else if (a === 'deco') { decoOn = !decoOn; applyVisibility(); if (selected && !selected.root.visible) select(null); }
  else if (a === 'office') location.href = 'index.html';
});
$('#version-btn').addEventListener('click', () => {
  const list = $('#versions-list');
  list.innerHTML = '';
  for (const v of versions) {
    const b = document.createElement('button');
    b.className = v === version ? 'current' : '';
    b.innerHTML = `${esc(v.label ?? v.id)}<small>${(v.objects ?? []).length} objets${v.notes ? ' · ' + esc(v.notes) : ''}</small>`;
    b.onclick = () => { $('#versions').hidden = true; showVersion(v); };
    list.appendChild(b);
  }
  $('#sheet').hidden = true;
  $('#versions').hidden = false;
});
document.querySelectorAll('.sheet-close').forEach((b) => b.addEventListener('click', () => {
  b.closest('.sheet').hidden = true;
  if (b.closest('#sheet')) select(null);
}));
