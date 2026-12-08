// Little 3D renders for shop cards: one offscreen renderer, a queue, and a
// cache of data URLs. Cards get a placeholder first and the image when ready.
import * as THREE from 'three';
import { createAvatar } from '../cosmetics/avatar.js';
import { createPetModel } from '../cosmetics/pets.js';

const SIZE = 160;
// Emote thumbnails use the in-game emote poses once game/actor.js is loaded.
let emotePoser = null;
export function setThumbPoser(fn) { emotePoser = fn; }
let gl = null, scene = null, cam = null;
const cache = new Map();
const queue = [];
let busy = false;

function setup() {
  gl = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  gl.setPixelRatio(1);
  gl.setSize(SIZE, SIZE, false);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7a6a, 2.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(1.5, 2, -2);
  scene.add(sun);
  cam = new THREE.PerspectiveCamera(30, 1, 0.05, 50);
}

// spec: { kind: 'avatar'|'pet', view: 'full'|'head'|'back', look, hat, cape, face, back, held, pose, pet, golden, name }
function render(spec) {
  if (!gl) setup();
  const obj = new THREE.Group();
  let target = new THREE.Vector3(0, 0.95, 0), dist = 4.2, yaw = 0.5;
  if (spec.kind === 'pet') {
    const p = createPetModel(spec.pet, { golden: spec.golden });
    p.update(0.016, 0);
    obj.add(p.root);
    // Measure without the ground shadow so flying pets fill the frame.
    const shadows = [];
    p.root.traverse((o) => { if (o.geometry?.type === 'CircleGeometry' || o === p.root.userData.shadow) shadows.push(o); });
    for (const o of shadows) o.parent?.remove(o);
    const box = new THREE.Box3().setFromObject(p.root, true);
    const size = box.getSize(new THREE.Vector3());
    target = box.getCenter(new THREE.Vector3());
    dist = Math.max(size.x, size.y, size.z) * 2.6 + 0.4;
    yaw = 0.7;
  } else {
    const m = createAvatar({ name: spec.name ?? 'player', look: spec.look, hat: spec.hat, cape: spec.cape, face: spec.face, back: spec.back, shoulder: spec.shoulder, hands: spec.hands, boots: spec.boots, showName: false, color: spec.color });
    m.shadow.visible = false;
    if (spec.held) { try { m.setHeld(spec.held); } catch { /* unknown item */ } }
    m.animate(0.016, { speed: 0 });
    if (m.lids) m.lids.visible = false;
    // Emote thumbnails: a pose in radians, { armR: [x, y, z], armL, legR, legL, torso, head, body, y }.
    if (spec.emote && emotePoser) {
      try { emotePoser(m, spec.emote, spec.t ?? 0.5); } catch { /* fall back to spec.pose */ }
      dist = 4.2; target.set(0, 1.12, 0); yaw = 0.35;
    } else if (spec.pose) {
      for (const part of ['armR', 'armL', 'legR', 'legL', 'torso', 'head', 'body']) {
        const v = spec.pose[part];
        if (v && m[part]) m[part].rotation.set(v[0] ?? 0, v[1] ?? 0, v[2] ?? 0);
      }
      if (spec.pose.y) m.root.position.y = spec.pose.y;
      if (spec.pose.spin) m.root.rotation.y = spec.pose.spin;
      dist = 4.2; target.set(0, 1.12, 0); yaw = 0.35;
    }
    obj.add(m.root);
    if (spec.view === 'head') { target.set(0, 1.62, 0); dist = 1.9; yaw = 0.45; }
    if (spec.view === 'back') { target.set(0, 1.15, 0); dist = 3.6; yaw = Math.PI - 0.55; }
    if (spec.view === 'shoulder') { target.set(0.26, 1.5, 0); dist = 2.0; yaw = -0.7; }   // buddies ride the left shoulder (+x)
    if (spec.view === 'hands') { target.set(0, 0.85, 0); dist = 2.7; yaw = 0.35; }
    if (spec.view === 'feet') { target.set(0, 0.32, 0); dist = 2.1; yaw = 0.55; }
  }
  scene.add(obj);
  cam.position.set(target.x + Math.sin(yaw) * -dist, target.y + dist * 0.18, target.z + Math.cos(yaw) * -dist);
  cam.lookAt(target);
  gl.clear();
  gl.render(scene, cam);
  const url = gl.domElement.toDataURL('image/png');
  scene.remove(obj);
  obj.traverse((o) => { if (o.geometry && !o.geometry.parameters) o.geometry.dispose?.(); });
  return url;
}

function pump() {
  if (/[?&]noicons/.test(location.search)) { queue.length = 0; return; }   // automated tests without a GPU
  if (busy) return;
  busy = true;
  const step = () => {
    const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 12) {
      const { key, spec, img } = queue.shift();
      let url = cache.get(key);
      if (!url) { url = render(spec); cache.set(key, url); }
      for (const el of document.querySelectorAll(`img[data-thumb="${CSS.escape(key)}"]`)) el.src = url;
      if (img) img.src = url;
    }
    if (queue.length) requestAnimationFrame(step); else busy = false;
  };
  requestAnimationFrame(step);
}

// Returns an <img> html string that fills in when rendered.
export function thumb(spec, cls = 'thumb') {
  const key = JSON.stringify(spec);
  const url = cache.get(key);
  if (!url && !queue.some((q) => q.key === key)) { queue.push({ key, spec }); pump(); }
  return `<img class="${cls}" data-thumb="${key.replace(/"/g, '&quot;')}" src="${url ?? 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw=='}" alt="">`;
}

// The 3D pets/items finished loading: forget the stand-in renders and redo
// the thumbnails on screen (others re-render when next shown).
export function refreshThumbs() {
  cache.clear();
  const seen = new Set(queue.map((q) => q.key));
  for (const el of document.querySelectorAll('img[data-thumb]')) {
    const key = el.dataset.thumb;
    if (seen.has(key)) continue;
    seen.add(key);
    try { queue.push({ key, spec: JSON.parse(key) }); } catch { /* not ours */ }
  }
  if (queue.length) pump();
}
