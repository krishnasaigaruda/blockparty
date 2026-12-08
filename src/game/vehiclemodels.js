// Vehicle models: chunky, hand-built Three.js box models in the game's blocky
// style (our own designs, no real makes). Each kind is built once into shared
// merged geometry per material group; buildVehicleModel() returns a fresh
// instance with its own paint and live parts to animate:
//   root            Group placed at the ground contact point, front = -z
//   body            Group tilted for pitch / roll / suspension
//   wheels[]        { obj, steer: Group|null, r } spin obj.rotation.x
//   rotors[]        { obj, axis: 'x'|'y'|'z', rate }   (heli rotors, props)
//   lights          { head: Mesh[], tail: Mesh[] }    (brake lights glow)
//   setPaint(hex)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ------------------------------------------------------------ box kit

const SHADE = [0.86, 0.80, 1.0, 0.58, 0.92, 0.74];   // +x, -x, +y, -y, +z, -z face brightness

// A list of boxes per material group, merged into one geometry each.
class Kit {
  constructor() { this.groups = { base: [], paint: [], glow: [], glass: [], trim: [] }; }
  // b(mat, color, [w,h,d], [x,y,z], [rx,ry,rz]?)
  b(mat, color, size, pos, rot = null) {
    const g = new THREE.BoxGeometry(size[0], size[1], size[2]);
    blockUV(g, size);
    this.push(mat, color, g, pos, rot);
    return this;
  }
  cyl(mat, color, r, len, pos, axis = 'x', seg = 8) {
    const g = new THREE.CylinderGeometry(r, r, len, seg, 1);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (Math.PI * 2 * r) / PANEL, uv.getY(i) * len / PANEL);
    const rot = axis === 'x' ? [0, 0, Math.PI / 2] : axis === 'z' ? [Math.PI / 2, 0, 0] : null;
    this.push(mat, color, g, pos, rot);
    return this;
  }
  push(mat, color, g, pos, rot) {
    g = g.toNonIndexed();
    if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2])));
    g.translate(pos[0], pos[1], pos[2]);
    // Painted look: each face a flat shade, a touch of per-box variation.
    const c = new THREE.Color(color);
    const jit = 0.96 + Math.random() * 0.06;
    const n = g.attributes.normal, cols = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) {
      const nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
      let s = ay >= ax && ay >= az ? (ny > 0 ? SHADE[2] : SHADE[3]) : ax >= az ? (nx > 0 ? SHADE[0] : SHADE[1]) : (nz > 0 ? SHADE[4] : SHADE[5]);
      if (mat === 'glow') s = 1;
      s *= jit;
      cols[i * 3] = c.r * s; cols[i * 3 + 1] = c.g * s; cols[i * 3 + 2] = c.b * s;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    this.groups[mat].push(g);
  }
  build() {
    const out = {};
    for (const [k, list] of Object.entries(this.groups)) if (list.length) out[k] = mergeGeometries(list, false);
    return out;
  }
}

// ------------------------------------------------------------ materials

// The game's look: every part is pixel-textured like a block, with darker
// panel edges every half block (UVs in world units, see blockUV).
const PANEL = 0.5;
function blockUV(g, size) {
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z (4 vertices each).
  const uv = g.attributes.uv, dims = [[size[2], size[1]], [size[2], size[1]], [size[0], size[2]], [size[0], size[2]], [size[0], size[1]], [size[0], size[1]]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * dims[f][0] / PANEL, uv.getY(i) * dims[f][1] / PANEL); }
}
const panelTex = (() => {
  const S = 16, c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d'), img = x.createImageData(S, S);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
    let v = 236 + Math.floor((rnd() - 0.5) * 26);                     // fine pixel grain
    if (px === 0 || py === 0) v = 188;                                // panel seam (dark)
    else if (px === 1 || py === 1) v = 250;                           // light bevel next to it
    else if (px === S - 1 || py === S - 1) v = 214;
    const i = (py * S + px) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
})();

const MATS = {
  base: new THREE.MeshLambertMaterial({ vertexColors: true, map: panelTex }),
  trim: new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x111111, map: panelTex }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  glass: new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }),
};
const paintMats = new Map();
function paintMat(hex) {
  if (!paintMats.has(hex)) paintMats.set(hex, new THREE.MeshLambertMaterial({ vertexColors: true, color: hex, map: panelTex }));
  return paintMats.get(hex);
}
const brakeMat = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
const tailMat = new THREE.MeshBasicMaterial({ color: 0x9a1414 });

// Shared colours.
const K = {
  tyre: 0x232327, rim: 0xc8ccd4, rimDark: 0x5b6068, dark: 0x2e3036, black: 0x18181c, chrome: 0xdfe3ea, grey: 0x8a8f99,
  glass: 0x9ed6ff, seat: 0x3b2f2a, seatRed: 0x7a2420, head: 0xfff4c2, tail: 0xff3030, amber: 0xffa12a, plate: 0xf2f2e6, white: 0xf4f4f0,
  wood: 0x9a6a3a, rubber: 0x2a2a2a, canvas: 0x6d7b4a,
};

// ------------------------------------------------------------ parts

