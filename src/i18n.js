// Languages: every menu, button, HUD line and doc page in the chosen language.
// It works on what is on screen: every visible text node (and title /
// placeholder) whose English text is in the language's table is swapped for
// the translation, live, as the UI changes (a MutationObserver). Player
// names and typed chat stay as they are (wrap them in .no-tr). English is
// the default and downloads nothing extra.
//   initI18n(lang)  once at boot     setLang(lang)  from Settings
//   t(text)         translate a string by hand (canvas text, document.title)
//
// The tables live in src/i18n/<lang>.js (generated from tools/i18n/strings.txt
// by tools/i18n/build.mjs): a plain object English -> translation. Keys with
// placeholders are templates for text with numbers or names in it:
//   {n} a number (12, 1,250, 3.5, 0:42)   {p} a player name, never translated
//   {t} a word that is itself translated (a team, an item...)
// add a digit to use one kind twice: '{p} killed {p2}'.
export const LANGS = { en: 'English', es: 'Español', fr: 'Français', pt: 'Português', de: 'Deutsch', hi: 'हिन्दी' };

let lang = 'en';
let obs = null;
let dict = null;                     // Map English -> translation (current language)
let tpls = [];                       // [{ re, keys, out }]
let lowerDict = null;                // lowercased English -> translation
let outs = null;                     // every translation (to tell them from English)
let cache = new Map();               // English -> translation | null, per language
const tables = {};                   // lang -> { dict, tpls }
const orig = new WeakMap();          // text node -> its English text
const origAttr = new WeakMap();      // element -> { title, placeholder }

const PH = /\{([npt])(\d?)\}/g;
const PAT = { n: '([-+]?\\d[\\d.,:]*)', p: '(.+?)', t: '(.+?)' };
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function compile(table) {
  const d = new Map(), list = [], outs = new Set(Object.values(table)), lower = new Map();
  for (const [en, out] of Object.entries(table)) {
    if (!en.includes('{') || !PH.test(en)) { d.set(en, out); if (!lower.has(en.toLowerCase())) lower.set(en.toLowerCase(), out); PH.lastIndex = 0; continue; }
    PH.lastIndex = 0;
    const keys = [];
    let src = '', last = 0, m;
    while ((m = PH.exec(en))) { src += reEsc(en.slice(last, m.index)) + PAT[m[1]]; keys.push(m[1] + m[2]); last = m.index + m[0].length; }
    src += reEsc(en.slice(last));
    // Templates with more fixed text are more specific: try them first.
    list.push({ re: new RegExp(`^${src}$`), keys, out, weight: en.replace(PH, '').length });
  }
  list.sort((a, b) => b.weight - a.weight);
  return { dict: d, tpls: list, outs, lower };
}

function look(k) {
  const w = dict.get(k);
  if (w != null) return w;
  for (const tp of tpls) {
    const m = tp.re.exec(k);
    if (!m) continue;
    const v = {};
    tp.keys.forEach((key, i) => { const s = m[i + 1]; v[key] = key[0] === 't' && s.length <= 60 ? (trKey(s) ?? s) : s; });
    return tp.out.replace(PH, (x, a, b) => v[a + b] ?? x);
  }
  // "SKY WARS" when the table has "Sky Wars": same words, shouted.
  if (k === k.toUpperCase() && k !== k.toLowerCase()) {
    const lw = lowerDict?.get(k.toLowerCase());
    if (lw != null) return lw.toLocaleUpperCase(lang);
  }
  return null;
}

// Text the tables don't have whole: "Kit:", "3 Iron Ingot", "Torch x4",
// "2 Coal, 1 Stick", "Sword · Axe". Translate the words, keep the symbols
// and numbers. Lists translate part by part (at least one part must hit).
const SUFFIX = /^([\s\S]*?\p{L}[\s\S]*?)(\s+x\d+|\s+\(\d+\)|\s+\d+)$/u;
const LIST = /(, | \+ | · | \/ | \| )/;
function piece(k) {
  let r = look(k);
  if (r != null) return r;
  let pre = '', post = '', core = k;
  const sx = SUFFIX.exec(core);
  if (sx) { core = sx[1]; post = sx[2]; }
  const m = CORE.exec(core);
  if (m) { pre = m[1]; core = m[2]; post = m[3] + post; }
  if (!pre && !post) return null;
  r = look(core);
  return r == null ? null : pre + r + post;
}
function parts(k) {
  const r = piece(k);
  // Only short lists (recipes, stats); prose is translated whole or not at all.
  if (r != null || k.length > 120 || /[.!?:;] /.test(k) || !LIST.test(k)) return r;
  const bits = k.split(LIST);
  let hit = false;
  for (let i = 0; i < bits.length; i += 2) { const x = piece(bits[i].trim()); if (x != null) { bits[i] = bits[i].replace(bits[i].trim(), () => x); hit = true; } }
  return hit ? bits.join('') : null;
}

