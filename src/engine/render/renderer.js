// Scene setup: a shader sky (gradient, sun, soft drifting clouds, stars),
// a real sun with soft shadows, chunk meshes (meshed a few per frame) and
// the first-person hand in its own scene.
//
// The BlockParty look lives here too, at no extra render passes:
//  - a colour grade in every material's tone-mapping step (soft highlight
//    roll-off, vibrance, gentle contrast, cool shadows / warm highlights),
//  - aerial haze: distant things lose contrast toward the sky before the fog,
//  - soft sun shadows that fade out at the edge of the shadow box,
//  - glowing lamps: lamp/lantern/lava texels light themselves, and a soft
//    halo (cheap bloom) sits on every light block, brighter at night.
import * as THREE from 'three';
import { CENTER, CHUNK } from '../config.js';
import { BLOCKS } from '../world/blocks.js';
import { GLOW_TILE_NAMES } from '../world/buildset.js';
import { meshChunk, meshOpts } from '../world/mesher.js';
import { Flames } from './flames.js';
import { MOD_GLOW, getAtlas } from '../world/textures.js';

const PI = Math.PI;

// ------------------------------------------------------------ shader look
// Patched once, globally: every built-in material picks these up.
function patchChunks() {
  const C = THREE.ShaderChunk;
  if (C.__bpLook) return;
  C.__bpLook = true;
  // Colour grade, used through THREE.CustomToneMapping.
  const grade = `vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    // Soft shoulder: sunlit tops roll off instead of clipping flat.
    vec3 over = max( color - 0.78, 0.0 );
    color = min( color, 0.78 ) + 0.22 * ( 1.0 - exp( - over / 0.22 ) );
    // Grade in display space.
    vec3 c = sqrt( max( color, 0.0 ) );
    float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
    // Vibrance: muted colours gain more saturation than vivid ones; greys stay grey.
    float mx = max( c.r, max( c.g, c.b ) ), mn = min( c.r, min( c.g, c.b ) );
    float sat = ( mx - mn ) / max( mx, 1e-4 );
    c = mix( vec3( l ), c, 1.0 + 0.3 * ( 1.0 - sat ) * smoothstep( 0.03, 0.2, sat ) );
    // Gentle S-curve with lifted blacks (a bright, toy-like look).
    c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.2 );
    c = c * 0.975 + 0.025;
    // Split tone: cool shadows, warm highlights.
    c += vec3( -0.010, -0.002, 0.026 ) * ( 1.0 - smoothstep( 0.05, 0.5, l ) )
       + vec3( 0.016, 0.006, -0.014 ) * smoothstep( 0.55, 1.0, l );
    c = clamp( c, 0.0, 1.0 );
    return c * c;
  }`;
  const tmOld = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (C.tonemapping_pars_fragment.includes(tmOld)) C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace(tmOld, grade);

  // Fog with aerial perspective: a light haze (a touch bluer than the fog)
  // builds up with distance well before the fog wall, so depth reads clearly.
  C.fog_fragment = `#ifdef USE_FOG
	#ifdef FOG_EXP2
		float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
	#else
		float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
		float hazeT = clamp( vFogDepth / max( fogFar, 1.0 ), 0.0, 1.0 );
		float haze = hazeT * ( 2.0 - hazeT ) * 0.22 * step( 20.0, fogFar );
		gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor * vec3( 0.94, 0.98, 1.06 ), haze );
	#endif
	gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;

  // Shadows fade out toward the edge of the shadow box (no hard line where
  // they stop) instead of ending abruptly.
  const sh = C.shadowmap_pars_fragment;
  const end = '\t\t#endif\n\t\t}\n\t\treturn shadow;\n\t}\n\tvec2 cubeToUV';
  if (sh.includes(end)) {
    C.shadowmap_pars_fragment = sh.replace(end, `\t\t#endif
		vec2 bpEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;
		shadow = mix( shadow, 1.0, smoothstep( 0.8, 0.98, max( bpEdge.x, bpEdge.y ) ) );
		}
		return shadow;
	}
	vec2 cubeToUV`);
  }
}
patchChunks();

// Sky presets: [zenith, horizon, below-horizon, sun color, cloud color, cloud amount, stars, light scale]
const SKIES = {
  day:    ['#2f8cff', '#bfe7ff', '#5a7fd0', '#fff1d6', '#ffffff', 0.55, 0, 1],
  sunset: ['#3a2f8a', '#ffb07a', '#4a2a5a', '#ffb070', '#ffd6c0', 0.6, 0.15, 0.8],
  night:  ['#04081e', '#1b2a58', '#02030c', '#9fb8ff', '#3a4a7a', 0.35, 1, 0.35],
  jungle: ['#3fa4e8', '#d6f2d0', '#3a6a4a', '#fff4c8', '#f4fff0', 0.65, 0, 1],
  void:   ['#4a1a90', '#e0b8ff', '#1a0a3a', '#ffd0ff', '#f0d8ff', 0.4, 0.6, 0.85],
  storm:  ['#4a5566', '#9aa6b4', '#2a303a', '#c8d0dc', '#c0c8d4', 0.9, 0, 0.7],
  neon:   ['#1a0a5a', '#ff7ad9', '#0a0530', '#ffe0ff', '#ffb8f0', 0.35, 0.7, 0.75],
};
// Ambient fill per sky: [sky colour, ground bounce]. Cool sky fill + warm bounce
// gives shadows a soft blue-violet tone instead of flat grey.
const FILL = {
  day: ['#d4e9ff', '#9a8466'], sunset: ['#c8b8ff', '#a06a50'], night: ['#9fb4ff', '#3a3550'], jungle: ['#d8f0ff', '#7a8a5a'],
  void: ['#e0c8ff', '#6a4a8a'], storm: ['#c8d4e4', '#6a6a72'], neon: ['#f0c8ff', '#6a3a7a'],
};

// Blocks that give off light: their bright texels glow and they carry a halo.
// [halo colour, halo radius, strength]
const GLOW_TILES = { lamp: 1, amber_lamp: 1, sea_lamp: 1, lantern: 1, lantern_glow: 1.15, lava: 0.85, glowstone: 1, neon: 1, sea_lantern: 1, torch: 1 };
for (const n of GLOW_TILE_NAMES) GLOW_TILES[n] ??= 1;
function glowInfo() {
  const info = new Map();
  for (let id = 0; id < BLOCKS.length; id++) {
    const b = BLOCKS[id];
    if (!b || !b.name) continue;
    const n = b.name.toLowerCase();
    if (b.liquid && /lava/.test(n)) info.set(id, { color: [1.0, 0.45, 0.12], r: 1.1, k: 0.55, lava: true });
    else if (/hanging lantern/.test(n)) info.set(id, { color: [1.0, 0.72, 0.36], r: 0.75, k: 0.9, dy: -0.25 });
    else if (/lamp|lantern|glowstone|torch/.test(n)) info.set(id, { color: [1.0, 0.78, 0.45], r: 1.15, k: 0.85 });
    else if (b.light && b.lightColor) info.set(id, { color: b.lightColor, r: 0.9 + b.light / 30, k: Math.min(1, b.light / 15) });   // mod blocks (src/mods)
  }
  return info;
}

export class Renderer {
  constructor(canvas) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // Auto quality: start sharp, then step the resolution (and shadow
    // quality) down while frames are slow, back up when there's headroom.
    this.maxRatio = Math.min(window.devicePixelRatio, 1.5);
    this.ratio = this.maxRatio;
    this.gl.setPixelRatio(this.ratio);
    this.q = { last: 0, ema: 16, slowT: 0, fastT: 0, cheapShadows: false };
    this.gl.autoClear = false;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFSoftShadowMap;
    this.gl.toneMapping = THREE.CustomToneMapping;
    this.gl.toneMappingExposure = 1.0;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#bfe7ff');
    this.scene.fog = new THREE.Fog('#bfe7ff', 110, 300);
    this.camera = new THREE.PerspectiveCamera(75, 1, 0.05, 900);
    this.camera.rotation.order = 'YXZ';

    // Lights (physically based units: ×π to land near the old unlit brightness).
    this.hemi = new THREE.HemisphereLight(0xd4e9ff, 0x9a8466, 0.62 * PI);
    this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff1d6, 0.6 * PI);
    this.sunDir = new THREE.Vector3(0.42, 0.78, 0.46).normalize();
    this.sun.castShadow = true;
    // The shadow box covers ~120 blocks and leans ahead of the camera, where
    // the eye goes; shadows fade out at its edge (see patchChunks).
    this.shadowHalf = 60;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -this.shadowHalf; sc.right = this.shadowHalf; sc.top = this.shadowHalf; sc.bottom = -this.shadowHalf; sc.near = 1; sc.far = 300;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.045;
    this.scene.add(this.sun, this.sun.target);
    this.shadowFocus = null;   // a Vector3 to center shadows on (defaults to the camera)
    this.light = 1;

    meshOpts.faceShade = 0.45;
    const atlas = getAtlas();
    this.glowUniforms = { glowMask: { value: this.makeGlowMask(atlas) }, glowBoost: { value: 0.7 } };
    this.solidMat = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 });
    this.glassMat = new THREE.MeshLambertMaterial({ map: atlas.texture, vertexColors: true, transparent: true, depthWrite: false });
    // Liquids drift: the water and lava tiles scroll inside their atlas cells.
    // Lava is opaque, so it is meshed with the solid blocks (mesher.js) and
    // the solid material scrolls it too.
    const wr = atlas.uv('water'), lr = atlas.uv('lava');
    this.liquidUniforms = { waterRect: { value: new THREE.Vector4(...wr) }, lavaRect: { value: new THREE.Vector4(...lr) }, liqTime: { value: 0 } };
    this.addGlow(this.solidMat, true);
    this.addGlow(this.glassMat, true);

    this.chunks = new Map();
    this.chunkGroup = new THREE.Group();
    this.scene.add(this.chunkGroup);
    this.flames = new Flames(this.scene);   // campfire flames and smoke (render/flames.js)
    this.queue = [];
    this.glowBlocks = glowInfo();
    this.haloMat = this.makeHaloMaterial();
    this.haloQuad = new THREE.PlaneGeometry(2, 2);

    this.sky = this.makeSky();
    this.scene.add(this.sky);
    this.clouds = new THREE.Group();   // kept for older callers; clouds live in the sky shader
    this.time = 0;

    this.handScene = new THREE.Scene();
    this.handCamera = new THREE.PerspectiveCamera(70, 1, 0.01, 10);
    this.handScene.add(new THREE.HemisphereLight(0xffffff, 0x9a8a72, 2.4));
    const handSun = new THREE.DirectionalLight(0xfff6e8, 1.6);
    handSun.position.set(0.3, 1, 0.6);
    this.handScene.add(handSun);
    this.handHemi = this.handScene.children[0];
    this.showHand = true;

    this._fwd = new THREE.Vector3();
    this.setSky('day');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.gl.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.handCamera.aspect = w / h;
    this.handCamera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------- glow

  // One texel per atlas tile: how strongly that tile's bright texels glow.
  // Mods changed blocks or tiles (src/mods/registry.js): rebuild the glow
  // mask and the lit-block table.
  refreshMods() {
    const old = this.glowUniforms.glowMask.value;
    this.glowUniforms.glowMask.value = this.makeGlowMask(getAtlas());
    old?.dispose?.();
    this.glowBlocks = glowInfo();
  }

  makeGlowMask(atlas) {
    const T = 64, cols = Math.round(atlas.canvas.width / T), rows = Math.round(atlas.canvas.height / T);
    const data = new Uint8Array(cols * rows * 4);
    for (const [name, k] of [...Object.entries(GLOW_TILES), ...MOD_GLOW]) {   // + glowing mod tiles
      let uv;
      try { uv = atlas.uv(name); } catch { continue; }
      const tx = Math.floor(uv[0] * cols + 1e-3), ty = Math.floor(uv[1] * rows + 1e-3);   // ty from the bottom
      const i = (ty * cols + tx) * 4;
      data[i] = Math.round(Math.min(1, k / 1.25) * 255);
      data[i + 3] = 255;
    }
    const t = new THREE.DataTexture(data, cols, rows, THREE.RGBAFormat);
    t.magFilter = t.minFilter = THREE.NearestFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  }

  // Chunk materials: glow-mask texels and vertex colours above 1 (lit parts
  // of shaped blocks, see mesher 'glow') light themselves.
  addGlow(mat, liquids = false) {
    const U = this.glowUniforms, L = this.liquidUniforms;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.glowMask = U.glowMask;
      sh.uniforms.glowBoost = U.glowBoost;
      if (liquids) {
        Object.assign(sh.uniforms, L);
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform vec4 waterRect;\nuniform vec4 lavaRect;\nuniform float liqTime;\nvec2 bpLiq( vec2 uv, vec4 r, vec2 sp ) {\n  if ( uv.x < r.x || uv.x > r.z || uv.y < r.y || uv.y > r.w ) return uv;\n  vec2 sz = r.zw - r.xy;\n  return r.xy + mod( uv - r.xy + sp * liqTime * sz, sz );\n}')
          .replace('#include <map_fragment>', `vec2 bpUv = bpLiq( bpLiq( vMapUv, waterRect, vec2( 0.05, -0.11 ) ), lavaRect, vec2( 0.015, -0.03 ) );
	vec4 sampledDiffuseColor = texture2D( map, bpUv );
	diffuseColor *= sampledDiffuseColor;`);
      }
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform sampler2D glowMask;\nuniform float glowBoost;')
        .replace('#include <color_fragment>', `#if defined( USE_COLOR ) && defined( USE_MAP )
	float bpVGlow = max( vColor.g - 1.0, 0.0 );
	diffuseColor.rgb *= min( vColor, vec3( 1.0 ) );
	float bpMask = texture2D( glowMask, vMapUv ).r * 1.25;
	float bpLum = dot( sampledDiffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
	totalEmissiveRadiance += sampledDiffuseColor.rgb * ( bpMask * smoothstep( 0.18, 0.6, bpLum ) + bpVGlow * 1.4 ) * glowBoost;
#else
	#include <color_fragment>
#endif`);
    };
    mat.customProgramCacheKey = () => (liquids ? 'bp-glow-liq' + (mat.transparent ? 't' : 's') : 'bp-glow');
  }

  // Soft additive halos, one instanced quad per light block, pulled toward
  // the camera so their own block doesn't hide them.
  makeHaloMaterial() {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      uniforms: { strength: { value: 0.5 }, far: { value: 200 } },
      vertexShader: `
        attribute vec3 offset; attribute vec4 tint;
        uniform float far;
        varying vec2 vUv; varying vec3 vTint; varying float vFade;
        void main() {
          vUv = position.xy;
          vec4 mv = modelViewMatrix * vec4( offset, 1.0 );
          float d = length( mv.xyz );
          mv.xyz += normalize( -mv.xyz ) * min( 0.75, d * 0.5 );
          mv.xy += position.xy * tint.a;
          vTint = tint.rgb;
          vFade = smoothstep( 1.2, 3.5, d ) * ( 1.0 - smoothstep( far * 0.55, far * 0.95, d ) );
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float strength;
        varying vec2 vUv; varying vec3 vTint; varying float vFade;
        void main() {
          float r = length( vUv );
          float a = ( exp( - r * r * 4.0 ) * 0.75 + exp( - r * r * 16.0 ) * 0.5 ) * ( 1.0 - smoothstep( 0.75, 1.0, r ) );
          gl_FragColor = vec4( vTint * a * strength * vFade, 1.0 );
        }`,
    });
  }

  buildHalos(cx, cy, cz) {
    const w = this.world, G = this.glowBlocks;
    if (!G.size) return null;
    const pts = [];
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK, d = w.data;
    if (!d) this.haloPoints(cx, cy, cz, pts);
    for (let y = y0; d && y < y0 + CHUNK; y++) for (let z = z0; z < z0 + CHUNK; z++) {
      const row = (y * w.sz + z) * w.sx;
      for (let x = x0; x < x0 + CHUNK; x++) {
        const id = d[row + x];
        if (!id) continue;
        const g = G.get(id);
        if (!g) continue;
        if (g.lava) {
          // Only open lava surfaces, and only every other cell.
          if ((x + z) & 1 || (y + 1 < w.sy && d[row + x + w.sz * w.sx])) continue;
          pts.push(x + 0.5, y + 0.9, z + 0.5, g);
          continue;
        }
        pts.push(x + 0.5, y + 0.5 + (g.dy ?? 0), z + 0.5, g);
      }
    }
    if (!pts.length) return null;
    const n = pts.length / 4;
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = this.haloQuad.index;
    geo.setAttribute('position', this.haloQuad.attributes.position);
    const off = new Float32Array(n * 3), tint = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const g = pts[i * 4 + 3];
      off[i * 3] = pts[i * 4]; off[i * 3 + 1] = pts[i * 4 + 1]; off[i * 3 + 2] = pts[i * 4 + 2];
      tint[i * 4] = g.color[0] * g.k; tint[i * 4 + 1] = g.color[1] * g.k; tint[i * 4 + 2] = g.color[2] * g.k; tint[i * 4 + 3] = g.r;
    }
    geo.setAttribute('offset', new THREE.InstancedBufferAttribute(off, 3));
    geo.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4));
    geo.instanceCount = n;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(x0 + 8, y0 + 8, z0 + 8), 16);
    const m = new THREE.Mesh(geo, this.haloMat);
    m.renderOrder = 2;
    m.userData.noShadow = true;
    return m;
  }

  makeSky() {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0.42, 0.78, 0.46).normalize() }, sunColor: { value: new THREE.Color() },
        cloudColor: { value: new THREE.Color() }, cloudAmt: { value: 0.5 }, stars: { value: 0 }, time: { value: 0 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position = p.xyww;
        }`,
      fragmentShader: `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 sunColor;
        uniform vec3 cloudColor; uniform float cloudAmt; uniform float stars; uniform float time;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
        }
        float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += noise(p) * a; p = p * 2.03 + 17.1; a *= 0.5; } return s; }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = h > 0.0 ? mix(horizon, top, pow(h, 0.5)) : mix(horizon, bottom, pow(-h, 0.4));
          float s = max(dot(d, sunDir), 0.0);
          // Sun: crisp disc, warm glow and a wide haze.
          col += sunColor * (smoothstep(0.9993, 0.9996, s) * 1.6 + pow(s, 90.0) * 0.45 + pow(s, 8.0) * 0.16);
          // Stars.
          if (stars > 0.0 && h > 0.0) {
            vec2 sp = d.xz / (h + 0.3) * 160.0;
            float st = step(0.996, hash(floor(sp))) * smoothstep(0.0, 0.25, h);
            col += vec3(st) * stars * (0.6 + 0.4 * sin(time * 3.0 + hash(floor(sp)) * 40.0));
          }
          // Soft clouds on a plane above, drifting with the wind, lit from the sun side.
          if (h > 0.0 && cloudAmt > 0.0) {
            vec2 uv = d.xz / (h + 0.12) * 1.4 + vec2(time * 0.012, time * 0.004);
            float n = fbm(uv);
            float c = smoothstep(1.0 - cloudAmt * 0.9, 1.15 - cloudAmt * 0.6, n) * smoothstep(0.0, 0.18, h);
            float lit = 0.75 + 0.25 * fbm(uv * 1.7 + 3.0) + pow(s, 6.0) * 0.4;
            vec3 cc = mix(cloudColor * vec3(0.86, 0.9, 1.0), cloudColor, smoothstep(0.75, 1.1, lit)) * lit;
            col = mix(col, cc, c * 0.92);
          }
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), mat);
    mesh.renderOrder = -1;
    mesh.frustumCulled = false;
    return mesh;
  }

  // ---------------------------------------------------------- chunks

  setWorld(world) {
    for (const c of this.chunks.values()) this.disposeChunk(c);
    this.chunks.clear();
    this.flames.clear();
    this.world = world;
    this.queue = [];
    this.meshedCols = new Set();
    this.streamCx = this.streamCz = null;
    if (!world) return;
    // Endless worlds stream chunks around the camera instead (streamChunks).
    if (world.chunked) { world.dirty.clear(); return; }
    for (let cz = 0; cz < world.ncz; cz++) for (let cy = 0; cy < world.ncy; cy++) for (let cx = 0; cx < world.ncx; cx++) {
      if (!world.chunkIsEmpty(cx, cy, cz)) this.queue.push(world.chunkKey(cx, cy, cz));
    }
    world.dirty.clear();
    world.trackPuts = true;   // from now on raw puts re-mesh their chunks (world.js)
  }

  // Start of a game: mesh what's around the player right away (bounded time),
  // leave the rest of the map to the per-frame queue so nothing freezes.
  buildAll(center = null) {
    if (this.world?.chunked) return;   // streamed per frame
    if (center) this.camera.position.set(center.x, center.y + 1.6, center.z);
    this.sortQueue();
    const t0 = performance.now();
    while (this.queue.length && performance.now() - t0 < 250) this.buildChunk(this.queue.pop());
  }

  // Safety net: re-mesh every chunk of a fixed-size world from the current
  // block data (spread over frames by the normal queue). Clears any stale
  // chunk meshes (missing islands, stray floating faces, wrong textures).
  remeshAll() {
    const w = this.world;
    if (!w || w.chunked) return;
    const q = new Set(this.queue);
    for (let cz = 0; cz < w.ncz; cz++) for (let cy = 0; cy < w.ncy; cy++) for (let cx = 0; cx < w.ncx; cx++) {
      const k = w.chunkKey(cx, cy, cz);
      if (!q.has(k) && (this.chunks.has(k) || !w.chunkIsEmpty(cx, cy, cz))) this.queue.push(k);
    }
    this.sortQueue();
  }

  pending() { return this.queue?.length ?? 0; }

  sortQueue() {
    const w = this.world, c = this.camera.position;
    const d = (k) => { const [x, y, z] = w.chunkCoords(k); return (x * 16 + 8 - c.x) ** 2 + (y * 16 + 8 - c.y) ** 2 * 0.5 + (z * 16 + 8 - c.z) ** 2; };
    this.queue.sort((a, b) => d(b) - d(a));
  }

  setSky(name = 'day', fogNear = 110, fogFar = 300) {
    const P = SKIES[name] ?? SKIES.day;
    this.dayLook = null; this.nightK = null;
    this.skyName = name;
    const u = this.sky.material.uniforms;
    const srgb = (c, hex) => c.set(hex).convertLinearToSRGB();
    srgb(u.top.value, P[0]); srgb(u.horizon.value, P[1]); srgb(u.bottom.value, P[2]);
    srgb(u.sunColor.value, P[3]); srgb(u.cloudColor.value, P[4]);
    u.cloudAmt.value = P[5];
    u.stars.value = P[6];
    this.scene.background.set(P[1]);
    this.scene.fog.color.set(P[1]);
    this.scene.fog.near = fogNear;
    this.scene.fog.far = fogFar;
    this.sun.color.set(P[3]);
    const F = FILL[name] ?? FILL.day;
    this.hemi.color.set(F[0]);
    this.hemi.groundColor.set(F[1]);
    this.light = P[7];
    this.gl.toneMappingExposure = 1;
    this.applyLight();
  }

  // A map's own look on top of a sky preset (modes/maps/styles.js):
  // { sky, fog: [near, far], zenith, horizon, bottom, sun, cloud, clouds, stars,
  //   light, fogColor, fill: [sky, ground], sunDir: [x, y, z], exposure }.
  setAtmosphere(a) {
    this.setSky(a.sky ?? 'day', ...(a.fog ?? [90, 240]));
    const u = this.sky.material.uniforms;
    const srgb = (c, hex) => c.set(hex).convertLinearToSRGB();
    if (a.zenith) srgb(u.top.value, a.zenith);
    if (a.horizon) { srgb(u.horizon.value, a.horizon); this.scene.background.set(a.horizon); this.scene.fog.color.set(a.horizon); }
    if (a.bottom) srgb(u.bottom.value, a.bottom);
    if (a.sun) { srgb(u.sunColor.value, a.sun); this.sun.color.set(a.sun); }
    if (a.cloud) srgb(u.cloudColor.value, a.cloud);
    if (a.clouds != null) u.cloudAmt.value = a.clouds;
    if (a.stars != null) u.stars.value = a.stars;
    if (a.fogColor) this.scene.fog.color.set(a.fogColor);
    if (a.fill) { this.hemi.color.set(a.fill[0]); this.hemi.groundColor.set(a.fill[1]); }
    if (a.sunDir) this.setSunDirection(new THREE.Vector3(...a.sunDir));
    this.gl.toneMappingExposure = a.exposure ?? 1;
    if (a.light != null) this.light = a.light;
    this.applyLight();
  }

  // Day/night cycles: remember the day look (preset + map atmosphere), then
  // blend it through sunset colours into night. k: 0 = full day, 1 = full night.
  captureDayLook() {
    const u = this.sky.material.uniforms;
    this.dayLook = {
      top: u.top.value.clone(), horizon: u.horizon.value.clone(), bottom: u.bottom.value.clone(),
      sunC: u.sunColor.value.clone(), cloud: u.cloudColor.value.clone(), clouds: u.cloudAmt.value, stars: u.stars.value,
      fog: this.scene.fog.color.clone(), bg: this.scene.background.clone(), sun: this.sun.color.clone(),
      hemi: this.hemi.color.clone(), ground: this.hemi.groundColor.clone(), light: this.light,
    };
  }
  setNightBlend(k) {
    if (!this.dayLook) this.captureDayLook();
    k = Math.max(0, Math.min(1, k));
    if (this.nightK != null && Math.abs(k - this.nightK) < 0.002) return;
    this.nightK = k;
    const D = this.dayLook, S = SKIES.sunset, N = SKIES.night, FS = FILL.sunset, FN = FILL.night;
    const u = this.sky.material.uniforms;
    // Three stops: day -> sunset (k 0..0.5) -> night (k 0.5..1).
    const tmp = new THREE.Color(), tmp2 = new THREE.Color();
    const mix3 = (out, dayC, sunHex, nightHex, lin) => {
      const a = tmp.set(sunHex), b = tmp2.set(nightHex);
      if (lin) { a.convertLinearToSRGB(); b.convertLinearToSRGB(); }
      if (k < 0.5) out.copy(dayC).lerp(a, k * 2); else out.copy(a).lerp(b, k * 2 - 1);
    };
    mix3(u.top.value, D.top, S[0], N[0], true); mix3(u.horizon.value, D.horizon, S[1], N[1], true); mix3(u.bottom.value, D.bottom, S[2], N[2], true);
    mix3(u.sunColor.value, D.sunC, S[3], N[3], true); mix3(u.cloudColor.value, D.cloud, S[4], N[4], true);
    u.cloudAmt.value = k < 0.5 ? D.clouds + (S[5] - D.clouds) * k * 2 : S[5] + (N[5] - S[5]) * (k * 2 - 1);
    u.stars.value = Math.max(D.stars, Math.max(0, k - 0.45) / 0.55 * N[6]);
    mix3(this.scene.fog.color, D.fog, S[1], N[1], false);
    mix3(this.scene.background, D.bg, S[1], N[1], false);
    mix3(this.sun.color, D.sun, S[3], N[3], false);
    mix3(this.hemi.color, D.hemi, FS[0], FN[0], false);
    mix3(this.hemi.groundColor, D.ground, FS[1], FN[1], false);
    this.light = D.light + (N[7] - D.light) * k;
    this.applyLight();
  }

  // 0 (midnight) .. 1 (noon) on top of the preset, for day/night cycles.
  setDaylight(f) { this.daylight = f; this.applyLight(); }

  applyLight() {
    const k = this.light * (this.daylight ?? 1);
    this.hemi.intensity = (0.25 + 0.37 * k) * PI;
    this.sun.intensity = 0.6 * k * PI;
    this.handHemi.intensity = 0.8 + 1.6 * Math.max(0.3, k);
    // Lamps matter more in the dark.
    const dark = 1 - Math.min(1, k);
    this.glowUniforms.glowBoost.value = 0.55 + dark * 0.9;
    this.haloMat.uniforms.strength.value = 0.32 + dark * 0.75;
  }

  setSunDirection(v) {
    this.sunDir.copy(v).normalize();
    this.sky.material.uniforms.sunDir.value.copy(this.sunDir);
  }

  disposeChunk(c) {
    this.flames.remove(c);
    for (const m of [c.solid, c.glass, c.halo]) {
      if (!m) continue;
      this.chunkGroup.remove(m);
      if (m === c.halo) { m.geometry.deleteAttribute('offset'); m.geometry.deleteAttribute('tint'); }
      m.geometry.dispose();
    }
  }

  // Same as buildHalos for worlds without a flat data array (ChunkedWorld).
  haloPoints(cx, cy, cz, pts) {
    const w = this.world, G = this.glowBlocks;
    const x0 = cx * CHUNK, y0 = cy * CHUNK, z0 = cz * CHUNK;
    for (let y = y0; y < y0 + CHUNK; y++) for (let z = z0; z < z0 + CHUNK; z++) for (let x = x0; x < x0 + CHUNK; x++) {
      const id = w.get(x, y, z);
      if (!id) continue;
      const g = G.get(id);
      if (!g) continue;
      if (g.lava) {
        if ((x + z) & 1 || w.get(x, y + 1, z)) continue;
        pts.push(x + 0.5, y + 0.9, z + 0.5, g);
        continue;
      }
      pts.push(x + 0.5, y + 0.5 + (g.dy ?? 0), z + 0.5, g);
    }
  }

  // Endless worlds: generate columns around the camera (time-budgeted, in
  // the world), mesh the ones whose neighbours exist nearest first, and free
  // the GPU meshes of columns that fell out of range.
  streamChunks() {
    const w = this.world, c = this.camera.position;
    if (c.x < 32 && c.z < 32) return;            // camera not placed yet
    const R = w.viewRadius ?? 10;
    w.stream([c], R + 1, 3, 'view');
    const ccx = Math.floor(c.x) >> 4, ccz = Math.floor(c.z) >> 4;
    this.streamF = (this.streamF ?? 0) + 1;
    if (ccx === this.streamCx && ccz === this.streamCz && this.streamF % 12) return;
    this.streamCx = ccx; this.streamCz = ccz;
    const unload = (R + 2) * (R + 2);
    let dropped = null;
    for (const ck of this.meshedCols) {
      const cx = ck % w.ncx, cz = Math.floor(ck / w.ncx);
      if ((cx - ccx) ** 2 + (cz - ccz) ** 2 <= unload) continue;
      this.meshedCols.delete(ck);
      (dropped ??= new Set()).add(ck);
      for (let cy = 0; cy < w.ncy; cy++) {
        const key = w.chunkKey(cx, cy, cz), e = this.chunks.get(key);
        if (e) { this.disposeChunk(e); this.chunks.delete(key); }
      }
    }
    if (dropped) this.queue = this.queue.filter((k) => { const [x, , z] = w.chunkCoords(k); return !dropped.has(z * w.ncx + x); });
    let added = false;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      if (dx * dx + dz * dz > R * R) continue;
      const cx = ccx + dx, cz = ccz + dz, ck = cz * w.ncx + cx;
      if (cx < 1 || cz < 1 || cx >= w.ncx - 1 || cz >= w.ncz - 1 || this.meshedCols.has(ck) || !w.ready(cx, cz)) continue;
      this.meshedCols.add(ck);
      for (let cy = 0; cy < w.ncy; cy++) if (!w.chunkIsEmpty(cx, cy, cz)) { this.queue.push(w.chunkKey(cx, cy, cz)); added = true; }
    }
    if (added) this.sortQueue();
  }

  buildChunk(key) {
    const old = this.chunks.get(key);
    if (old) this.disposeChunk(old);
    const [cx, cy, cz] = this.world.chunkCoords(key);
    const geo = meshChunk(this.world, cx, cy, cz);
    const entry = { solid: null, glass: null, halo: null, flames: geo.flames };
    this.flames.add(entry);
    if (geo.solid) {
      entry.solid = new THREE.Mesh(geo.solid, this.solidMat);
      entry.solid.castShadow = true;
      entry.solid.receiveShadow = true;
      this.chunkGroup.add(entry.solid);
    }
    if (geo.glass) {
      entry.glass = new THREE.Mesh(geo.glass, this.glassMat);
      entry.glass.renderOrder = 1;
      entry.glass.receiveShadow = true;
      this.chunkGroup.add(entry.glass);
    }
    try { entry.halo = this.buildHalos(cx, cy, cz); } catch { entry.halo = null; }
    if (entry.halo) this.chunkGroup.add(entry.halo);
    this.chunks.set(key, entry);
  }

  // Players, pets and props cast shadows too. Re-scanned now and then.
  markShadows() {
    this.scene.traverse((o) => {
      if (!o.isMesh || o.userData.shadowSet || o.parent === this.chunkGroup || o === this.sky) return;
      o.userData.shadowSet = true;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && !m.transparent && o.geometry?.type !== 'CircleGeometry') o.castShadow = true;
      // Blob shadows are no longer needed under a real sun.
      if (o.geometry?.type === 'CircleGeometry' && m?.transparent && m.color?.getHex() === 0) o.visible = false;
    });
  }

  update(dt) {
    this.time += dt;
    this.sky.material.uniforms.time.value = this.time;
    this.liquidUniforms.liqTime.value = this.time;
    this.flames.update(dt, this.camera.position);
    if (this.world?.chunked) {
      this.streamChunks();
      // Only re-mesh edited chunks of columns that are on screen.
      if (this.world.dirty.size) {
        const w = this.world;
        for (const key of [...w.dirty]) { const [x, , z] = w.chunkCoords(key); if (!this.meshedCols.has(z * w.ncx + x)) w.dirty.delete(key); }
      }
    }
    if (this.world && this.world.dirty.size) {
      // Re-mesh edited chunks, but never more than ~10 ms per frame (a big
      // explosion or map change used to freeze the game for seconds).
      const t0 = performance.now();
      for (const key of [...this.world.dirty]) {
        this.buildChunk(key);
        this.world.dirty.delete(key);
        const qi = this.queue.indexOf(key);
        if (qi >= 0) this.queue.splice(qi, 1);
        if (performance.now() - t0 > 10) break;
      }
    }
    if (this.queue?.length) {
      if ((this.sortTick = (this.sortTick ?? 0) + 1) % 20 === 1) this.sortQueue();
      const t0 = performance.now();
      while (this.queue.length && performance.now() - t0 < 8) this.buildChunk(this.queue.pop());
    }
    this.sky.position.copy(this.camera.position);
    this.haloMat.uniforms.far.value = this.scene.fog?.far ?? 300;
    // Shadow box follows the action and leans ahead of the camera (where
    // you look), snapped to texels so edges don't shimmer.
    const f = this.shadowFocus ?? this.camera.position;
    const fwd = this.camera.getWorldDirection(this._fwd);
    fwd.y = 0;
    const lean = fwd.lengthSq() > 1e-4 ? this.shadowHalf * 0.38 / fwd.length() : 0;
    const step = (this.shadowHalf * 2) / this.sun.shadow.mapSize.x;
    const snap = (v) => Math.round(v / step) * step;
    const fx = snap(f.x + fwd.x * lean), fy = snap(f.y), fz = snap(f.z + fwd.z * lean);
    this.sun.target.position.set(fx, fy, fz);
    this.sun.position.set(fx + this.sunDir.x * 140, fy + this.sunDir.y * 140, fz + this.sunDir.z * 140);
    if ((this.shadowTick = (this.shadowTick ?? 0) + 1) % 30 === 1) this.markShadows();
  }

  // Called every frame: average frame time, then adjust quality slowly.
  autoQuality() {
    const now = performance.now(), q = this.q;
    const dt = q.last ? now - q.last : 16;
    q.last = now;
    if (dt > 250) return;                       // tab was hidden or paused
    q.ema += (dt - q.ema) * 0.05;
    if (q.ema > 20) { q.slowT += dt; q.fastT = 0; } else if (q.ema < 13) { q.fastT += dt; q.slowT = 0; } else { q.slowT = 0; q.fastT = 0; }
    if (q.slowT > 2000) {
      q.slowT = 0;
      if (this.ratio > 0.75) { this.ratio = Math.max(0.75, this.ratio - 0.25); this.gl.setPixelRatio(this.ratio); this.resize(); }
      else if (!q.cheapShadows) { q.cheapShadows = true; this.setShadowQuality(false); }
    } else if (q.fastT > 6000) {
      q.fastT = 0;
      if (q.cheapShadows) { q.cheapShadows = false; this.setShadowQuality(true); }
      else if (this.ratio < this.maxRatio) { this.ratio = Math.min(this.maxRatio, this.ratio + 0.25); this.gl.setPixelRatio(this.ratio); this.resize(); }
    }
  }

  setShadowQuality(high) {
    this.gl.shadowMap.type = high ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.sun.shadow.mapSize.set(high ? 2048 : 1024, high ? 2048 : 1024);
    this.sun.shadow.map?.dispose();
    this.sun.shadow.map = null;
    this.gl.shadowMap.needsUpdate = true;
  }

  render() {
    this.autoQuality();
    this.gl.clear();
    this.gl.render(this.scene, this.camera);
    this.frameInfo = { calls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles };   // the world pass (for F3)
    if (this.showHand) {
      this.gl.clearDepth();
      this.gl.render(this.handScene, this.handCamera);
    }
  }
}

export { CHUNK, CENTER };