// A chunky wheel: octagonal tyre, rim and hub cap. Pivot at the centre.
function wheelGeo(r, w, rim = K.rim) {
  const k = new Kit();
  k.cyl('base', K.tyre, r, w, [0, 0, 0], 'x', 8);
  k.cyl('base', rim, r * 0.58, w + 0.04, [0, 0, 0], 'x', 8);
  k.b('base', K.rimDark, [w + 0.08, r * 0.3, r * 0.3], [0, 0, 0]);
  // Tread blocks so the spin reads.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI;
    k.b('base', 0x34343a, [w * 1.02, r * 0.18, r * 2.02], [0, 0, 0], [a, 0, 0]);
  }
  return k.build();
}

// A seat with a back (seen through the glass).
function seat(k, x, y, z, color = K.seat, yaw = 0) {
  const s = yaw ? Math.sign(Math.sin(yaw)) : 0;
  if (!s) {
    k.b('base', color, [0.52, 0.14, 0.5], [x, y, z]);
    k.b('base', color, [0.52, 0.62, 0.14], [x, y + 0.36, z + (yaw ? -0.25 : 0.25)]);
  } else {
    k.b('base', color, [0.5, 0.14, 0.52], [x, y, z]);
    k.b('base', color, [0.14, 0.5, 0.52], [x + s * 0.25, y + 0.3, z]);
  }
}

function lightsPair(k, mat, color, w, h, x, y, z) {
  k.b(mat, color, [w, h, 0.06], [x, y, z]);
  k.b(mat, color, [w, h, 0.06], [-x, y, z]);
}

// ------------------------------------------------------------ designs
// Each returns { kit, wheels: [{x,y,z,r,w,steer}], rotors: [...], head: [[x,y,z,w,h]], tail: [...] }

function hatchback() {
  const k = new Kit(), P = 'paint';
  k.b(P, 0xffffff, [1.8, 0.62, 3.5], [0, 0.62, 0]);                 // lower body
  k.b('base', K.dark, [1.84, 0.16, 2.0], [0, 0.36, 0]);             // sills
  k.b(P, 0xffffff, [1.7, 0.1, 1.0], [0, 0.97, -1.2]);               // hood
  k.b('glass', K.glass, [1.56, 0.6, 2.0], [0, 1.23, 0.35]);         // greenhouse
  k.b('glass', K.glass, [1.5, 0.08, 0.62], [0, 1.12, -0.82], [-0.7, 0, 0]);   // raked windscreen
  k.b(P, 0xffffff, [1.66, 0.1, 1.85], [0, 1.58, 0.4]);              // roof
  for (const [x, z] of [[0.76, -0.62], [-0.76, -0.62], [0.76, 1.3], [-0.76, 1.3], [0.76, 0.35], [-0.76, 0.35]]) k.b(P, 0xffffff, [0.1, 0.62, 0.12], [x, 1.25, z]);
  k.b(P, 0xffffff, [1.5, 0.08, 0.3], [0, 1.58, 1.42]);              // roof spoiler
  k.b('base', K.black, [1.86, 0.2, 0.16], [0, 0.42, -1.78]);        // bumpers
  k.b('base', K.black, [1.86, 0.2, 0.16], [0, 0.42, 1.78]);
  k.b('base', K.dark, [0.8, 0.16, 0.04], [0, 0.66, -1.76]);         // grille
  k.b('base', K.plate, [0.44, 0.12, 0.03], [0, 0.42, -1.87]);
  k.b('base', K.plate, [0.44, 0.12, 0.03], [0, 0.62, 1.77]);
  for (const s of [1, -1]) { k.b(P, 0xffffff, [0.16, 0.1, 0.12], [s * 0.96, 1.02, -0.55]); k.b('base', K.dark, [0.02, 0.06, 0.3], [s * 0.91, 0.82, 0.1]); }   // mirrors, handles
  seat(k, 0.38, 0.45, 0.15); seat(k, -0.38, 0.45, 0.15); k.b('base', K.seat, [1.3, 0.14, 0.5], [0, 0.45, 1.0]); k.b('base', K.seat, [1.3, 0.5, 0.14], [0, 0.78, 1.25]);
  k.b('base', K.black, [1.5, 0.22, 0.3], [0, 0.95, -0.42]);         // dash
  k.cyl('base', K.black, 0.16, 0.04, [0.38, 1.0, -0.25], 'z');      // wheel
  return { kit: k, wheels: wheels4(0.8, 1.15, 1.15, 0.38, 0.28), head: [[0.6, 0.74, -1.77, 0.36, 0.16]], tail: [[0.66, 0.82, 1.77, 0.26, 0.24]] };
}