// Cached per English string, so a HUD that rewrites the same text every
// frame costs one Map get.
const CORE = /^([^\p{L}]*)([\s\S]*?\p{L}[\s\S]*?)([^\p{L}]*)$/u;
function trKey(k) {
  let r = cache.get(k);
  if (r !== undefined) return r;
  r = look(k);
  if (r == null) r = parts(k);
  if (cache.size > 20000) cache.clear();
  cache.set(k, r);
  // Text we produced comes back through the observer: it is not English.
  if (r != null) outs?.add(r);
  else if (globalThis.__i18nMiss && /\p{L}{2}/u.test(k) && !outs?.has(k)) globalThis.__i18nMiss.add(k);
  return r;
}

export function t(s) {
  if (lang === 'en' || !dict || s == null) return s;
  const k = String(s).trim();
  if (!k) return s;
  const r = trKey(k);
  if (r == null) return s;
  if (r.includes('<')) for (const bit of r.split(/<[^>]*>/)) { const b = bit.trim(); if (b) outs?.add(b); }
  return String(s).replace(k, () => r);
}
function tr(s) {
  const k = s.trim();
  if (!k || k.length > 2000) return null;
  const r = trKey(k);
  return r == null ? null : s.replace(k, () => r);
}

function doText(n) {
  const cur = n.nodeValue;
  let en = orig.get(n);
  // The UI rewrote this node with new English text since we translated it.
  if (en == null || (cur !== en && cur !== n.__bpT)) { en = cur; orig.set(n, en); }
  const tx = lang === 'en' || !dict ? en : (tr(en) ?? en);
  if (tx !== cur) { n.__bpT = tx; n.nodeValue = tx; }
}
function doAttrs(el) {
  if (!el.getAttribute) return;
  for (const a of ['title', 'placeholder']) {
    const v = el.getAttribute(a);
    if (v == null) continue;
    const o = origAttr.get(el) ?? {};
    if (o[a] == null || (v !== o[a] && v !== o[`_${a}`])) o[a] = v;
    const tx = lang === 'en' || !dict ? o[a] : (tr(o[a]) ?? o[a]);
    o[`_${a}`] = tx;
    origAttr.set(el, o);
    if (tx !== v) el.setAttribute(a, tx);
  }
}
const SKIP = 'script,style,canvas,textarea,.no-tr';
function walk(root) {
  if (!root) return;
  if (root.nodeType === 3) { if (!root.parentElement?.closest(SKIP)) doText(root); return; }
  if (root.nodeType !== 1 || root.closest?.(SKIP)) return;
  doAttrs(root);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode: (n) => (n.nodeType === 1 && n.matches(SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  let n;
  while ((n = w.nextNode())) {
    if (n.nodeType === 3) doText(n);
    else doAttrs(n);
  }
}

async function loadTable(l) {
  if (!tables[l]) {
    const m = await import(`./i18n/${l}.js`);
    tables[l] = compile(m.default);
  }
  return tables[l];
}

let seq = 0;
export async function setLang(l) {
  const my = ++seq;
  let want = LANGS[l] ? l : 'en', tb = null;
  if (want !== 'en') {
    try { tb = await loadTable(want); } catch (e) { console.warn('[i18n]', e); want = 'en'; }
  }
  if (my !== seq) return;              // a newer pick won
  lang = want;
  dict = tb?.dict ?? null;
  tpls = tb?.tpls ?? [];
  outs = tb?.outs ?? null;
  lowerDict = tb?.lower ?? null;
  cache = new Map();
  document.documentElement.lang = lang;
  walk(document.body);
  if (!obs && lang !== 'en') {
    obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') { if (!m.target.parentElement?.closest(SKIP)) doText(m.target); }
        else if (m.type === 'attributes') { if (!m.target.closest?.(SKIP)) doAttrs(m.target); }
        else for (const n of m.addedNodes) walk(n);
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
  }
}
export const getLang = () => lang;
export function initI18n(l) { if (l && l !== 'en') return setLang(l); }
