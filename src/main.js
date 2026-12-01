import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildObject, objectTypes } from './objects.js';
import { buildRoom, V, label } from './room.js';
import './furniture.js'; // types canapé, lit, cuisine… (pièces de l'appartement)
import { ensureFresh } from './fresh.js';

const CM = 0.01; // scene.json est en cm, three.js travaille en mètres
const $ = (s) => document.querySelector(s);
const rad = (d) => (d * Math.PI) / 180;

// ---------- erreurs visibles (pratique quand on édite scene.json depuis un téléphone)
const errors = [];
function showError(msg) {
  errors.push(msg);
  const el = $('#error');
  el.textContent = '⚠ ' + errors.join('\n\n⚠ ');
  el.hidden = false;
}
window.addEventListener('error', (e) => showError(e.message));
window.addEventListener('unhandledrejection', (e) => showError(String(e.reason?.message ?? e.reason)));

// ---------- rendu
const container = $('#viewport');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.domElement.style.position = 'fixed';
labelRenderer.domElement.style.inset = '0';
labelRenderer.domElement.style.pointerEvents = 'none';
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#dcd8d2');

const persp = new THREE.PerspectiveCamera(50, 1, 0.05, 100);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
let camera = persp;

const controls = new OrbitControls(persp, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.12;

const world = new THREE.Group();
world.scale.setScalar(CM);
scene.add(world);

// ---------- état
let data, room, roomCenter;
const objs = new Map(); // id -> { o, root, anchor, body, setHeight, label }
let mode = 'orbit';
let decoOn = true;
let selected = null;
let selBox = null;
let vr = null;
let tween = null;
let versions = [];   // [{ id, label, objects }]
let version = null;  // version affichée

// ---------- chargement
init().catch((e) => showError(e.message));

async function init() {
  if (await ensureFresh()) return; // code périmé après un déploiement : rechargement
  const res = await fetch('scene.json', { cache: 'no-store' });
  const txt = await res.text();
  try {
    data = JSON.parse(txt);
  } catch (e) {
    const m = /position (\d+)/.exec(e.message);
    let where = '';
    if (m) {
      const pos = +m[1];
      const line = txt.slice(0, pos).split('\n').length;
      where = `\nLigne ${line} : ${txt.split('\n')[line - 1]?.trim()}`;
    }
    throw new Error(`scene.json invalide : ${e.message}${where}`);
  }
  versions = readVersions(data);
  validate(data);
  buildLights();
  room = buildRoom(data.room);
  world.add(room.group);
  const c = room.corners;
  roomCenter = V(c.W / 2, Math.max(c.left, c.right) / 2).multiplyScalar(CM);
  buildVRZone();
  buildViewsMenu();
  showVersion(pickInitialVersion(), false);
  setMode('orbit', false);
  $('#loading').remove();
  onResize();
  renderer.setAnimationLoop(loop);
  window.viewer = { THREE, scene, world, objs, room, get vr() { return vr; }, setMode, showVersion, get version() { return version; } }; // debug console
}

function validate(d) {
  if (!d.room) throw new Error('scene.json : section "room" manquante');
  if (!versions.length) throw new Error('scene.json : aucune version (ajouter "versions": [{ "id", "label", "objects" }])');
  const vids = new Set();
  for (const v of versions) {
    if (vids.has(v.id)) showError(`version en double : "${v.id}"`);
    vids.add(v.id);
    const where = versions.length > 1 ? `[${v.label ?? v.id}] ` : '';
    const ids = new Set();
    for (const o of officeObjects(v)) {
      if (!o.id) showError(`${where}Objet sans "id" : ${JSON.stringify(o).slice(0, 80)}`);
      if (ids.has(o.id)) showError(`${where}id en double : "${o.id}"`);
      ids.add(o.id);
      if (!objectTypes.includes(o.type)) showError(`${where}"${o.id}" : type inconnu "${o.type}". Types possibles : ${objectTypes.join(', ')}`);
    }
    for (const o of officeObjects(v)) if (o.parent && !ids.has(o.parent)) showError(`${where}"${o.id}" : parent "${o.parent}" introuvable`);
  }
}

// ---------- versions (calques) d'une pièce : "versions": [{ "id", "label", "objects": [...] }]
// Ancien format accepté : "objects" à la racine = une seule version.
// Les objets avec "room" (autre que "bureau") appartiennent aux autres pièces de l'appartement (appart.html).
function officeObjects(v) {
  const list = v.objects ?? [], byId = new Map(list.map((o) => [o.id, o]));
  const roomOf = (o, depth = 0) => (o.room ?? (o.parent && byId.has(o.parent) && depth < 20 ? roomOf(byId.get(o.parent), depth + 1) : 'bureau'));
  return list.filter((o) => roomOf(o) === 'bureau'); // un objet posé hérite de la pièce de son parent
}

function readVersions(d) {
  if (Array.isArray(d.versions) && d.versions.length) return d.versions.map((v, i) => ({ ...v, id: v.id ?? `v${i + 1}` }));
  return d.objects ? [{ id: 'scene', label: 'Scène', objects: d.objects }] : [];
}
const LABELS_KEY = 'homedesigner.versionLabels';
function localLabels() { try { return JSON.parse(localStorage.getItem(LABELS_KEY)) ?? {}; } catch { return {}; } }
function versionLabel(v) { return localLabels()[v.id] ?? v.label ?? v.id; }

function pickInitialVersion() {
  const want = new URLSearchParams(location.search).get('v') ?? localStorage.getItem('homedesigner.version');
  return versions.find((v) => v.id === want) ?? versions[0];
}

function clearObjects() {
  select(null);
  for (const e of objs.values()) {
    if (!e.o.parent) e.root.removeFromParent();
    e.beams?.removeFromParent();
  }
  objs.clear();
}

function showVersion(v, remember = true) {
  if (typeof v === 'string') v = versions.find((x) => x.id === v);
  if (!v) return;
  clearObjects();
  version = v;
  buildObjects(officeObjects(v));
  world.updateMatrixWorld(true);
  buildProjections();
  updateDeskLabel();
  applyVisibility();
  if (mode === 'top') refreshPlanView();
  $('#version-badge').textContent = versionLabel(v);
  $('#version-badge').hidden = versions.length < 2;
  $('#bar [data-action="versions"]').hidden = versions.length < 2;
  if (remember) {
    localStorage.setItem('homedesigner.version', v.id);
    const url = new URL(location.href);
    url.searchParams.set('v', v.id);
    history.replaceState(null, '', url);
  }
  buildVersionsMenu();
}

function buildVersionsMenu() {
  const list = $('#versions-list');
  list.innerHTML = '';
  for (const v of versions) {
    const row = document.createElement('div');
    row.className = 'version-row';
    const b = document.createElement('button');
    b.className = v === version ? 'current' : '';
    b.innerHTML = `${esc(versionLabel(v))}<small>${officeObjects(v).length} objets${v.notes ? ' · ' + esc(v.notes) : ''}</small>`;
    b.onclick = () => { $('#versions').hidden = true; showVersion(v); };
    const r = document.createElement('button');
    r.className = 'rename'; r.setAttribute('aria-label', 'Renommer'); r.textContent = '✏️';
    r.onclick = () => {
      const name = prompt(`Nouveau nom pour « ${versionLabel(v)} »\n(enregistré sur cet appareil ; pour tout le monde, changer "label" dans scene.json)`, versionLabel(v));
      if (name == null) return;
      const all = localLabels();
      if (name.trim() && name.trim() !== v.label) all[v.id] = name.trim(); else delete all[v.id];
      localStorage.setItem(LABELS_KEY, JSON.stringify(all));
      if (v === version) $('#version-badge').textContent = versionLabel(v);
      buildVersionsMenu();
    };
    row.append(b, r);
    list.appendChild(row);
  }
}
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

function buildLights() {
  const hemi = new THREE.HemisphereLight('#ffffff', '#b9b1a5', 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff4e6', 1.6);
  const c = roomCenterGuess();
  sun.position.set(c.x + 1.5, 6, c.z + 2.5);
  sun.target.position.copy(c);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 15 });
  scene.add(sun, sun.target);
}
function roomCenterGuess() {
  const r = data.room;
  return new THREE.Vector3(r.width / 2 * CM, 0, -(r.lengthLong + r.lengthShort) / 4 * CM);
}