function supercar() {
  const k = new Kit(), P = 'paint';
  k.b(P, 0xffffff, [1.96, 0.44, 4.1], [0, 0.46, 0]);                // low tub
  k.b(P, 0xffffff, [1.9, 0.14, 1.4], [0, 0.72, -1.35]);             // hood
  k.b(P, 0xffffff, [1.9, 0.12, 0.5], [0, 0.6, -1.95]);              // nose
  k.b('base', K.black, [2.0, 0.08, 0.5], [0, 0.22, -2.0]);          // splitter
  k.b('glass', K.glass, [1.4, 0.6, 1.7], [0, 1.0, 0.1]);            // canopy
  k.b('glass', K.glass, [1.36, 0.08, 0.9], [0, 0.95, -0.98], [-0.8, 0, 0]);
  k.b(P, 0xffffff, [1.44, 0.08, 1.3], [0, 1.33, 0.25]);             // roof
  k.b(P, 0xffffff, [1.8, 0.3, 1.5], [0, 0.82, 1.3]);                // engine deck
  k.b('base', K.dark, [1.2, 0.06, 0.9], [0, 0.98, 1.35]);           // engine louvres
  for (let i = 0; i < 4; i++) k.b('base', K.black, [1.16, 0.04, 0.06], [0, 1.02, 0.98 + i * 0.22]);
  for (const s of [1, -1]) {
    k.b('base', K.black, [0.06, 0.26, 0.8], [s * 0.99, 0.6, 0.55]); // side intakes
    k.b('base', K.dark, [0.08, 0.34, 0.08], [s * 0.7, 1.24, 1.95]);  // wing posts
    k.b(P, 0xffffff, [0.16, 0.08, 0.12], [s * 0.82, 0.92, -0.65]);
  }
  k.b(P, 0xffffff, [1.96, 0.06, 0.42], [0, 1.42, 2.0]);             // rear wing
  k.b('base', K.black, [0.06, 0.24, 0.46], [0.98, 1.36, 2.0]); k.b('base', K.black, [0.06, 0.24, 0.46], [-0.98, 1.36, 2.0]);
  k.b('base', K.black, [1.98, 0.22, 0.14], [0, 0.34, 2.03]);        // diffuser
  for (const x of [-0.3, -0.12, 0.12, 0.3]) k.cyl('base', K.chrome, 0.06, 0.12, [x, 0.42, 2.08], 'z', 6);
  seat(k, 0.36, 0.22, 0.25, K.seatRed); seat(k, -0.36, 0.22, 0.25, K.seatRed);
  k.b('base', K.black, [1.3, 0.18, 0.3], [0, 0.72, -0.5]);
  return { kit: k, wheels: [...wheels4(0.86, 1.35, 0, 0.36, 0.3, true), ...wheels4(0.86, 0, 1.3, 0.4, 0.38, false)], head: [[0.66, 0.62, -2.21, 0.42, 0.08]], tail: [[0.6, 0.8, 2.06, 0.5, 0.08]] };
}

function pickup() {
  const k = new Kit(), P = 'paint';
  k.b('base', K.dark, [1.6, 0.3, 4.6], [0, 0.55, 0]);              // frame
  k.b(P, 0xffffff, [2.0, 0.66, 1.5], [0, 1.0, -1.65]);              // front clip
  k.b(P, 0xffffff, [2.0, 0.7, 1.7], [0, 1.02, -0.1]);               // cab lower
  k.b('glass', K.glass, [1.84, 0.7, 1.5], [0, 1.72, -0.05]);        // cab glass
  k.b('glass', K.glass, [1.8, 0.08, 0.5], [0, 1.6, -0.95], [-0.7, 0, 0]);
  k.b(P, 0xffffff, [1.92, 0.12, 1.5], [0, 2.12, 0.0]);              // roof
  for (const [x, z] of [[0.92, -0.8], [-0.92, -0.8], [0.92, 0.72], [-0.92, 0.72]]) k.b(P, 0xffffff, [0.1, 0.72, 0.14], [x, 1.72, z]);
  k.b('base', K.dark, [1.6, 0.06, 0.04], [0, 1.7, 0.74]);           // rear window frame
  // Bed: floor, sides, tailgate, wheel wells.
  k.b('base', K.dark, [1.8, 0.1, 1.9], [0, 0.82, 1.7]);
  for (const s of [1, -1]) { k.b(P, 0xffffff, [0.12, 0.62, 1.95], [s * 0.94, 1.05, 1.7]); k.b('base', K.dark, [0.32, 0.3, 0.9], [s * 0.72, 0.98, 1.6]); k.b(P, 0xffffff, [0.14, 0.08, 1.95], [s * 0.94, 1.39, 1.7]); }
  k.b(P, 0xffffff, [2.0, 0.6, 0.12], [0, 1.05, 2.66]);              // tailgate
  k.b('base', K.chrome, [2.06, 0.22, 0.2], [0, 0.6, -2.42]);        // bumpers
  k.b('base', K.chrome, [2.06, 0.18, 0.2], [0, 0.6, 2.72]);
  k.b('base', K.dark, [1.2, 0.36, 0.04], [0, 1.06, -2.41]);         // grille
  for (let i = 0; i < 3; i++) k.b('base', K.chrome, [1.2, 0.04, 0.05], [0, 0.94 + i * 0.12, -2.43]);
  k.b('base', K.plate, [0.44, 0.12, 0.03], [0, 0.6, 2.83]);
  for (const s of [1, -1]) { k.b('base', K.dark, [0.1, 0.06, 1.2], [s * 1.02, 0.66, -0.1]); k.b(P, 0xffffff, [0.18, 0.14, 0.12], [s * 1.08, 1.5, -0.75]); }   // steps, mirrors
  k.b('base', K.black, [1.7, 0.24, 0.32], [0, 1.38, -0.62]);
  seat(k, 0.42, 0.95, 0.0); seat(k, -0.42, 0.95, 0.0);
  return { kit: k, wheels: wheels4(0.86, 1.6, 1.55, 0.46, 0.34), head: [[0.72, 1.12, -2.41, 0.32, 0.2]], tail: [[0.9, 1.15, 2.73, 0.14, 0.34]] };
}

