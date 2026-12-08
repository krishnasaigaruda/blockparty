// Thin wrapper around PeerJS. The free PeerJS cloud server is only used to
// find each other; game traffic then goes browser-to-browser over WebRTC.
import { Peer } from 'peerjs';

export const PREFIX = 'bpfun1';

// Relay (TURN) servers, for players whose networks block a direct connection.
// That happens between two home networks, and even on the SAME Wi-Fi when the
// router keeps devices apart ("client isolation", common on guest, school and
// mesh Wi-Fi) or Windows Firewall blocks Chrome. Without a relay those players
// can't play together at all.
//
// Not in use: no TURN relay is set up, so players whose networks block
// direct connections can't join. For later, optional: Cloudflare TURN (1,000 GB a month free, needs a card).
// It hands out logins that expire, so a tiny Worker (tools/relay-worker/
// worker.js) would keep its secret token; its address would go in RELAY_URL.
// Empty = not used.
const RELAY_URL = '';

// Your own TURN server, the easy way: paste the "turn:" / "turns:" lines from
// your TURN provider's dashboard here (urls + username + credential). These
// end up public in the game files, so use a TURN-only login with a monthly
// usage limit set in the provider's dashboard, never an account API key.
// Example shape:
//   { urls: 'turn:global.relay.example.com:80', username: 'abc', credential: 'xyz' },
//   { urls: 'turns:global.relay.example.com:443?transport=tcp', username: 'abc', credential: 'xyz' },
const TURN_SERVERS = [];   // none: TURN relays are switched off (direct connections only)

const STUN = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

// Relay servers from the Worker, fetched once and reused while still fresh.
let relay = { servers: [], until: 0 };
let relayAsk = null;
async function relayServers() {
  if (!RELAY_URL) return [];
  if (relay.servers.length && Date.now() < relay.until) return relay.servers;
  relayAsk ??= (async () => {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 4000);
      const r = await fetch(RELAY_URL, { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(t);
      if (!r.ok) throw new Error(`relay ${r.status}`);
      const { iceServers, ttl } = await r.json();
      // Fetch a fresh one once half its life is gone, so it never runs out mid-game.
      relay = { servers: [].concat(iceServers).filter((s) => [].concat(s.urls).some((u) => /^turns?:/.test(u))), until: Date.now() + (ttl ?? 3600) * 500 };
    } catch (e) {
      console.warn('No relay server:', e?.message ?? e);
    } finally {
      relayAsk = null;
    }
    return relay.servers;
  })();
  return relayAsk;
}

// True once a relay is known to be available (used to explain failed connections).
export const hasRelay = () => TURN_SERVERS.length > 0 || relay.servers.length > 0;

// Opens a peer with the given id (or a random one). Rejects with the PeerJS
// error type, e.g. 'unavailable-id' when someone already holds that id.
export async function openPeer(id) {
  const config = { iceServers: [...STUN, ...TURN_SERVERS, ...(await relayServers())] };
  return new Promise((resolve, reject) => {
    const peer = id ? new Peer(id, { config, debug: 1 }) : new Peer({ config, debug: 1 });
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; peer.destroy(); reject(new Error('timeout')); } }, 12000);
    peer.on('open', () => { if (!done) { done = true; clearTimeout(timer); resolve(peer); } });
    // Stay findable: if the line to the PeerJS server drops (a Wi-Fi blip, a
    // sleeping laptop, a background tab), reconnect so the room code keeps
    // working. Games already running don't need it.
    peer.on('disconnected', () => {
      setTimeout(() => { if (done && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000);
    });
    peer.on('error', (err) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      peer.destroy();
      reject(Object.assign(new Error(err.type || err.message), { type: err.type }));
    });
  });
}

// A second channel on the same connection for positions, sent like UDP:
// unordered and never resent. On the main (reliable, ordered) channel one lost
// packet holds up everything behind it until it's resent, which is what made
// other players freeze for a moment on patchy Wi-Fi. Both sides create it
// with the same id, so it needs no extra handshake.
const FAST = { negotiated: true, id: 42, ordered: false, maxRetransmits: 0 };
const FAST_BACKLOG = 64 * 1024;      // skip an update rather than queue behind a slow link
const RELIABLE_BACKLOG = 256 * 1024;
const JSON_LIMIT = 16000;            // PeerJS refuses bigger JSON messages
const ENC = new TextEncoder();

