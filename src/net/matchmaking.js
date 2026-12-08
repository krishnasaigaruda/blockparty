// Finding games without a backend.
// Private rooms: the host takes the peer id "<prefix>-p-<CODE>".
// Quick Play: hosts take one of a few well-known slot ids per mode; joiners
// ask every slot for its state and pick the fullest room that's still open.
import { PREFIX, connect, hasRelay, openPeer } from './transport.js';

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const SLOTS = 8;

export const roomCode = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
const privateId = (code) => `${PREFIX}-p-${code}`;
const slotId = (mode, i) => `${PREFIX}-q-${mode}-${i}`;

export async function hostPrivate() {
  for (let i = 0; i < 5; i++) {
    const code = roomCode();
    try {
      return { peer: await openPeer(privateId(code)), code };
    } catch (e) {
      if (e.type !== 'unavailable-id') throw e;
    }
  }
  throw new Error('Could not create a room, try again.');
}

export async function joinPrivate(code) {
  const peer = await openPeer();
  try {
    const link = await connect(peer, privateId(code.toUpperCase()));
    return { peer, link };
  } catch (e) {
    peer.destroy();
    if (e.message === 'unavailable') throw new Error(`No room with code ${code}. Check the code, or the host may have left.`);
    if (e.message === 'timeout') throw Object.assign(new Error(`Found room ${code}, but couldn’t connect to the host.\n${describeFailure(e.info).join('\n')}`), { blocked: true });
    throw new Error(e.message);
  }
}

// Why a connection to a host failed, in plain words, then the technical
// details (how far it got and which routes each side offered).
export function describeFailure(i = {}) {
  const list = (set) => [...(set ?? [])].join(', ') || 'nothing';
  const steps = i.steps ?? [];
  let why;
  if (!i.answered) why = 'The host never replied. Their game may have just closed.';
  else if (!steps.length) why = 'The host replied, but the connection never started.';
  else if (steps.includes('no reply')) why = 'Connected, but the host’s game didn’t answer. It may have been busy loading; try again.';
  else why = 'Both computers found each other, but the network blocked the connection between them. '
    + 'On the same Wi-Fi this usually means the router keeps devices apart ("client isolation" / "AP isolation", common on guest and mesh Wi-Fi) '
    + 'or Windows Firewall is blocking Chrome (set the Wi-Fi to Private in Windows network settings).'
    + (hasRelay() ? ' Even the relay server couldn’t get through.' : ' A relay server would get around it, but none is set up.');
  return [why, `Details: host answered ${i.answered ? 'yes' : 'no'} · steps: ${steps.join(' → ') || 'none'} · this computer offered: ${list(i.mine)} · host offered: ${list(i.theirs)}`];
}

// Ask a host for its state: resolves { link, info }, { failed: true } when a
// room is there but we couldn't connect to it, or null when there's no room.
function probe(peer, id) {
  return connect(peer, id, 8000).then((link) => new Promise((resolve) => {
    const t = setTimeout(() => { link.close(); resolve({ failed: true, why: { answered: true, steps: ['connected', 'no reply'] } }); }, 3000);
    link.onData((m) => {
      if (m.t !== 'info') return;
      clearTimeout(t);
      resolve({ link, info: m });
    });
    link.send({ t: 'probe' });
  })).catch((e) => (e.message === 'unavailable' ? null : { failed: true, why: e.info }));
}

const isOpen = (f) => f?.info && (f.info.state === 'waiting' || f.info.state === 'countdown') && f.info.players < f.info.max;

// Returns { role: 'client', peer, link } or { role: 'host', peer, slot, unreachable, why }
// (unreachable: rooms that exist but we couldn't connect to; why: what happened).
// onBlocked (optional): called when rooms exist but none could be reached;
// resolve true to look again (e.g. after unlocking the local network).
export async function quickPlay(mode, onStatus, { onBlocked } = {}) {
  onStatus?.('Looking for a game…');
  const peer = await openPeer();
  const all = await Promise.all(Array.from({ length: SLOTS }, (_, i) => probe(peer, slotId(mode, i))));
  const found = all.filter((f) => f?.link);
  const failed = all.filter((f) => f?.failed);
  const unreachable = failed.length;
  const open = found.filter(isOpen);
  open.sort((a, b) => b.info.players - a.info.players);
  for (const f of found) if (f !== open[0]) f.link.close();
  if (open[0]) return { role: 'client', peer, link: open[0].link };

  peer.destroy();
  // "no reply" just means a room was still starting up; only real connection
  // failures are worth asking about.
  if (onBlocked && failed.some((f) => !f.why?.steps?.includes('no reply')) && await onBlocked()) {
    onStatus?.('Looking for a game…');
    return quickPlay(mode, onStatus);
  }
  onStatus?.(unreachable ? 'Found a game but couldn’t connect to it. Starting a new one…' : 'No open games. Starting a new one…');
  for (let i = 0; i < SLOTS; i++) {
    try {
      return { role: 'host', peer: await openPeer(slotId(mode, i)), slot: i, unreachable, why: failed[0]?.why };
    } catch (e) {
      if (e.type !== 'unavailable-id') throw e;
    }
  }
  throw new Error('All public rooms are busy. Try a private room!');
}