// ---------- objets
function buildObjects(list) {
  const pending = list.filter((o) => objectTypes.includes(o.type));
  // ordre : parents avant enfants
  let guard = 0;
  while (pending.length && guard++ < 1000) {
    const o = pending.shift();
    if (o.parent && !objs.has(o.parent)) {
      if (list.some((p) => p.id === o.parent)) pending.push(o);
      continue;
    }
    try { addObject(o); } catch (e) { showError(e.message); }
  }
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
  if (o.parent) {
    const parent = objs.get(o.parent);
    root.position.set(p.x ?? 0, p.y ?? 0, p.z ?? 0); // repère local du parent, sur son dessus
    parent.anchor.add(root);
  } else {
    root.position.copy(V(p.x ?? 0, p.z ?? 0, p.y ?? 0));
    world.add(root);
  }
  root.rotation.y = rad(o.rotation ?? 0);
  if (o.tilt) { root.rotation.order = 'YXZ'; root.rotation.x = -rad(o.tilt); } // penché en arrière (appuyé au mur)

  const entry = { o, root, anchor, body: built.body, setHeight: built.setHeight, lens: built.lens };
  objs.set(o.id, entry);

  if (o.type === 'desk' && o.heights) {
    const h = o.heights[o.mode ?? 'sitting'] ?? o.dims?.h ?? 72;
    setDeskHeight(entry, h, false);
  }
  if (!o.parent) {
    const l = label(o.label ?? o.id);
    l.position.set(0, (o.dims?.h ?? 50) + 5, 0);
    root.add(l);
    entry.label = l;
  }
  if (o.model || o.type === 'gltf') loadModel(entry);
}