function van() {
  const k = new Kit(), P = 'paint';
  k.b('base', K.dark, [1.7, 0.3, 4.4], [0, 0.5, 0]);
  k.b(P, 0xffffff, [2.04, 0.7, 0.8], [0, 0.95, -2.0]);              // nose
  k.b(P, 0xffffff, [2.04, 1.72, 4.0], [0, 1.46, 0.4]);              // box body
  k.b('glass', K.glass, [1.9, 0.68, 0.08], [0, 1.72, -1.62], [-0.25, 0, 0]);   // windscreen
  for (const s of [1, -1]) {
    k.b('glass', K.glass, [0.06, 0.56, 0.95], [s * 1.03, 1.78, -1.05]);        // cab door windows
    k.b('glass', K.glass, [0.06, 0.5, 2.3], [s * 1.03, 1.8, 0.85]);            // side windows
    k.b('base', K.dark, [0.04, 1.2, 0.04], [s * 1.04, 1.25, -0.5]);            // door seams
    k.b('base', K.dark, [0.03, 0.03, 1.4], [s * 1.04, 1.3, 0.3]);              // slide rail
    k.b(P, 0xffffff, [0.18, 0.16, 0.12], [s * 1.12, 1.62, -1.5]);
  }
  k.b('base', K.white, [2.06, 0.18, 4.02], [0, 1.18, 0.4]);         // stripe
  k.b('glass', K.glass, [1.6, 0.56, 0.06], [0, 1.82, 2.41]);        // rear window
  k.b('base', K.dark, [0.04, 1.4, 0.04], [0, 1.4, 2.42]);           // rear doors split
  k.b('base', K.black, [2.08, 0.22, 0.18], [0, 0.48, -2.42]);
  k.b('base', K.black, [2.08, 0.22, 0.18], [0, 0.48, 2.45]);
  k.b('base', K.dark, [1.0, 0.24, 0.04], [0, 0.95, -2.41]);
  k.b('base', K.plate, [0.44, 0.12, 0.03], [0, 0.72, 2.43]);
  // Roof rack.
  for (const z of [-0.6, 0.4, 1.4]) k.b('base', K.dark, [1.9, 0.06, 0.08], [0, 2.4, z]);
  for (const s of [1, -1]) k.b('base', K.dark, [0.06, 0.08, 2.4], [s * 0.92, 2.42, 0.4]);
  seat(k, 0.45, 0.8, -0.85); seat(k, -0.45, 0.8, -0.85);
  k.b('base', K.seat, [1.6, 0.14, 0.5], [0, 0.8, 0.45]); k.b('base', K.seat, [1.6, 0.6, 0.14], [0, 1.1, 0.7]);
  k.b('base', K.seat, [1.6, 0.14, 0.5], [0, 0.8, 1.55]); k.b('base', K.seat, [1.6, 0.6, 0.14], [0, 1.1, 1.8]);
  k.b('base', K.black, [1.8, 0.26, 0.36], [0, 1.3, -1.45]);
  return { kit: k, wheels: wheels4(0.86, 1.55, 1.6, 0.42, 0.3), head: [[0.7, 1.08, -2.41, 0.36, 0.2]], tail: [[0.9, 1.0, 2.43, 0.14, 0.4]] };
}

function truck() {
  const k = new Kit(), P = 'paint';
  k.b('base', K.dark, [1.7, 0.4, 7.0], [0, 0.85, 0.2]);             // chassis rails
  k.b(P, 0xffffff, [2.5, 1.5, 1.9], [0, 1.85, -2.7]);               // cab
  k.b(P, 0xffffff, [2.5, 0.5, 1.9], [0, 0.95, -2.7]);
  k.b('glass', K.glass, [2.3, 0.78, 0.08], [0, 2.2, -3.66]);        // windscreen
  for (const s of [1, -1]) {
    k.b('glass', K.glass, [0.06, 0.7, 0.9], [s * 1.26, 2.2, -2.95]);
    k.b('base', K.dark, [0.3, 0.1, 0.5], [s * 1.25, 0.65, -2.6]);   // steps
    k.b('base', K.black, [0.08, 0.5, 0.06], [s * 1.38, 2.2, -3.4]);  // mirror arms
    k.b('base', K.black, [0.08, 0.36, 0.2], [s * 1.42, 2.1, -3.45]);
    k.b('base', K.chrome, [0.4, 0.6, 0.6], [s * 0.95, 1.05, -1.2]);  // tanks
    k.cyl('base', K.chrome, 0.08, 1.2, [s * 1.0, 3.0, -1.75], 'y', 6);   // exhaust stacks
  }
  k.b(P, 0xffffff, [2.3, 0.3, 1.2], [0, 2.75, -2.6]);               // roof fairing
  k.b('base', K.chrome, [2.6, 0.28, 0.24], [0, 0.75, -3.72]);        // bumper
  k.b('base', K.dark, [1.6, 0.6, 0.04], [0, 1.4, -3.66]);           // grille
  for (let i = 0; i < 4; i++) k.b('base', K.chrome, [1.6, 0.05, 0.05], [0, 1.15 + i * 0.16, -3.68]);
  k.b('glow', K.amber, [2.0, 0.08, 0.08], [0, 2.95, -3.2]);         // cab marker lights
  // Cargo box (light with a painted band).
  k.b('base', 0xe6e2d6, [2.56, 2.5, 4.9], [0, 2.38, 1.15]);
  k.b(P, 0xffffff, [2.6, 0.4, 4.92], [0, 1.6, 1.15]);
  k.b(P, 0xffffff, [2.6, 0.14, 4.92], [0, 3.6, 1.15]);
  for (const z of [-1.2, 0.2, 1.6, 3.0]) for (const s of [1, -1]) k.b('base', 0xbdb8aa, [0.04, 2.4, 0.08], [s * 1.29, 2.4, z]);
  k.b('base', 0xbdb8aa, [0.04, 2.3, 0.04], [0, 2.38, 3.62]);         // rear doors
  k.b('base', K.grey, [0.5, 0.06, 0.04], [0.3, 2.2, 3.63]); k.b('base', K.grey, [0.5, 0.06, 0.04], [-0.3, 2.2, 3.63]);
  k.b('base', K.black, [2.5, 0.2, 0.2], [0, 0.75, 3.62]);
  for (const s of [1, -1]) k.b('base', K.black, [0.7, 0.6, 0.06], [s * 0.85, 1.0, 3.3]);   // mud flaps
  seat(k, 0.55, 1.45, -2.7); seat(k, -0.55, 1.45, -2.7);
  k.b('base', K.black, [2.2, 0.3, 0.36], [0, 1.85, -3.35]);
  const W = [];
  for (const [z, steer] of [[-2.65, true], [1.3, false], [2.55, false]]) for (const s of [1, -1]) W.push({ x: s * 1.05, y: 0.55, z, r: 0.55, w: 0.42, steer });
  return { kit: k, wheels: W, head: [[0.95, 0.98, -3.75, 0.4, 0.22]], tail: [[1.05, 0.98, 3.73, 0.3, 0.16]] };
}