// A message pipe to one other player (JSON messages).
export class Link {
  constructor(conn) {
    this.conn = conn;
    this.id = conn.peer;
    this.handlers = [];
    this.closeHandlers = [];
    this.ping = null;      // round trip in ms, from the browser's connection stats
    this.relay = false;    // true when the traffic goes through the TURN relay
    this.closeReason = '';  // why the link went down, for the "left the game" message
    conn.on('data', (d) => this.deliver(d));
    conn.on('close', () => this.closed());
    conn.on('error', (err) => {
      // An over-size message is dropped by PeerJS, not a broken link (send() splits big ones anyway).
      if (err?.type === 'message-too-big') { console.warn('[net] message too big, dropped'); return; }
      this.closeReason ||= `error: ${err?.type || err?.message || 'unknown'}`; this.closed();
    });
    this.parts = new Map();   // id -> { n, got, list }: big messages arriving in pieces (see send)
    // A player whose tab crashed or lost the network never says goodbye: the
    // browser only notices the connection has gone quiet. Treat 8 seconds of
    // that as gone, instead of keeping a ghost player around for ~30.
    const pc = conn.peerConnection;
    pc?.addEventListener('iceconnectionstatechange', () => {
      const st = pc.iceConnectionState;
      clearTimeout(this.dropTimer);
      const drop = () => { this.closeReason ||= 'the network connection dropped'; this.close(); };
      if (st === 'failed') drop();
      else if (st === 'disconnected') this.dropTimer = setTimeout(drop, 8000);
    });
    this.fast = null;
    this.fastOk = false;
    if (conn.open) this.openFast();
    else conn.on('open', () => this.openFast());
    this.statsTimer = setInterval(() => this.readStats(), 2000);
    this.readStats();
  }

  deliver(d) {
    // A big message sent in pieces: collect them and deliver the whole thing once.
    if (d?.t === '_pc') {
      let p = this.parts.get(d.id);
      if (!p) {
        if (!(d.n > 0 && d.n <= 5000)) return;          // at most ~15 MB in one message
        if (this.parts.size > 32) this.parts.clear();    // never let half-sent messages pile up
        this.parts.set(d.id, (p = { n: d.n, got: 0, list: [] }));
      }
      if (p.list[d.i] == null) { p.list[d.i] = String(d.s); p.got++; }
      if (p.got < p.n) return;
      this.parts.delete(d.id);
      try { d = JSON.parse(p.list.join('')); } catch { return; }
    }
    for (const h of this.handlers) h(d);
  }

  // The fast channel is only trusted once something arrives on it, so an
  // older copy of the game on the other end still gets everything.
  openFast() {
    if (this.fast || this.isClosed) return;
    try {
      const ch = this.conn.peerConnection?.createDataChannel('fast', FAST);
      if (!ch) return;
      ch.onopen = () => this.sendRaw(ch, '{"t":"fp"}');
      ch.onmessage = (e) => {
        this.fastOk = true;
        let d;
        try { d = JSON.parse(e.data); } catch { return; }
        if (d && d.t !== 'fp') this.deliver(d);
      };
      this.fast = ch;
    } catch { this.fast = null; }
  }

  sendRaw(ch, text) { try { ch.send(text); } catch { /* channel closing */ } }

  // For positions and snapshots: a newer one always follows, so it's fine to
  // drop one when the link is backed up.
  sendFast(msg) {
    if (this.isClosed) return;
    const ch = this.fast;
    if (ch?.readyState === 'open') {
      if (ch.bufferedAmount > FAST_BACKLOG) return;
      if (this.fastOk) { this.sendRaw(ch, JSON.stringify(msg)); return; }
      this.sendRaw(ch, '{"t":"fp"}');   // let the other side know we have it
    }
    if ((this.conn.dataChannel?.bufferedAmount ?? 0) > RELIABLE_BACKLOG) return;
    const text = JSON.stringify(msg);
    if (text.length < JSON_LIMIT) this.send(msg);
  }