const gltfLoader = new GLTFLoader();
function loadModel(entry) {
  const { o } = entry;
  const url = o.model ?? o.src;
  if (!url) return showError(`"${o.id}" : type gltf sans "model"`);
  entry.modelStatus = 'chargement…';
  gltfLoader.load(url, (gltf) => {
    const model = gltf.scene;
    model.scale.setScalar(o.modelScale ?? 100); // Blender exporte en mètres
    model.updateMatrixWorld(true);
    let bb = new THREE.Box3().setFromObject(model);
    const size = bb.getSize(new THREE.Vector3());
    const d = o.dims ?? {};
    if (o.modelFit === 'stretch' && d.w && d.h && d.d) {
      model.scale.multiply(new THREE.Vector3(d.w / size.x, d.h / size.y, d.d / size.z));
    } else if (o.modelFit === 'contain' && d.w && d.h && d.d) {
      model.scale.multiplyScalar(Math.min(d.w / size.x, d.h / size.y, d.d / size.z));
    }
    model.updateMatrixWorld(true);
    bb = new THREE.Box3().setFromObject(model);
    const ctr = bb.getCenter(new THREE.Vector3());
    const wrap = new THREE.Group();
    model.position.sub(new THREE.Vector3(ctr.x, bb.min.y, ctr.z));
    wrap.add(model);
    model.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
    entry.root.remove(entry.body);
    entry.root.add(wrap);
    entry.body = wrap;
    entry.modelStatus = 'chargé';
    checkVR();
  }, undefined, (err) => {
    entry.modelStatus = 'échec du chargement';
    showError(`"${o.id}" : impossible de charger ${url} (${err.message ?? err}). Primitive conservée.`);
  });
}