function offroader() {
  const k = new Kit(), P = 'paint';
  k.b('base', K.dark, [1.6, 0.34, 3.8], [0, 0.72, 0]);
  k.b(P, 0xffffff, [1.96, 0.66, 3.7], [0, 1.18, 0]);                // tub
  k.b(P, 0xffffff, [1.9, 0.12, 1.2], [0, 1.56, -1.25]);             // bonnet
  k.b('base', K.dark, [1.86, 0.44, 0.12], [0, 1.2, -1.88]);         // grille
  for (let i = 0; i < 5; i++) k.b('base', K.grey, [0.08, 0.36, 0.04], [-0.6 + i * 0.3, 1.2, -1.95]);
  k.b('base', K.dark, [1.86, 0.06, 0.08], [0, 2.02, -0.45]);        // windscreen frame
  for (const s of [1, -1]) k.b('base', K.dark, [0.06, 0.5, 0.06], [s * 0.9, 1.78, -0.48]);
  k.b('glass', K.glass, [1.76, 0.44, 0.04], [0, 1.78, -0.48]);
  // Roll cage.
  for (const s of [1, -1]) { k.b('base', K.black, [0.08, 0.8, 0.08], [s * 0.88, 1.9, 0.55]); k.b('base', K.black, [0.08, 0.08, 1.15], [s * 0.88, 2.28, 0.0]); k.b('base', K.black, [0.08, 0.6, 0.08], [s * 0.88, 1.8, 1.7]); k.b('base', K.black, [0.08, 0.08, 1.18], [s * 0.88, 2.1, 1.12], [0.25, 0, 0]); }
  k.b('base', K.black, [1.84, 0.08, 0.08], [0, 2.28, 0.55]);
  k.b('base', K.black, [2.1, 0.2, 0.24], [0, 0.75, -1.98]);         // bumpers with winch
  k.b('base', K.grey, [0.4, 0.18, 0.2], [0, 0.78, -2.1]);
  k.b('base', K.black, [2.1, 0.2, 0.2], [0, 0.75, 1.95]);
  k.cyl('base', K.tyre, 0.42, 0.3, [0, 1.25, 2.02], 'z', 8);        // spare wheel
  k.cyl('base', K.rimDark, 0.24, 0.32, [0, 1.25, 2.02], 'z', 8);
  for (const s of [1, -1]) { k.b('base', K.black, [0.12, 0.1, 1.0], [s * 1.04, 1.52, -1.3]); k.b('base', K.black, [0.12, 0.1, 0.9], [s * 1.04, 1.52, 1.25]); }   // fender flares
  k.b('glow', K.head, [0.8, 0.1, 0.1], [0, 2.36, 0.55]);            // light bar
  seat(k, 0.42, 1.05, 0.15); seat(k, -0.42, 1.05, 0.15); seat(k, 0.42, 1.05, 1.15); seat(k, -0.42, 1.05, 1.15);
  k.b('base', K.black, [1.7, 0.26, 0.3], [0, 1.6, -0.3]);
  return { kit: k, wheels: wheels4(0.9, 1.25, 1.25, 0.52, 0.38), head: [[0.68, 1.28, -1.95, 0.2, 0.2]], tail: [[0.82, 1.25, 1.86, 0.2, 0.24]] };
}

