// Public profile cards. A player's profile stays on their own device; only
// this small card (what they chose to show) travels with their hello message
// when they join a room, and goes to friends who ask for it. Everything that
// arrives from someone else is cleaned here before it is shown:
// length-capped, profanity-masked on display, and HTML-escaped by the caller.
import { getProfile, save } from '../profile.js';
import { MODES } from '../modes/catalog.js';

export const BIO_MAX = 160, LOC_MAX = 40, PRON_MAX = 20;
export const ACCENTS = ['#ffd23f', '#ff6b5a', '#ff7ad9', '#b06bff', '#3fb8ff', '#3fe0e0', '#5bd23c', '#ff9a3f'];

// Showcase picks (choose up to 3 on the editor): stats and badges.
export const SHOWCASE = {
  games: 'Games played', wins: 'Wins', kills: 'Eliminations', level: 'Level', pets: 'Pets', streak: 'Daily streak',
};

// Badges are earned from the profile itself (no server to hand them out).
const BADGES = [
  { id: 'veteran', name: 'Veteran', test: (p, s) => (p.level ?? 1) >= 20 },
  { id: 'winner', name: 'Winner', test: (p, s) => s.wins >= 10 },
  { id: 'champion', name: 'Champion', test: (p, s) => s.wins >= 100 },
  { id: 'brawler', name: 'Brawler', test: (p, s) => s.kills >= 100 },
  { id: 'regular', name: 'Regular', test: (p, s) => s.games >= 50 },
  { id: 'keeper', name: 'Pet Keeper', test: (p) => (p.pets?.length ?? 0) >= 10 },
  { id: 'golden', name: 'Golden Pet', test: (p) => (p.pets ?? []).some((x) => x.golden) },
  { id: 'streak', name: 'Week Streak', test: (p) => (p.daily?.streak ?? 0) >= 7 },
];
export const badgeName = (id) => BADGES.find((b) => b.id === id)?.name ?? null;

// A few words masked on display. Kept short on purpose: a basic filter only.
const BAD = ['fuck', 'shit', 'bitch', 'cunt', 'dick', 'pussy', 'nigg', 'fag', 'retard', 'whore', 'slut', 'bastard', 'asshole'];
const BAD_RE = new RegExp(BAD.map((w) => w.split('').join('[^a-z0-9]?')).join('|'), 'gi');
export const clean = (s) => String(s ?? '').replace(BAD_RE, (m) => '*'.repeat(m.length));

// Plain text only: no control characters, single spaces, capped length.
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
const num = (v, max = 1e7) => Math.max(0, Math.min(max, Math.floor(+v || 0)));

// The 4-digit tag after your name (Name#1234), made once at random.
export function myTag() {
  const p = getProfile();
  if (!/^\d{4}$/.test(p.tag ?? '')) { p.tag = String(1000 + Math.floor(Math.random() * 9000)); save(); }
  return p.tag;
}
export const handleOf = (name, tag) => `${name}#${tag}`;
export const myHandle = () => handleOf(getProfile().name, myTag());

export function totals(p = getProfile()) {
  const t = { games: 0, wins: 0, kills: 0 };
  for (const s of Object.values(p.stats ?? {})) { t.games += s.played ?? 0; t.wins += s.wins ?? 0; t.kills += s.kills ?? 0; }
  return t;
}
export const myBadges = (p = getProfile()) => { const s = totals(p); return BADGES.filter((b) => b.test(p, s)).map((b) => b.id); };

// What other players may see of me: only what I chose to show.
export function publicCard(friendCode = null) {
  const p = getProfile(), t = totals(p);
  const e = p.equipped ?? {};
  const cos = ['hat', 'face', 'back', 'cape', 'trail'].map((k) => e[k]).filter((v) => v && v !== 'none').slice(0, 5);
  return sanitize({
    name: p.name, tag: myTag(), code: friendCode, level: p.level, bio: p.bio, loc: p.hideLoc ? '' : p.loc, pron: p.pronouns,
    fav: p.favMode, accent: p.accent, joined: p.created, stats: t, pets: p.pets?.length ?? 0, streak: p.daily?.streak ?? 0,
    show: p.showcase, badges: myBadges(p), cos, skin: e.skin,
  });
}

// Clean a card that came over the network (or our own, before sending).
export function sanitize(c) {
  if (!c || typeof c !== 'object') return null;
  const modes = new Set(MODES.map((m) => m.id));
  const s = c.stats && typeof c.stats === 'object' ? c.stats : {};
  return {
    name: text(c.name, 16) || 'Player',
    tag: /^\d{4}$/.test(String(c.tag ?? '')) ? String(c.tag) : '',
    code: /^[A-Z0-9]{6}$/.test(String(c.code ?? '')) ? String(c.code) : null,
    level: Math.max(1, num(c.level, 999)),
    bio: text(c.bio, BIO_MAX),
    loc: text(c.loc, LOC_MAX),
    pron: text(c.pron, PRON_MAX),
    fav: modes.has(c.fav) ? c.fav : null,
    accent: ACCENTS.includes(c.accent) ? c.accent : ACCENTS[0],
    joined: num(c.joined, 4e12) || null,
    stats: { games: num(s.games), wins: num(s.wins), kills: num(s.kills) },
    pets: num(c.pets, 9999), streak: num(c.streak, 9999),
    show: (Array.isArray(c.show) ? c.show : []).filter((k) => SHOWCASE[k]).slice(0, 3),
    badges: (Array.isArray(c.badges) ? c.badges : []).filter((b) => badgeName(b)).slice(0, 8),
    cos: (Array.isArray(c.cos) ? c.cos : []).map((v) => text(v, 32)).filter(Boolean).slice(0, 5),
    skin: text(c.skin, 32),
  };
}
