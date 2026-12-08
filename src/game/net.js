// Network plumbing for BlockParty games. The host's browser runs the real
// game; clients connect over PeerJS (WebRTC). Quick Play uses well-known
// slot ids per mode; private rooms use a 5-letter code.
import { connect, openPeer, backgroundTicker } from '../net/transport.js';
import { quickPlay, hostPrivate, joinPrivate, joinSlot } from '../net/matchmaking.js';

export { backgroundTicker };

// Opens the right kind of session. Returns:
//  { role: 'offline' } | { role: 'host', peer, code?, slot? } | { role: 'client', peer, link }
export async function openSession(modeId, net, code, onStatus, slot = 0) {
  if (net === 'offline' || !net) return { role: 'offline' };
  try {
    if (net === 'quick') return await quickPlay(`bp-${modeId}`, onStatus);
    if (net === 'host') { const r = await hostPrivate(); return { role: 'host', ...r }; }
    if (net === 'join') { onStatus?.(`Joining room ${code}…`); const r = await joinPrivate(code); return { role: 'client', ...r }; }
    if (net === 'slot') { onStatus?.('Joining room…'); const r = await joinSlot(`bp-${modeId}`, slot); return { role: 'client', ...r }; }
  } catch (e) {
    console.warn('Online failed, playing offline:', e);
    onStatus?.(`Couldn't go online (${e.message?.split('\n')[0] ?? e}). Playing with bots.`);
    return { role: 'offline', error: e.message };
  }
  return { role: 'offline' };
}

// Host side: accepts connections, answers probes, routes messages.
export class HostNet {
  constructor(peer, handlers) {
    this.peer = peer;
    this.links = new Map();     // peerId -> Link
    this.h = handlers;          // { info(), join(link, hello), message(link, m), leave(link) }
    peer.on('connection', (conn) => {
      import('../net/transport.js').then(({ Link }) => {
        const wait = () => {
          const link = new Link(conn);
          link.onData((m) => this.onData(link, m));
          link.onClose(() => { if (this.links.get(link.id) === link) { this.links.delete(link.id); this.h.leave(link); } });
        };
        if (conn.open) wait(); else conn.on('open', wait);
      });
    });
  }

  onData(link, m) {
    if (m.t === 'probe') { link.send(this.h.info()); return; }
    if (m.t === 'hello') {
      // Listed before join runs, so what the mode sends while they join (their
      // team, kit, spawn teleport) reaches them; taken off again if refused.
      this.links.set(link.id, link);
      const ok = this.h.join(link, m);
      if (!ok) { this.links.delete(link.id); setTimeout(() => link.close(), 500); }
      return;
    }
    if (this.links.has(link.id)) this.h.message(link, m);
  }

  send(peerId, msg) { this.links.get(peerId)?.send(msg); }
  sendFast(peerId, msg) { this.links.get(peerId)?.sendFast(msg); }
  broadcast(msg, except = null) { for (const [id, l] of this.links) if (id !== except) l.send(msg); }
  broadcastFast(msg) { for (const l of this.links.values()) l.sendFast(msg); }
  get count() { return this.links.size; }
  close() { for (const l of this.links.values()) l.close(); this.peer.destroy(); }
}

export class ClientNet {
  constructor(peer, link, handlers) {
    this.peer = peer;
    this.link = link;
    link.onData((m) => handlers.message(m));
    link.onClose(() => handlers.closed(link.closeReason));
  }
  send(m) { this.link.send(m); }
  sendFast(m) { this.link.sendFast(m); }
  close() { this.link.close(); this.peer.destroy(); }
}

export { connect, openPeer };