function setDeskHeight(entry, h, animate = true) {
  const from = entry.anchor.position.y;
  const apply = (v) => { entry.setHeight?.(v); entry.anchor.position.y = v; };
  if (!animate) { apply(h); return; }
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 600);
    apply(from + (h - from) * ease(k));
    if (k < 1) requestAnimationFrame(step); else { checkVR(); refreshSelBox(); }
  };
  step();
}

function buildProjections() {
  for (const { o, root } of objs.values()) {
    if (o.type !== 'projection' || !o.source) continue;
    const src = objs.get(o.source);
    if (!src) { showError(`"${o.id}" : source "${o.source}" introuvable`); continue; }
    const lens = (src.lens ?? new THREE.Vector3(0, 5, 0)).clone();
    src.root.localToWorld(lens);
    world.worldToLocal(lens);
    const { w, h } = o.dims;
    const corners = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]].map(([x, y]) => {
      const v = new THREE.Vector3(x, y, 0);
      root.localToWorld(v);
      return world.worldToLocal(v);
    });
    const pts = [];
    for (const cpt of corners) pts.push(lens, cpt);
    const beams = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 }));
    const pos = [];
    for (let i = 0; i < 4; i++) pos.push(...lens.toArray(), ...corners[i].toArray(), ...corners[(i + 1) % 4].toArray());
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const cone = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: '#fffbe8', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false }));
    const g = new THREE.Group();
    g.add(beams, cone);
    g.userData.beamFor = o.id;
    world.add(g);
    objs.get(o.id).beams = g;
  }
}

// ---------- zone VR
function buildVRZone() {
  const z = data.vrZone;
  if (!z) return;
  const g = new THREE.Group();
  g.position.copy(V(z.x, z.z, 0.4));
  g.rotation.y = rad(z.rotation ?? 0);
  const fillM = new THREE.MeshBasicMaterial({ color: '#3aa55d', transparent: true, opacity: 0.12, depthWrite: false });
  const dashM = new THREE.MeshBasicMaterial({ color: '#2f7d48' });
  const fill = new THREE.Mesh(new THREE.PlaneGeometry(z.w, z.d), fillM);
  fill.rotation.x = -Math.PI / 2;
  g.add(fill);
  const dash = 14, gap = 9, thick = 3;
  const edge = (len, cx, cz, horiz) => {
    for (let s = -len / 2; s < len / 2; s += dash + gap) {
      const l = Math.min(dash, len / 2 - s);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(horiz ? l : thick, horiz ? thick : l), dashM);
      m.rotation.x = -Math.PI / 2;
      m.position.set(horiz ? cx + s + l / 2 : cx, 0.1, horiz ? cz : cz + s + l / 2);
      g.add(m);
    }
  };
  edge(z.w, 0, -z.d / 2, true); edge(z.w, 0, z.d / 2, true);
  edge(z.d, -z.w / 2, 0, false); edge(z.d, z.w / 2, 0, false);
  const l = label(`${z.label ?? 'Zone VR'} ${z.w}×${z.d}`, 'vr');
  l.position.set(0, 2, 0);
  g.add(l);
  world.add(g);
  vr = { z, g, fillM, dashM, label: l, intruders: [] };
}

function checkVR() {
  if (!vr) return;
  const { z } = vr;
  world.updateMatrixWorld(true);
  // rectangle VR dans son repère local
  const inv = new THREE.Matrix4().copy(vr.g.matrixWorld).invert();
  const intr = [];
  for (const e of objs.values()) {
    if (e.o.parent || e.o.vrIgnore || !e.root.visible) continue;
    const box = new THREE.Box3();
    // boîte de l'objet exprimée dans le repère de la zone (gère la rotation de la zone)
    e.root.updateWorldMatrix(true, true);
    e.root.traverseVisible((m) => {
      if (!m.isMesh || !m.geometry) return;
      // un objet posé dessus peut aussi être ignoré (ex. feuillage souple qui dépasse)
      let owner = m; while (owner && !owner.userData.objId) owner = owner.parent;
      if (owner && owner !== e.root && objs.get(owner.userData.objId)?.o.vrIgnore) return;
      if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      box.union(b);
    });
    if (box.isEmpty()) continue;
    const tol = 0.5;
    if (box.max.x > -z.w / 2 + tol && box.min.x < z.w / 2 - tol && box.max.z > -z.d / 2 + tol && box.min.z < z.d / 2 - tol) intr.push(e);
  }
  vr.intruders = intr;
  const bad = intr.length > 0;
  vr.fillM.color.set(bad ? '#e0413b' : '#3aa55d');
  vr.fillM.opacity = bad ? 0.18 : 0.12;
  vr.dashM.color.set(bad ? '#c22e28' : '#2f7d48');
  vr.label.element.classList.toggle('bad', bad);
  const b = $('#vr-badge');
  b.hidden = !(z.visible ?? true);
  b.classList.toggle('bad', bad);
  b.textContent = bad ? `VR ⚠ ${intr.length} objet${intr.length > 1 ? 's' : ''}` : 'VR ✓ libre';
}