function motorbike() {
  const k = new Kit(), P = 'paint';
  k.b('base', K.dark, [0.16, 0.14, 1.3], [0, 0.62, 0.0], [0.12, 0, 0]);   // frame
  k.b('base', K.grey, [0.34, 0.34, 0.5], [0, 0.55, 0.0]);                // engine
  k.b(P, 0xffffff, [0.44, 0.3, 0.6], [0, 0.95, -0.25]);                  // tank
  k.b('base', K.black, [0.34, 0.12, 0.62], [0, 0.98, 0.32]);              // seat
  k.b(P, 0xffffff, [0.3, 0.1, 0.5], [0, 0.92, 0.75]);                    // tail
  k.b(P, 0xffffff, [0.42, 0.36, 0.2], [0, 1.05, -0.62], [-0.3, 0, 0]);   // nose fairing
  k.b('glass', K.glass, [0.36, 0.2, 0.04], [0, 1.28, -0.66], [-0.4, 0, 0]);
  k.b('base', K.chrome, [0.06, 0.6, 0.06], [0.1, 0.72, -0.68], [-0.35, 0, 0]);   // forks
  k.b('base', K.chrome, [0.06, 0.6, 0.06], [-0.1, 0.72, -0.68], [-0.35, 0, 0]);
  k.b('base', K.black, [0.7, 0.05, 0.05], [0, 1.18, -0.5]);              // bars
  k.cyl('base', K.chrome, 0.05, 0.6, [0.18, 0.42, 0.45], 'z', 6);        // exhaust
  k.b('base', K.dark, [0.2, 0.06, 0.5], [0, 0.45, 0.55], [0.3, 0, 0]);   // swingarm
  return { kit: k, wheels: [{ x: 0, y: 0.36, z: -0.78, r: 0.36, w: 0.16, steer: true }, { x: 0, y: 0.36, z: 0.72, r: 0.36, w: 0.2, steer: false }], head: [[0, 1.02, -0.73, 0.16, 0.12, true]], tail: [[0, 0.95, 1.0, 0.16, 0.06, true]] };
}

function helicopter() {
  const k = new Kit(), P = 'paint';
  k.b('glass', K.glass, [1.5, 1.32, 1.3], [0, 1.4, -1.35]);         // bubble
  k.b('glass', K.glass, [1.3, 0.9, 0.3], [0, 1.2, -2.1]);
  k.b(P, 0xffffff, [1.6, 0.5, 1.4], [0, 0.62, -1.3]);               // belly
  k.b(P, 0xffffff, [1.62, 1.6, 1.8], [0, 1.25, 0.3]);               // cabin
  k.b(P, 0xffffff, [1.2, 0.6, 1.6], [0, 2.2, 0.4]);                 // engine hump
  k.b('base', K.dark, [0.9, 0.14, 0.9], [0, 2.56, 0.3]);
  for (const s of [1, -1]) { k.b('glass', K.glass, [0.06, 0.7, 0.9], [s * 0.82, 1.45, 0.15]); k.b('base', K.dark, [0.06, 0.3, 0.3], [s * 0.6, 2.2, 1.1]); }
  k.b(P, 0xffffff, [0.5, 0.5, 3.4], [0, 1.65, 2.8]);                // tail boom
  k.b(P, 0xffffff, [0.14, 1.2, 0.7], [0, 2.1, 4.35]);               // fin
  k.b(P, 0xffffff, [1.3, 0.1, 0.5], [0, 1.65, 3.9]);                // stabiliser
  k.b('base', K.white, [0.52, 0.12, 3.4], [0, 1.55, 2.8]);          // stripe
  k.b('glow', K.tail, [0.1, 0.1, 0.1], [0, 2.72, 4.7]);
  // Skids.
  for (const s of [1, -1]) {
    k.b('base', K.dark, [0.1, 0.1, 3.2], [s * 0.95, 0.06, -0.35]);
    k.b('base', K.dark, [0.1, 0.1, 0.4], [s * 0.95, 0.15, -2.02], [-0.6, 0, 0]);
    k.b('base', K.dark, [0.08, 0.5, 0.08], [s * 0.85, 0.3, -1.2], [0, 0, s * 0.3]);
    k.b('base', K.dark, [0.08, 0.5, 0.08], [s * 0.85, 0.3, 0.6], [0, 0, s * 0.3]);
  }
  k.cyl('base', K.dark, 0.1, 0.5, [0, 2.8, 0.3], 'y', 6);           // mast
  seat(k, 0.35, 0.95, -1.2); seat(k, -0.35, 0.95, -1.2); seat(k, 0.35, 0.95, 0.15); seat(k, -0.35, 0.95, 0.15);
  k.b('base', K.black, [1.3, 0.3, 0.3], [0, 1.25, -1.82]);
  // Rotors (separate, animated).
  const main = new Kit();
  main.b('base', K.dark, [0.4, 0.16, 0.4], [0, 0, 0]);
  main.b('base', 0x3a3d44, [7.0, 0.06, 0.32], [0, 0.05, 0]);
  main.b('base', 0x3a3d44, [0.32, 0.06, 7.0], [0, 0.05, 0]);
  for (const [x, z] of [[3.3, 0], [-3.3, 0], [0, 3.3], [0, -3.3]]) main.b('base', K.amber, [x ? 0.4 : 0.33, 0.07, z ? 0.4 : 0.33], [x, 0.06, z]);
  const tail = new Kit();
  tail.b('base', 0x3a3d44, [0.06, 1.2, 0.18], [0, 0, 0]);
  tail.b('base', 0x3a3d44, [0.06, 0.18, 1.2], [0, 0, 0]);
  return { kit: k, wheels: [], head: [[0.5, 0.45, -1.98, 0.14, 0.1]], tail: [], rotors: [{ kit: main, pos: [0, 3.05, 0.3], axis: 'y', rate: -1 }, { kit: tail, pos: [0.2, 2.2, 4.5], axis: 'x', rate: 1.6 }] };
}

