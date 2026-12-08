// Builds oneclick/blockparty.html: the whole game in ONE file that runs by
// double-clicking it (straight from file://, no server).
//   cd tools/oneclick && npm install && npm run build
//
// How:
// - esbuild bundles every game module, Three.js and PeerJS into one script
//   (dynamic imports are folded in too).
// - All the CSS goes inline.
// - Every file the game loads at run time (3D models, pictures, mod files,
//   the bots' learned models) is packed in as base64. The game finds them
//   with `new URL('../../assets/…', import.meta.url)`; the build rewrites
//   those to `__bpAsset('…', '<the source file>')`, which hands back a blob:
//   URL of the packed copy (browsers allow those on file:// pages).
// - Needs the internet only for online play and the Google fonts, like the
//   served version.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const rel = (p) => relative(root, p).split('\\').join('/');

// ---------------------------------------------------------- run-time files
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const PACK_EXT = new Set(['.glb', '.png', '.jpg', '.json', '.bpmod', '.webp', '.mp3', '.ogg', '.wav']);
const packFiles = [...walk(join(root, 'assets')), ...walk(join(root, 'src')).filter((p) => extname(p) === '.json')]
  .filter((p) => PACK_EXT.has(extname(p).toLowerCase()));
const MIME = { '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const pack = {};
let packBytes = 0;
for (const p of packFiles) { const b = readFileSync(p); packBytes += b.length; pack[rel(p)] = [MIME[extname(p).toLowerCase()] ?? 'application/octet-stream', b.toString('base64')]; }

// ---------------------------------------------------------- code
// 'three/addons/…' is the import-map name; point it at the package.
const threeAddons = {
  name: 'three-addons',
  setup(b) {
    b.onResolve({ filter: /^three\/addons\// }, (args) => ({
      path: join(here, 'node_modules', 'three', 'examples', 'jsm', args.path.slice('three/addons/'.length)),
    }));
  },
};
// new URL(x, import.meta.url) -> __bpAsset(x, 'src/dir/file.js')
const assetUrls = {
  name: 'asset-urls',
  setup(b) {
    b.onLoad({ filter: /[\\/]src[\\/].*\.js$/ }, (args) => {
      let code = readFileSync(args.path, 'utf8');
      const me = JSON.stringify(rel(args.path));
      code = code.replace(/new URL\(((?:[^()]|\([^()]*\))+?),\s*import\.meta\.url\)/g, (_, x) => `__bpAsset(${x}, ${me})`);
      code = code.replace(/import\.meta\.url/g, JSON.stringify(`bp:/${rel(args.path)}`));
      return { contents: code, loader: 'js' };
    });
  },
};

const result = await build({
  entryPoints: [join(root, 'src', 'main.js')],
  bundle: true,
  format: 'esm',
  // Keep names: some code is turned into text (toString) to run in a worker.
  minifyWhitespace: true,
  minifySyntax: true,
  write: false,
  target: 'es2022',
  nodePaths: [join(here, 'node_modules')],
  plugins: [threeAddons, assetUrls],
  logLevel: 'warning',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

// ---------------------------------------------------------- the page
const boot = `
// Packed run-time files (see tools/oneclick/build.mjs).
window.__BP_PACK = ${JSON.stringify(pack)};
(function () {
  const urls = new Map();
  const norm = (p) => { const out = []; for (const s of p.split('/')) { if (s === '..') out.pop(); else if (s && s !== '.') out.push(s); } return out.join('/'); };
  window.__bpAsset = function (x, from) {
    const key = norm(from.split('/').slice(0, -1).join('/') + '/' + String(x));
    if (!urls.has(key)) {
      const e = window.__BP_PACK[key];
      if (!e) { console.warn('[oneclick] not packed:', key); return new URL('bp-missing:/' + key); }
      const bin = atob(e[1]), a = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
      urls.set(key, URL.createObjectURL(new Blob([a], { type: e[0] })));
      delete window.__BP_PACK[key];          // the blob keeps it now
    }
    return new URL(urls.get(key));
  };
})();`;

let html = readFileSync(join(root, 'index.html'), 'utf8');
html = html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '');
html = html.replace(/<link rel="stylesheet" href="([^"]+\.css)">/g, (_, f) => `<style>\n${readFileSync(join(root, f), 'utf8')}\n</style>`);
html = html.replace('<script type="module" src="src/main.js"></script>', () => `<script>${boot}</script>\n<script type="module">\n${js}\n</script>`);

const outDir = join(root, 'oneclick');
mkdirSync(outDir, { recursive: true });
const out = join(outDir, 'blockparty.html');
writeFileSync(out, html);
console.log(`packed ${packFiles.length} files (${(packBytes / 1e6).toFixed(1)} MB)`);
console.log(`wrote ${rel(out)} (${(html.length / 1e6).toFixed(1)} MB)`);