// ---------- visibilité / déco
function applyVisibility() {
  for (const e of objs.values()) {
    const { o } = e;
    const vis = o.visible !== false && (o.category !== 'deco' || decoOn);
    e.root.visible = vis;
    if (e.beams) e.beams.visible = vis;
  }
  if (vr) vr.g.visible = vr.z.visible ?? true;
  refreshPlanView();
  checkVR();
}

function refreshPlanView() {
  const plan = mode === 'top';
  for (const l of room.planLabels) l.visible = plan;
  for (const e of objs.values()) {
    if (e.label) e.label.visible = plan && e.root.visible;
    // en plan : masquer ce qui pend du plafond
    if (e.o.type === 'pendant') e.root.visible = !plan && e.o.visible !== false && (e.o.category !== 'deco' || decoOn);
  }
  if (vr) vr.label.visible = plan;
}

// ---------- caméras / modes
function setMode(m, animate = true, vp = null) {
  mode = m;
  document.querySelectorAll('#bar [data-action]').forEach((b) => b.classList.toggle('active', b.dataset.action === (m === 'eye' ? 'views' : m)));
  const c = roomCenter;
  controls.enabled = true;
  if (m === 'top') {
    camera = ortho;
    controls.object = ortho;
    controls.enableRotate = false;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    controls.target.copy(c);
    ortho.position.set(c.x, 20, c.z + 0.0001);
    ortho.zoom = 1;
    fitOrtho();
    ortho.lookAt(c);
    controls.update();
  } else {
    camera = persp;
    controls.object = persp;
    controls.enableRotate = true;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    if (m === 'orbit') {
      controls.enablePan = true;
      controls.enableZoom = true;
      controls.rotateSpeed = 0.8;
      controls.minDistance = 0.5;
      controls.maxDistance = 18;
      controls.maxPolarAngle = rad(88);
      const portrait = window.innerHeight > window.innerWidth;
      const dist = portrait ? 1.3 : 0.85;
      const pos = new THREE.Vector3(c.x - 3.2 * dist, 5.2 * dist, c.z + 4.4 * dist);
      flyTo(pos, c.clone().setY(0.6), animate);
    } else if (m === 'eye' && vp) {
      controls.enablePan = false;
      controls.enableZoom = false;
      controls.rotateSpeed = -0.35;
      controls.minDistance = 0;
      controls.maxDistance = Infinity;
      controls.maxPolarAngle = Math.PI;
      const pos = V(vp.position.x, vp.position.z, vp.position.y).multiplyScalar(CM);
      const tgt = V(vp.target.x, vp.target.z, vp.target.y).multiplyScalar(CM);
      flyTo(pos, tgt, animate, () => {
        // cible juste devant l'œil : la rotation devient "regarder autour"
        const dir = tgt.clone().sub(pos).normalize();
        controls.target.copy(pos).addScaledVector(dir, 0.01);
        controls.update();
      });
    }
  }
  for (const w of room.walls) w.group.visible = true;
  applyFov();
  refreshPlanView();
}