function plane() {
  const k = new Kit(), P = 'paint';
  k.b(P, 0xffffff, [1.1, 1.0, 3.2], [0, 1.15, -0.6]);               // fuselage
  k.b(P, 0xffffff, [0.9, 0.8, 1.2], [0, 1.15, -2.7]);               // cowling
  k.b('base', K.dark, [0.7, 0.6, 0.12], [0, 1.15, -3.3]);
  k.b(P, 0xffffff, [0.8, 0.7, 1.6], [0, 1.25, 1.75]);               // rear fuselage
  k.b(P, 0xffffff, [0.5, 0.5, 1.2], [0, 1.35, 3.1]);
  k.b('glass', K.glass, [0.86, 0.5, 2.0], [0, 1.88, -0.5]);         // canopy
  k.b('glass', K.glass, [0.8, 0.08, 0.5], [0, 1.82, -1.62], [-0.8, 0, 0]);
  // Wings with coloured tips.
  k.b(P, 0xffffff, [8.2, 0.14, 1.4], [0, 0.92, -0.75]);
  k.b('base', K.white, [1.0, 0.16, 1.42], [3.65, 0.93, -0.75]); k.b('base', K.white, [1.0, 0.16, 1.42], [-3.65, 0.93, -0.75]);
  k.b('glow', 0x40ff60, [0.08, 0.1, 0.2], [4.12, 0.93, -0.9]); k.b('glow', K.tail, [0.08, 0.1, 0.2], [-4.12, 0.93, -0.9]);
  for (const s of [1, -1]) k.b('base', K.dark, [0.5, 0.06, 0.3], [s * 2.6, 0.84, -0.05]);   // ailerons
  // Tail.
  k.b(P, 0xffffff, [3.0, 0.1, 0.8], [0, 1.4, 3.3]);
  k.b(P, 0xffffff, [0.12, 1.3, 1.0], [0, 2.1, 3.3]);
  k.b('base', K.white, [0.14, 0.4, 1.02], [0, 2.5, 3.3]);
  k.b('glow', K.white, [0.08, 0.08, 0.08], [0, 2.8, 3.82]);
  // Gear.
  for (const s of [1, -1]) k.b('base', K.dark, [0.08, 0.6, 0.08], [s * 1.0, 0.55, -0.6], [0, 0, -s * 0.35]);
  k.b('base', K.dark, [0.08, 0.6, 0.08], [0, 0.5, -2.4]);
  seat(k, 0, 1.0, -0.95); seat(k, 0, 1.0, 0.15);
  k.b('base', K.black, [0.7, 0.26, 0.26], [0, 1.6, -1.45]);
  const prop = new Kit();
  prop.b('base', K.chrome, [0.34, 0.34, 0.3], [0, 0, 0]);
  prop.b('base', 0x2c2c30, [0.16, 2.2, 0.06], [0, 0, 0.1]);
  prop.b('base', K.amber, [0.17, 0.2, 0.07], [0, 1.0, 0.1]); prop.b('base', K.amber, [0.17, 0.2, 0.07], [0, -1.0, 0.1]);
  return { kit: k, wheels: [{ x: 1.15, y: 0.28, z: -0.6, r: 0.28, w: 0.18 }, { x: -1.15, y: 0.28, z: -0.6, r: 0.28, w: 0.18 }, { x: 0, y: 0.22, z: -2.4, r: 0.22, w: 0.14, steer: true }],
    head: [[0.6, 0.86, -1.46, 0.2, 0.08]], tail: [], rotors: [{ kit: prop, pos: [0, 1.15, -3.45], axis: 'z', rate: 1 }] };
}

function boat() {
  const k = new Kit(), P = 'paint';
  // Hull: stacked, narrowing to a pointed bow.
  k.b(P, 0xffffff, [1.8, 0.5, 3.0], [0, 0.55, 0.4]);
  k.b('base', K.white, [1.5, 0.3, 2.8], [0, 0.18, 0.4]);
  k.b(P, 0xffffff, [1.4, 0.5, 0.6], [0, 0.55, -1.4]);
  k.b(P, 0xffffff, [0.9, 0.5, 0.5], [0, 0.6, -1.9]);
  k.b(P, 0xffffff, [0.4, 0.45, 0.4], [0, 0.65, -2.3]);
  k.b('base', K.white, [1.0, 0.3, 1.0], [0, 0.2, -1.6]);
  k.b('base', K.wood, [1.6, 0.06, 2.8], [0, 0.78, 0.45]);           // deck
  k.b('base', K.white, [1.84, 0.1, 3.02], [0, 0.82, 0.4]);          // gunwale
  k.b('glass', K.glass, [1.3, 0.4, 0.06], [0, 1.08, -0.7], [-0.4, 0, 0]);
  k.b('base', K.dark, [1.34, 0.06, 0.1], [0, 1.28, -0.62]);
  k.b('base', K.seat, [1.3, 0.2, 0.5], [0, 0.9, 1.4]);
  seat(k, 0.4, 0.86, -0.2); seat(k, -0.4, 0.86, -0.2);
  k.b('base', K.dark, [0.4, 0.7, 0.4], [0, 0.9, 2.05]);             // outboard
  k.b('base', K.grey, [0.12, 0.6, 0.12], [0, 0.3, 2.1]);
  const prop = new Kit();
  prop.b('base', K.chrome, [0.06, 0.5, 0.12], [0, 0, 0]);
  prop.b('base', K.chrome, [0.06, 0.12, 0.5], [0, 0, 0]);
  return { kit: k, wheels: [], head: [[0.45, 0.72, -1.62, 0.14, 0.1]], tail: [], rotors: [{ kit: prop, pos: [0, 0.05, 2.2], axis: 'z', rate: 1 }] };
}

