// Friends without a server. Each player keeps a small "presence" peer open
// under their friend code (bpfun1-f-<CODE>) while the game is open, and a
// second "name" peer for their handle Name#1234 (bpfun1-n-<hash of handle>).
// The name is hashed so it never appears in a URL; the friend code stays the
// stable id friends are saved under, so renaming keeps your friends and older
// copies of the game (code-only) still work.
//
// Adding someone: type Name#1234 (or pick them from people you played with),
// they get a request to accept or decline; once accepted you're friends on
// both sides. Friends ping each other every 20 s to see who's online and in
// which room, and can invite each other.
//
// Events (on(evt, fn)):
//   change            friends, requests or someone's online status changed
//   request  (m)      someone sent you a friend request: { code, name, tag }
//   accepted (m)      someone accepted your request: { code, name }
//   invite   (m)      someone invited you: { from, code, mode, room }
//   presence (state)  your own presence: 'connecting' | 'online' | 'offline'
import { PREFIX, connect, openPeer } from './transport.js';
import { getProfile, onChange as onProfileChange, save } from '../profile.js';
import { myTag, publicCard, sanitize as cleanCard } from './profilecard.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const presenceId = (code) => `${PREFIX}-f-${code}`;

// Handle -> peer id: a 64-bit FNV-1a hash of the lower-cased handle, base 36.
export function nameKey(handle) {
  let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
  for (const ch of String(handle).toLowerCase()) {
    const c = ch.codePointAt(0);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}
const nameId = (handle) => `${PREFIX}-n-${nameKey(handle)}`;

let peer = null;               // presence peer (friend code)
let namePeer = null;           // name peer (handle)
let nameOpenFor = null;        // the handle namePeer was opened for
let nameTaken = false;         // someone else online already has this plain name
export const nameIsTaken = () => nameTaken;
// What friends type to find you: just your name (Name#1234 only if the name is taken).
export const findName = () => (nameTaken ? myHandle() : getProfile().name);
let starting = null;
let presence = 'offline';
let status = { where: 'hub', mode: null, room: null };
const listeners = { invite: [], request: [], accepted: [], change: [], presence: [], notes: [], mail: [], sent: [] };
const online = new Map();      // code -> { name, look, level, where, mode, room, at }
let refreshing = null;
let timer = null;

export function myCode() {
  const p = getProfile();
  if (!p.friendCode) {
    p.friendCode = Array.from({ length: 6 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
    save();
  }
  p.friends ??= [];
  return p.friendCode;
}
export const myHandle = () => `${getProfile().name}#${myTag()}`;

export const friends = () => getProfile().friends ?? [];
export const requests = () => getProfile().friendReqs ?? [];        // incoming, waiting for an answer
export const pendingOut = () => getProfile().friendOut ?? [];       // sent, not answered yet
export const recentPlayers = () => getProfile().recentPlayers ?? []; // people met in games
export const onlineInfo = (code) => online.get(code) ?? null;
export const onlineCount = () => friends().filter((f) => online.has(f.code)).length;
export const presenceState = () => presence;
export const myStatus = () => ({ ...status });
// 'me' | 'friend' | 'pending' (you asked) | 'incoming' (they asked) | 'none'
export function friendState(code) {
  if (!code) return 'none';
  if (code === myCode()) return 'me';
  if (friends().some((f) => f.code === code)) return 'friend';
  if (requests().some((f) => f.code === code)) return 'incoming';
  if (pendingOut().some((f) => f.code === code)) return 'pending';
  return 'none';
}
export function on(evt, fn) { listeners[evt]?.push(fn); return () => { const l = listeners[evt]; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }; }
const emit = (evt, ...a) => { for (const fn of [...listeners[evt]]) { try { fn(...a); } catch (e) { console.warn('[friends]', e); } } };
const setPresence = (s) => { if (s !== presence) { presence = s; emit('presence', s); } };

// Names and tags from other players: plain, short.
const cleanName = (s) => String(s ?? '').replace(/[\u0000-\u001f<>#]/g, '').trim().slice(0, 16);
const cleanTag = (s) => (/^\d{4}$/.test(String(s ?? '')) ? String(s) : '');
const validCode = (c) => typeof c === 'string' && /^[A-Z0-9]{6}$/.test(c);

// What friends see: { where: 'hub' | 'game', mode, room }.
export function setStatus(s) { status = { ...status, ...s }; }

export async function startPresence() {
  if (peer) return true;
  if (starting) return starting;
  setPresence('connecting');
  starting = (async () => {
    try {
      peer = await openPeer(presenceId(myCode()));
    } catch (e) {
      console.warn('[friends] presence unavailable', e?.type ?? e?.message ?? e);
      setPresence('offline');
      // The friend server or the network may come back; try again later.
      setTimeout(() => { starting = null; startPresence(); }, 30000);
      return false;
    }
    setPresence('online');
    peer.on('disconnected', () => setPresence('connecting'));
    peer.on('open', () => setPresence('online'));
    peer.on('connection', serve);
    openNamePeer();
    // A new name means a new handle: move the name peer with it.
    onProfileChange(() => { if (nameOpenFor && nameOpenFor !== myHandle()) openNamePeer(); });
    refresh();
    timer ??= setInterval(refresh, 20000);
    return true;
  })();
  return starting;
}

// The name peer only answers lookups and requests, so it can come and go.
// Friends find you by your plain name. If someone else online already has
// that name, you're reachable by Name#1234 instead (and told to rename).
async function openNamePeer() {
  const h = myHandle();
  try { namePeer?.destroy(); } catch { /* gone */ }
  namePeer = null;
  nameOpenFor = h;
  for (const key of [getProfile().name, h]) {
    try {
      const np = await openPeer(nameId(key));
      if (nameOpenFor !== h) { np.destroy(); return; }
      namePeer = np;
      np.on('connection', serve);
      const was = nameTaken;
      nameTaken = key === h;
      if (was !== nameTaken) emit('change');
      return;
    } catch (e) {
      if (e?.type !== 'unavailable-id') { console.warn('[friends] name peer unavailable', e?.type ?? e?.message ?? e); return; }
    }
  }
}

// Picking a new name: claim it right away. False when another player who
// is online right now already holds that name (their name peer answers).
// Offline (no connection to the matchmaking server) we can't check: true.
export async function claimName(name) {
  const clean = String(name ?? '').trim();
  if (!clean) return false;
  if (nameOpenFor && !nameTaken && getProfile().name.toLowerCase() === clean.toLowerCase()) return true;
  let np = null;
  try { np = await openPeer(nameId(clean)); }
  catch (e) { return e?.type === 'unavailable-id' ? false : true; }
  // Ours now: swap it in as the name peer.
  try { namePeer?.destroy(); } catch { /* gone */ }
  namePeer = np;
  np.on('connection', serve);
  nameOpenFor = `${clean}#${myTag()}`;
  const was = nameTaken;
  nameTaken = false;
  if (was) emit('change');
  return true;
}

// Messages from other players (on either peer).
function serve(conn) {
  conn.on('data', (m) => {
    const p = getProfile();
    const me = { name: p.name, tag: myTag(), code: myCode() };
    if (m?.t === 'ping') conn.send({ t: 'pong', name: p.name, tag: me.tag, look: p.look, level: p.level, friend: friendState(m.code) === 'friend', ...status });
    else if (m?.t === 'who') conn.send({ t: 'me', ...me });
    else if (m?.t === 'card') conn.send({ t: 'card', card: publicCard(me.code) });   // only what you chose to show
    else if (m?.t === 'req' && validCode(m.code)) {
      const st = friendState(m.code);
      if (st === 'friend' || st === 'pending') {
        // Already friends, or we asked them too: that's a yes from both sides.
        addFriend(m.code, m.name, m.tag);
        conn.send({ t: 'accepted', ...me });
      } else {
        if (st !== 'incoming') { (p.friendReqs ??= []).push({ code: m.code, name: cleanName(m.name) || 'Player', tag: cleanTag(m.tag), at: Date.now() }); p.friendReqs = p.friendReqs.slice(-30); save(); emit('request', m); emit('change'); }
        conn.send({ t: 'reqd', ...me });
      }
    } else if (m?.t === 'accept' && validCode(m.code)) {
      // Only counts if we really asked them.
      if (friendState(m.code) === 'pending') { addFriend(m.code, m.name, m.tag); emit('accepted', m); }
      conn.send({ t: 'ok' });
    } else if (m?.t === 'add' && validCode(m.code)) {
      // Older copies of the game add both ways at once; keep that working.
      addFriend(m.code, m.name);
      online.set(m.code, { name: m.name, where: 'hub', at: Date.now() });
      emit('request', m);
      conn.send({ t: 'added', name: p.name, code: myCode() });
      emit('change');
    } else if (m?.t === 'invite') {
      conn.send({ t: 'invited' });
      addNote({ kind: 'invite', from: cleanName(m.from), code: m.code, mode: m.mode, room: m.room, sent: Date.now() });
      emit('invite', m);
    } else if (m?.t === 'mailp' && typeof m.id === 'string' && m.n > 0 && m.n <= 1500) {
      // A sent game arrives in pieces (one network message can't hold a big world).
      const box = (conn._mail ??= new Map());
      const parts = box.get(m.id) ?? new Array(m.n);
      parts[m.i] = String(m.s ?? '');
      box.set(m.id, parts);
      if (parts.filter((x) => x != null).length === m.n) {
        box.delete(m.id);
        let mail = null;
        try { mail = JSON.parse(parts.join('')); } catch { /* broken */ }
        if (mail?.id === m.id) handleMail(mail).then(() => conn.send({ t: 'got', id: m.id }));
      }
    }
  });
}

function addFriend(code, name, tag) {
  const p = getProfile();
  p.friends ??= [];
  const f = p.friends.find((x) => x.code === code);
  if (f) { f.name = cleanName(name) || f.name; if (cleanTag(tag)) f.tag = cleanTag(tag); }
  else p.friends.push({ code, name: cleanName(name) || code, tag: cleanTag(tag), added: Date.now() });
  p.friendReqs = (p.friendReqs ?? []).filter((x) => x.code !== code);
  p.friendOut = (p.friendOut ?? []).filter((x) => x.code !== code);
  save();
  emit('change');
}

async function talkTo(id, msg, timeout = 6000) {
  if (!peer || peer.destroyed) return null;
  try {
    const link = await connect(peer, id, timeout);
    return await new Promise((res) => {
      const t = setTimeout(() => { link.close(); res(null); }, Math.max(4000, timeout - 2000));   // big sends (a whole game) need longer
      link.onData((d) => { clearTimeout(t); link.close(); res(d); });
      link.send(msg);
    });
  } catch {
    return null;
  }
}
const talk = (code, msg, timeout) => talkTo(presenceId(code), msg, timeout);

// Split "Name#1234" (spaces around # allowed). Returns { name, tag } or null.
export function parseHandle(s) {
  const m = String(s ?? '').trim().match(/^(.{1,16}?)\s*#\s*(\d{4})$/);
  return m ? { name: m[1].trim(), tag: m[2] } : null;
}

// People you played with whose name matches (for typing a name without its tag).
export function findRecent(q) {
  q = String(q ?? '').trim().toLowerCase();
  if (!q) return [];
  return recentPlayers().filter((r) => r.name.toLowerCase().includes(q) && r.code !== myCode()).slice(0, 8);
}

// Remember someone you were in a room with (from their profile card).
export function rememberPlayer(c) {
  if (!c?.code || !validCode(c.code) || c.code === myCode()) return;
  const p = getProfile();
  const list = (p.recentPlayers ??= []).filter((r) => r.code !== c.code);
  list.unshift({ code: c.code, name: cleanName(c.name) || 'Player', tag: cleanTag(c.tag), at: Date.now() });
  p.recentPlayers = list.slice(0, 40);
  save();
}

// Send a friend request. `who` is "Name#1234", an old 6-letter friend code,
// or { code, name, tag } (someone from a game or your recent list).
// Resolves { ok, name, pending } or { ok: false, why, matches? }.
export async function requestFriend(who) {
  if (!peer) await startPresence();
  if (!peer) return { ok: false, why: "Can't reach the friend server right now" };
  const p = getProfile();
  const mine = { t: 'req', code: myCode(), name: p.name, tag: myTag() };
  let target = typeof who === 'object' && who ? who : null;
  let reply = null;
  if (!target) {
    const s = String(who ?? '').trim();
    const h = parseHandle(s);
    const isCode = !h && /^[A-Za-z0-9]{6}$/.test(s) && /\d/.test(s) && s.toUpperCase() === s;
    if (!s) return { ok: false, why: 'Type a name' };
    if (h || !isCode) {
      const key = h ? `${h.name}#${h.tag}` : s;
      if (key.toLowerCase() === getProfile().name.toLowerCase() || key.toLowerCase() === myHandle().toLowerCase()) return { ok: false, why: "That's you!" };
      reply = await talkTo(nameId(key), mine);
      if (reply) target = { code: reply.code, name: reply.name, tag: reply.tag };
      else {
        const matches = h ? [] : findRecent(s);
        if (matches.length === 1) target = matches[0];
        else return { ok: false, why: matches.length ? 'Pick who you mean' : `Nobody online called ${key} right now. Check the spelling; they need the game open.`, matches };
      }
    } else target = { code: s.toUpperCase() };   // an old friend code still works
  }
  if (!validCode(target.code)) return { ok: false, why: 'That player can’t be added' };
  if (target.code === myCode()) return { ok: false, why: "That's you!" };
  if (friendState(target.code) === 'friend') return { ok: true, name: target.name, already: true };
  reply ??= await talk(target.code, mine);
  if (!reply) return { ok: false, why: `${target.name ?? 'They'} ${target.name ? 'is' : 'are'} not online right now. They need the game open.` };
  const name = cleanName(reply.name) || target.name || 'Player';
  if (reply.t === 'accepted' || reply.t === 'added') { addFriend(target.code, name, reply.tag ?? target.tag); return { ok: true, name }; }
  const out = (p.friendOut ??= []).filter((x) => x.code !== target.code);
  out.push({ code: target.code, name, tag: cleanTag(reply.tag ?? target.tag), at: Date.now() });
  p.friendOut = out.slice(-30);
  save();
  emit('change');
  return { ok: true, name, pending: true };
}

// Answer a request. Accepting tells them straight away if they're online
// (otherwise they find out on their next friend check).
export async function acceptRequest(code) {
  const r = requests().find((x) => x.code === code);
  if (!r) return false;
  addFriend(r.code, r.name, r.tag);
  const p = getProfile();
  talk(code, { t: 'accept', code: myCode(), name: p.name, tag: myTag() });
  return true;
}
export function declineRequest(code) {
  const p = getProfile();
  p.friendReqs = (p.friendReqs ?? []).filter((x) => x.code !== code);
  save();
  emit('change');
}
export function cancelRequest(code) {
  const p = getProfile();
  p.friendOut = (p.friendOut ?? []).filter((x) => x.code !== code);
  save();
  emit('change');
}

// Ask every friend what they're up to (runs every 20 seconds by itself).
// Requests you sent are checked too: a "friend: true" answer means accepted.
export function refresh() {
  if (refreshing) return refreshing;
  const mine = myCode();
  refreshing = Promise.all([
    ...friends().map(async (f) => {
      const r = await talk(f.code, { t: 'ping', code: mine }, 5000);
      if (r) {
        online.set(f.code, { ...r, at: Date.now() });
        const nm = cleanName(r.name), tg = cleanTag(r.tag);
        if ((nm && nm !== f.name) || (tg && tg !== f.tag)) { f.name = nm || f.name; f.tag = tg || f.tag; save(); }
      } else online.delete(f.code);
    }),
    ...pendingOut().map(async (f) => {
      const r = await talk(f.code, { t: 'ping', code: mine }, 5000);
      if (r?.friend) { addFriend(f.code, r.name, r.tag); emit('accepted', { code: f.code, name: r.name }); online.set(f.code, { ...r, at: Date.now() }); }
    }),
  ]).then(() => { emit('change'); flushOutbox(); }).finally(() => { refreshing = null; });
  return refreshing;
}

// A friend's public profile card (null when they're offline).
export async function fetchCard(code) {
  const r = await talk(code, { t: 'card' }, 5000);
  return r?.t === 'card' ? cleanCard(r.card) : null;
}

// Invite a friend into your room. Resolves true when they got it.
// ------------------------------------------------------------ mailbox
// Game data sits in its own small database (a world can be megabytes, too big
// for the profile in localStorage); notes and the outbox only keep the id.
let mdbP = null;
function mdb() {
  mdbP ??= new Promise((res, rej) => {
    const r = indexedDB.open('bp-mail', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('blobs', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => { mdbP = null; rej(r.error); };
  });
  return mdbP;
}
const blobTx = (mode, fn) => mdb().then((d) => new Promise((res) => { const t = d.transaction('blobs', mode); const q = fn(t.objectStore('blobs')); t.oncomplete = () => res(q?.result); t.onerror = () => res(null); })).catch(() => null);
export const mailData = async (id) => (await blobTx('readonly', (st) => st.get(id)))?.data ?? null;
const putData = (id, data) => blobTx('readwrite', (st) => st.put({ id, data }));
const dropData = (id) => blobTx('readwrite', (st) => st.delete(id));
async function handleMail(m) {
  if ((getProfile().inbox ?? []).some((x) => x.id === m.id)) return;
  const isGame = m.kind === 'game' && typeof m.data === 'string' && m.data.length < 8e6;
  if (isGame) await putData(m.id, m.data);
  addNote({ id: m.id, kind: isGame ? 'game' : 'msg', from: cleanName(m.from), tag: cleanTag(m.tag), title: String(m.title ?? '').slice(0, 60), text: String(m.text ?? '').slice(0, 300), hasData: isGame, sent: Number(m.sent) || Date.now() });
  emit('mail', m);
}
// Opens a link to a name and sends the mail in pieces; true once they confirm.
async function deliver(id, msg) {
  if (!peer || peer.destroyed) return false;
  let link;
  try { link = await connect(peer, id, 8000); } catch { return false; }
  const text = JSON.stringify(msg), CH = 7000, n = Math.max(1, Math.ceil(text.length / CH));   // under the 16 KB a JSON message may be
  return new Promise((res) => {
    const to = setTimeout(() => { link.close(); res(false); }, 15000 + n * 80);
    link.onData((d) => { if (d?.t === 'got' && d.id === msg.id) { clearTimeout(to); link.close(); res(true); } });
    for (let i = 0; i < n; i++) link.send({ t: 'mailp', id: msg.id, i, n, s: text.slice(i * CH, (i + 1) * CH) });
  });
}
// Sending something (a custom game for now) to any player name. There is no
// server to hold it, so it waits in this browser's outbox and is handed over
// the next time you are both online (tried every 20 s and right away).
// Received things land in the inbox, shown by the hub's notification bell.
export const inbox = () => getProfile().inbox ?? [];
export const outbox = () => getProfile().outbox ?? [];
export const unreadNotes = () => inbox().filter((x) => !x.read).length + requests().length;
function addNote(n) {
  const p = getProfile();
  const all = [{ id: n.id ?? `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, read: false, ...n }, ...(p.inbox ?? [])];
  for (const old of all.slice(50)) dropData(old.id);
  p.inbox = all.slice(0, 50);
  save();
  emit('notes');
}
export function markNotesRead() { const p = getProfile(); let ch = false; for (const n of p.inbox ?? []) if (!n.read) { n.read = true; ch = true; } if (ch) { save(); emit('notes'); } }
export function removeNote(id) { const p = getProfile(); p.inbox = (p.inbox ?? []).filter((x) => x.id !== id); save(); dropData(id); emit('notes'); }
export async function sendMail(to, { kind = 'game', title = '', text = '', data = null } = {}) {
  const who = String(to ?? '').trim();
  if (!who) return { ok: false, why: 'Type a player name' };
  if (who.toLowerCase() === getProfile().name.toLowerCase() || who.toLowerCase() === myHandle().toLowerCase()) return { ok: false, why: "That's you!" };
  // Is there such a player? Without a server we can only tell if they are
  // online right now, or if you know them (a friend, or someone you played with).
  if (!peer) await startPresence();
  const h = parseHandle(who);
  const ping = async () => { const r = await talkTo(nameId(h ? `${h.name}#${h.tag}` : who), { t: 'ping', code: myCode() }, 10000); return r?.t === 'pong'; };
  let online = await ping();
  if (!online) { await new Promise((r) => setTimeout(r, 1500)); online = await ping(); }   // their name link may be reconnecting
  const same = (x) => x && cleanName(x.name).toLowerCase() === (h ? h.name : who).toLowerCase() && (!h || String(x.tag ?? '') === String(h.tag));
  const known = friends().some(same) || recentPlayers().some(same);
  if (!online && !known) return { ok: false, why: `No player called ${who} is online, and they are not a friend or someone you played with. Check the spelling (add their #number if they have one).` };
  const id = `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  if (data) await putData(id, data);
  const p = getProfile();
  const all = [...(p.outbox ?? []), { id, to: who, kind, title, text, hasData: !!data, sent: Date.now() }];
  for (const old of all.slice(0, -20)) dropData(old.id);
  p.outbox = all.slice(-20);
  save();
  if (!online) { flushOutbox(); return { ok: true, now: false }; }
  await flushOutbox();
  return { ok: true, now: !outbox().some((x) => x.id === id) };
}
let flushing = null;
export function flushOutbox() {
  if (flushing || !outbox().length) return flushing;
  flushing = (async () => {
    if (!peer) await startPresence();
    const p = getProfile();
    for (const m of [...(p.outbox ?? [])]) {
      const h = parseHandle(m.to);
      const data = m.hasData ? await mailData(m.id) : null;
      const ok = await deliver(nameId(h ? `${h.name}#${h.tag}` : m.to), { id: m.id, kind: m.kind, title: m.title, text: m.text, data, sent: m.sent, from: p.name, tag: myTag() });
      if (ok) { p.outbox = (p.outbox ?? []).filter((x) => x.id !== m.id); save(); dropData(m.id); emit('sent', m); }
    }
    emit('notes');
  })().finally(() => { flushing = null; });
  return flushing;
}

export async function invite(code, mode, room) {
  const p = getProfile();
  const r = await talk(code, { t: 'invite', from: p.name, code: myCode(), mode, room }, 5000);
  return !!r;
}

export function removeFriend(code) {
  const p = getProfile();
  p.friends = (p.friends ?? []).filter((f) => f.code !== code);
  online.delete(code);
  save();
  emit('change');
}