function fitOrtho() {
  const c = room.corners;
  const aspect = window.innerWidth / window.innerHeight;
  const W = (c.W + 120) * CM, L = (Math.max(c.left, c.right) + 120) * CM;
  let hh = L / 2;
  if ((W / 2) / aspect > hh) hh = (W / 2) / aspect;
  hh *= 1.08;
  Object.assign(ortho, { left: -hh * aspect, right: hh * aspect, top: hh, bottom: -hh });
  ortho.updateProjectionMatrix();
}

function flyTo(pos, target, animate, done) {
  if (!animate) {
    persp.position.copy(pos); controls.target.copy(target); controls.update(); done?.();
    return;
  }
  tween = { p0: persp.position.clone(), t0: controls.target.clone(), p1: pos, t1: target, start: performance.now(), dur: 700, done };
  controls.enabled = false;
}

function stepTween(now) {
  if (!tween) return;
  const k = Math.min(1, (now - tween.start) / tween.dur);
  const e = ease(k);
  persp.position.lerpVectors(tween.p0, tween.p1, e);
  controls.target.lerpVectors(tween.t0, tween.t1, e);
  persp.lookAt(controls.target);
  if (k >= 1) {
    const d = tween.done;
    tween = null;
    controls.enabled = true;
    controls.update();
    d?.();
  }
}
const ease = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

// murs côté caméra masqués
const _cam = new THREE.Vector3();
function updateWalls() {
  if (mode !== 'orbit') return;
  _cam.copy(persp.position).divideScalar(CM);
  for (const w of room.walls) {
    w.group.visible = _cam.clone().sub(w.mid).dot(w.nIn) > 0;
  }
}

function loop(now) {
  stepTween(now);
  if (!tween) controls.update();
  updateWalls();
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
}

function applyFov() {
  const portrait = window.innerHeight > window.innerWidth;
  persp.fov = mode === 'eye' ? (portrait ? 80 : 62) : (portrait ? 62 : 50);
  persp.updateProjectionMatrix();
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  labelRenderer.setSize(w, h);
  persp.aspect = w / h;
  applyFov();
  if (room) fitOrtho();
}
window.addEventListener('resize', onResize);

// ---------- sélection au toucher
const ray = new THREE.Raycaster();
let down = null;
renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
  const dt = performance.now() - down.t;
  down = null;
  if (moved > 10 || dt > 500) return;
  pick(e.clientX, e.clientY);
});