function wheels4(x, zf, zr, r, w, frontOnly = null) {
  const out = [];
  if (frontOnly !== false) for (const s of [1, -1]) out.push({ x: s * x, y: r, z: -zf, r, w, steer: true });
  if (frontOnly !== true) for (const s of [1, -1]) out.push({ x: s * x, y: r, z: zr, r, w, steer: false });
  return out;
}

const DESIGNS = { car: hatchback, supercar, pickup, van, truck, offroader, motorbike, heli: helicopter, plane, boat };

// ------------------------------------------------------------ templates

const templates = new Map();
function template(kind) {
  if (templates.has(kind)) return templates.get(kind);
  const d = DESIGNS[kind]();
  const t = {
    body: d.kit.build(),
    wheels: d.wheels.map((w) => ({ ...w, geo: wheelGeo(w.r, w.w) })),
    rotors: (d.rotors ?? []).map((r) => ({ ...r, geo: r.kit.build() })),
    head: d.head, tail: d.tail,
  };
  templates.set(kind, t);
  return t;
}

function meshesFor(geos, paint) {
  const g = new THREE.Group();
  for (const [k, geo] of Object.entries(geos)) {
    const m = new THREE.Mesh(geo, k === 'paint' ? paint : MATS[k]);
    m.castShadow = k !== 'glass' && k !== 'glow';
    m.userData.matKey = k;
    g.add(m);
  }
  return g;
}

export function buildVehicleModel(kind, paintHex = 0xd8402c) {
  const t = template(kind);
  let paint = paintMat(paintHex);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.rotation.order = 'YXZ';
  root.add(body);
  const shell = meshesFor(t.body, paint);
  body.add(shell);
  const wheels = [];
  for (const w of t.wheels) {
    const spin = meshesFor(w.geo, paint);
    let holder = spin, steer = null;
    if (w.steer) { steer = new THREE.Group(); steer.add(spin); holder = steer; }
    holder.position.set(w.x, w.y, w.z);
    body.add(holder);
    wheels.push({ obj: spin, steer, r: w.r });
  }
  const rotors = [];
  for (const r of t.rotors) {
    const m = meshesFor(r.geo, paint);
    m.position.set(...r.pos);
    body.add(m);
    rotors.push({ obj: m, axis: r.axis, rate: r.rate });
  }
  // Lights: pairs mirrored on x unless flagged single.
  const lights = { head: [], tail: [] };
  const lightGeo = new THREE.BoxGeometry(1, 1, 1);
  const headMat = new THREE.MeshBasicMaterial({ color: K.head });
  for (const [x, y, z, w, h, single] of t.head) for (const s of single ? [1] : [1, -1]) {
    const m = new THREE.Mesh(lightGeo, headMat); m.scale.set(w, h, 0.07); m.position.set(s * x, y, z); body.add(m); lights.head.push(m);
  }
  for (const [x, y, z, w, h, single] of t.tail) for (const s of single ? [1] : [1, -1]) {
    const m = new THREE.Mesh(lightGeo, tailMat); m.scale.set(w, h, 0.07); m.position.set(s * x, y, z); body.add(m); lights.tail.push(m);
  }
  let braking = false;
  return {
    root, body, wheels, rotors, lights,
    setPaint(hex) {
      paint = paintMat(hex);
      root.traverse((o) => { if (o.isMesh && o.userData.matKey === 'paint') o.material = paint; });
    },
    setBrake(on) {
      if (on === braking) return;
      braking = on;
      for (const m of lights.tail) m.material = on ? brakeMat : tailMat;
    },
    // Burnt-out look before it breaks apart.
    char() {
      const burnt = new THREE.MeshLambertMaterial({ color: 0x2a2624 });
      root.traverse((o) => { if (o.isMesh && o.userData.matKey !== 'glass') o.material = burnt; });
    },
    dispose() { root.removeFromParent(); },
  };
}

// Small offscreen render of a vehicle for inventory icons.
let iconR = null;
export function vehicleIcon(kind, paintHex) {
  try {
    if (!iconR) {
      const cv = document.createElement('canvas'); cv.width = cv.height = 96;
      const r = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setClearColor(0x000000, 0);
      const scene = new THREE.Scene();
      scene.add(new THREE.AmbientLight(0xffffff, 1.6));
      const sun = new THREE.DirectionalLight(0xffffff, 1.7); sun.position.set(3, 5, 2); scene.add(sun);
      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
      iconR = { r, scene, cam, cv };
    }
    const { r, scene, cam, cv } = iconR;
    const m = buildVehicleModel(kind, paintHex);
    scene.add(m.root);
    const box = new THREE.Box3().setFromObject(m.root);
    const size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
    const d = Math.max(size.x, size.y, size.z) * 1.85;
    cam.position.set(c.x - d * 0.62, c.y + d * 0.45, c.z - d * 0.62);
    cam.lookAt(c);
    r.render(scene, cam);
    const url = cv.toDataURL();
    m.dispose();
    return url;
  } catch (e) { return null; }
}