// Two players pressing PLAY at the same moment both find nothing and both
// start a room. A host still alone in its room asks the rooms in lower slots
// (using its own peer) whether one is open; returns that slot or -1. Rooms
// only ever move down, and slot 0 never moves, so two rooms can't swap.
export async function findRoomBelow(peer, mode, below) {
  const all = await Promise.all(Array.from({ length: below }, (_, i) => probe(peer, slotId(mode, i))));
  let best = -1;
  all.forEach((f, i) => {
    if (!isOpen(f)) return;
    if (best < 0 || f.info.players > all[best].info.players) best = i;
  });
  for (const f of all) f?.link?.close();
  return best;
}

// Join the room in a Quick Play slot with a fresh peer: { peer, link }.
export async function joinSlot(mode, slot) {
  const peer = await openPeer();
  try {
    return { peer, link: await connect(peer, slotId(mode, slot)) };
  } catch (e) {
    peer.destroy();
    if (e.message === 'unavailable') throw new Error('That room just closed. Pick another one or press Play.');
    if (e.message === 'timeout') throw Object.assign(new Error(`Found the room, but couldn’t connect to the host.\n${describeFailure(e.info).join('\n')}`), { blocked: true });
    throw e;
  }
}

// Every public (Quick Play) room for a mode, for the room browser. `mode` is
// the same key quickPlay takes. Resolves
//   [{ slot, players, max, state, open }]
// state: 'waiting' | 'countdown' | 'in-game' (whatever the host reports), or
// 'unreachable' for a room that exists but didn't let us connect.
// Open rooms come first, fullest first.
export async function listRooms(mode) {
  const peer = await openPeer();
  try {
    const all = await Promise.all(Array.from({ length: SLOTS }, (_, i) => probe(peer, slotId(mode, i))));
    const rooms = [];
    all.forEach((f, slot) => {
      if (f?.link) {
        rooms.push({ slot, players: f.info.players ?? 0, max: f.info.max ?? 0, state: f.info.state ?? 'waiting', open: isOpen(f) });
        f.link.close();
      } else if (f?.failed) rooms.push({ slot, players: null, max: null, state: 'unreachable', open: false });
    });
    const rank = (r) => (r.open ? 0 : r.state === 'unreachable' ? 2 : 1);
    rooms.sort((a, b) => rank(a) - rank(b) || (b.players ?? 0) - (a.players ?? 0) || a.slot - b.slot);
    return rooms;
  } finally {
    peer.destroy();
  }
}

// Chrome hides a computer's local network address from websites (it shows a
// made-up name instead) unless the site may use the microphone. On some Wi-Fi,
// mesh systems especially, that made-up name doesn't work between computers,
// so two players on the same Wi-Fi can't connect until one of them allows it.
export async function localNetworkUnlocked() {
  try { return (await navigator.permissions.query({ name: 'microphone' })).state === 'granted'; } catch { return false; }
}

// Ask for the microphone once and turn it straight off again: only the
// permission matters. Resolves false if the player said no.
export async function unlockLocalNetwork() {
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    s.getTracks().forEach((t) => t.stop());
    return true;
  } catch {
    return false;
  }
}

// How many people are in public (Quick Play) rooms, per room key, for the
// "N playing" labels in the hub. Hosts fill slots from 0 up and rooms only
// move down, so we stop after two empty slots in a row. Private rooms aren't
// counted (nobody can see them). Resolves { key: players }.
export async function countPlaying(keys) {
  const peer = await openPeer();
  const out = {};
  try {
    const one = async (key) => {
      let n = 0, miss = 0;
      for (let i = 0; i < SLOTS && miss < 2; i++) {
        const f = await probe(peer, slotId(`bp-${key}`, i));
        if (f?.link) { n += f.info.players ?? 0; f.link.close(); miss = 0; } else if (f?.failed) miss = 0; else miss++;
      }
      out[key] = n;
    };
    const queue = [...keys];
    await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) await one(queue.shift()); }));
    return out;
  } finally {
    setTimeout(() => peer.destroy(), 300);
  }
}