function isShown(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

function pick(x, y) {
  const ndc = new THREE.Vector2((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const targets = [...[...objs.values()].filter((e) => !e.o.parent).map((e) => e.root), ...room.walls.map((w) => w.group)];
  const hits = ray.intersectObjects(targets, true);
  for (const h of hits) {
    if (!isShown(h.object) || !h.object.isMesh) continue;
    let p = h.object;
    while (p && !p.userData.objId) p = p.parent;
    if (!p) return select(null); // un mur
    return select(objs.get(p.userData.objId));
  }
  select(null);
}

function select(entry) {
  selected = entry;
  if (selBox) { scene.remove(selBox); selBox = null; }
  if (!entry) { $('#sheet').hidden = true; return; }
  selBox = new THREE.BoxHelper(entry.root, '#f0b429');
  scene.add(selBox);
  showInfo(entry);
}
function refreshSelBox() { if (selBox && selected) selBox.setFromObject(selected.root); }

function showInfo(entry) {
  const { o } = entry;
  const d = o.dims ?? {};
  const p = o.position ?? {};
  const esc = (s) => String(s ?? '').replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  let h = `<h3>${esc(o.label ?? o.id)}</h3>`;
  h += `<div class="sub">${esc(o.id)} · ${esc(o.type)}${o.parent ? ` · posé sur ${esc(objs.get(o.parent)?.o.label ?? o.parent)}` : ''}${o.category ? ` · ${esc(o.category)}` : ''}</div>`;
  h += `<div class="dims">${fmt(d.w)} × ${fmt(d.d)} × ${fmt(d.h)} cm <small style="font-weight:400;color:var(--muted)">(L × P × H)</small></div>`;
  if (o.type === 'desk' && o.heights) h += `<div class="sub">Hauteur actuelle : ${Math.round(entry.anchor.position.y)} cm (assis ${o.heights.sitting} / debout ${o.heights.standing})</div>`;
  h += `<div class="sub">Position x ${fmt(p.x)} · z ${fmt(p.z)} · y ${fmt(p.y)} · rot ${o.rotation ?? 0}°</div>`;
  if (o.toMeasure?.length) h += `<div>${o.toMeasure.map((t) => `<span class="tag">À MESURER : ${esc(t)}</span>`).join('')}</div>`;
  if (entry.modelStatus) h += `<div class="sub">Modèle 3D : ${esc(o.model)} (${entry.modelStatus})</div>`;
  if (o.notes) h += `<div class="notes">${esc(o.notes)}</div>`;
  $('#sheet-body').innerHTML = h;
  $('#views').hidden = true;
  $('#sheet').hidden = false;
}
const fmt = (v) => (v == null ? '–' : Math.round(v * 10) / 10);

// ---------- UI
function buildViewsMenu() {
  const list = $('#views-list');
  const add = (lbl, sub, fn) => {
    const b = document.createElement('button');
    b.innerHTML = `${lbl}${sub ? `<small>${sub}</small>` : ''}`;
    b.onclick = () => { $('#views').hidden = true; fn(); };
    list.appendChild(b);
  };
  add('Vue d\'ensemble', '3D orbite', () => setMode('orbit'));
  add('Vue de dessus', 'plan coté', () => setMode('top'));
  for (const vp of data.viewpoints ?? []) add(vp.label, `${vp.position.y} cm`, () => setMode('eye', true, vp));
}

function desks() { return [...objs.values()].filter((e) => e.o.type === 'desk' && e.o.heights); }
function updateDeskLabel() {
  const d = desks()[0];
  $('#desk-label').textContent = d ? (d.o.mode === 'standing' ? 'Debout' : 'Assis') : '–';
}

$('#bar').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const a = b.dataset.action;
  if (a === 'orbit') setMode('orbit');
  else if (a === 'top') setMode('top');
  else if (a === 'views') { $('#sheet').hidden = true; $('#versions').hidden = true; $('#views').hidden = !$('#views').hidden; }
  else if (a === 'versions') { $('#sheet').hidden = true; $('#views').hidden = true; $('#versions').hidden = !$('#versions').hidden; }
  else if (a === 'desk') {
    for (const d of desks()) {
      d.o.mode = d.o.mode === 'standing' ? 'sitting' : 'standing';
      setDeskHeight(d, d.o.heights[d.o.mode]);
    }
    updateDeskLabel();
    if (selected) setTimeout(() => showInfo(selected), 650);
  } else if (a === 'deco') {
    decoOn = !decoOn;
    b.classList.toggle('off', !decoOn);
    applyVisibility();
    if (selected && !selected.root.visible) select(null);
  }
});
document.querySelectorAll('.sheet-close').forEach((b) => b.addEventListener('click', () => {
  b.closest('.sheet').hidden = true;
  if (b.closest('#sheet')) select(null);
}));
$('#version-badge').addEventListener('click', () => { $('#sheet').hidden = true; $('#views').hidden = true; $('#versions').hidden = false; });
$('#vr-badge').addEventListener('click', () => {
  if (!vr) return;
  const list = vr.intruders.map((e) => `• ${e.o.label ?? e.o.id}`).join('\n');
  $('#sheet-body').innerHTML = `<h3>${vr.z.label ?? 'Zone VR'} ${vr.z.w}×${vr.z.d} cm</h3>
    <div class="notes">${vr.intruders.length ? `Objets qui empiètent :\n${list}` : 'Aucun objet dans la zone. ✓'}\n\n${vr.z.notes ?? ''}</div>`;
  $('#views').hidden = true;
  $('#sheet').hidden = false;
});