  // Ping and route of the connection actually in use.
  async readStats() {
    const pc = this.conn.peerConnection;
    if (!pc?.getStats || this.isClosed) return;
    try {
      const stats = await pc.getStats();
      let pair = null;
      stats.forEach((r) => { if (r.type === 'transport' && r.selectedCandidatePairId) pair = stats.get(r.selectedCandidatePairId); });
      if (!pair) stats.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') pair = r; });
      if (!pair) return;
      if (pair.currentRoundTripTime != null) this.ping = Math.round(pair.currentRoundTripTime * 1000);
      const local = stats.get(pair.localCandidateId), remote = stats.get(pair.remoteCandidateId);
      this.relay = local?.candidateType === 'relay' || remote?.candidateType === 'relay';
    } catch { /* stats unavailable */ }
  }
  closed() {
    if (this.isClosed) return;
    this.isClosed = true;
    clearInterval(this.statsTimer);
    clearTimeout(this.dropTimer);
    for (const h of this.closeHandlers) h();
  }
  onData(h) { this.handlers.push(h); }
  onClose(h) { this.closeHandlers.push(h); }
  send(msg) {
    if (this.isClosed || !this.conn.open) return;
    try {
      // PeerJS drops JSON messages of 16300+ bytes (and used to close the link
      // over it). Big ones (a saved world for a late joiner, a full chest list)
      // go as numbered pieces on the same ordered channel; deliver() joins them.
      const text = JSON.stringify(msg);
      if (text.length < 4000 || ENC.encode(text).length < JSON_LIMIT) { this.conn.send(msg); return; }
      const id = (this.partSeq = (this.partSeq ?? 0) + 1), step = 3000;
      const n = Math.ceil(text.length / step);
      for (let i = 0; i < n; i++) this.conn.send({ t: '_pc', id, i, n, s: text.slice(i * step, (i + 1) * step) });
    } catch { /* channel closing */ }
  }
  close() { try { this.conn.close(); } catch { /* already gone */ } this.closed(); }
}

const ROUTE = { host: 'local network', srflx: 'internet address', prflx: 'internet address', relay: 'relay' };

// Connect to a peer id; resolves with a Link once the channel is open. On
// failure the error carries .info: how far the connection got.
export function connect(peer, id, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const conn = peer.connect(id, { reliable: true, serialization: 'json' });
    const pc = conn.peerConnection;
    const info = { steps: [], mine: new Set(), theirs: new Set(), answered: false };
    pc?.addEventListener('icecandidate', (e) => { if (e.candidate?.type) info.mine.add(ROUTE[e.candidate.type] ?? e.candidate.type); });
    pc?.addEventListener('iceconnectionstatechange', () => info.steps.push(pc.iceConnectionState));
    let done = false;
    const fail = async (why) => {
      if (done) return;
      done = true;
      peer.off('error', onErr);
      info.answered = !!pc?.remoteDescription;
      try {
        (await pc.getStats()).forEach((r) => { if (r.type === 'remote-candidate') info.theirs.add(ROUTE[r.candidateType] ?? r.candidateType); });
      } catch { /* no stats */ }
      try { conn.close(); } catch { /* ignore */ }
      reject(Object.assign(new Error(why), { info }));
    };
    const onErr = (err) => { if (err.type === 'peer-unavailable' && String(err.message).includes(id)) fail('unavailable'); };
    peer.on('error', onErr);
    setTimeout(() => fail('timeout'), timeout);
    conn.on('open', () => {
      if (done) return;
      done = true;
      peer.off('error', onErr);
      resolve(new Link(conn));
    });
  });
}

// Browsers throttle timers in background tabs; a worker's timer keeps
// ticking, so the host can keep simulating while its tab is hidden.
export function backgroundTicker(ms, fn) {
  const src = `setInterval(() => postMessage(0), ${ms});`;
  const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })));
  worker.onmessage = fn;
  return () => worker.terminate();
}
