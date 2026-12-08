// Browse Rooms: asks every public quick-play slot of a mode for its state.
// Resolves [{ slot, players, max, state }] for rooms that answered.
import { PREFIX, connect, openPeer } from './transport.js';

const SLOTS = 8;
const slotId = (mode, i) => `${PREFIX}-q-${mode}-${i}`;

function ask(peer, id) {
  return connect(peer, id, 7000).then((link) => new Promise((res) => {
    const t = setTimeout(() => { link.close(); res(null); }, 3000);
    link.onData((m) => {
      if (m.t !== 'info') return;
      clearTimeout(t);
      link.close();
      res(m);
    });
    link.send({ t: 'probe' });
  })).catch(() => null);
}

export async function listRooms(mode) {
  const peer = await openPeer();
  try {
    const all = await Promise.all(Array.from({ length: SLOTS }, (_, i) => ask(peer, slotId(mode, i))));
    return all.map((info, slot) => (info ? { slot, players: info.players, max: info.max, state: info.state } : null)).filter(Boolean);
  } finally {
    setTimeout(() => peer.destroy(), 500);
  }
}
