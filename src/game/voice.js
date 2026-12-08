// Voice chat for online games. Every human actor's id is "p-<peer id>", so
// players call each other straight over PeerJS (WebRTC audio, no server):
//  - G turns your microphone on / off. While it's on you call every other
//    player in the room; they answer without sending audio back (their own
//    mic makes its own calls to you).
//  - Proximity: voices fade with distance (full volume within 8 blocks,
//    silent past 32), so nearby players hear each other like in real life.
//  - Shift+G mutes / unmutes everyone else for you.
//  - The HUD shows who is talking.
// Offline games (no peer) have no voice chat.

import { getProfile, save as saveProfile } from '../profile.js';

const NEAR = 8, FAR = 32;

export function installVoice(g) {
  const peer = g.net?.peer;
  if (!peer || !navigator.mediaDevices?.getUserMedia) return null;
  const V = {
    mic: null,                 // MediaStream while the mic is on
    out: new Map(),            // peerId -> outgoing call
    inc: new Map(),            // peerId -> { call, el, src, gain, an, buf, talking }
    deafened: false,
    busy: false,
    ctx: null,
    meTalking: false,
    myAn: null,
  };
  g.voice = V;
  const myPeer = peer.id;
  const audioCtx = () => {
    if (!V.ctx) V.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (V.ctx.state === 'suspended') V.ctx.resume().catch(() => {});
    return V.ctx;
  };
  const humans = () => [...g.actors.values()].filter((a) => a.human && typeof a.id === 'string' && a.id.startsWith('p-') && a.id.slice(2) !== myPeer);

  // ---- hearing others
  const onCall = (call) => {
    if (!call.metadata?.voice) return;           // not ours
    if (V.deafened) { try { call.close(); } catch { /* gone */ } return; }
    call.answer();
    call.on('stream', (s) => attach(call, s));
    call.on('close', () => detach(call.peer, call));
    call.on('error', () => detach(call.peer, call));
  };
  peer.on('call', onCall);

  function attach(call, stream) {
    detach(call.peer);
    const ctx = audioCtx();
    // Chrome only plays a remote WebRTC track through Web Audio when it is
    // also attached to a media element, so keep a muted one alive.
    const el = new Audio();
    el.muted = true;
    el.srcObject = stream;
    el.play().catch(() => {});
    const src = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const an = ctx.createAnalyser();
    an.fftSize = 512;
    src.connect(an);
    src.connect(gain).connect(ctx.destination);
    V.inc.set(call.peer, { call, el, src, gain, an, buf: new Uint8Array(an.fftSize), talking: 0 });
  }
  function detach(pid, onlyCall) {
    const r = V.inc.get(pid);
    if (!r || (onlyCall && r.call !== onlyCall)) return;
    V.inc.delete(pid);
    try { r.src.disconnect(); r.gain.disconnect(); } catch { /* gone */ }
    try { r.el.srcObject = null; } catch { /* gone */ }
    try { r.call.close(); } catch { /* gone */ }
  }

  // ---- talking
  async function micOn() {
    if (V.mic || V.busy) return;
    V.busy = true;
    try {
      V.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const ctx = audioCtx();
      V.myAn = ctx.createAnalyser();
      V.myAn.fftSize = 512;
      ctx.createMediaStreamSource(V.mic).connect(V.myAn);
      g.action?.(g.me, 'Mic on · nearby players can hear you · G to turn off', 2.2);
      sync();
    } catch (e) {
      console.warn('[voice] mic', e);
      g.action?.(g.me, "Couldn't use the microphone. Allow it in the browser's address bar, then press G again.", 3.5);
    } finally {
      V.busy = false;
      g.ingame?.updateDock?.();
    }
  }
  function micOff() {
    for (const c of V.out.values()) { try { c.close(); } catch { /* gone */ } }
    V.out.clear();
    V.mic?.getTracks().forEach((t) => t.stop());
    V.mic = null;
    V.myAn = null;
    V.meTalking = false;
    g.action?.(g.me, 'Mic off', 1.2);
    g.ingame?.updateDock?.();
  }
  // Call everyone in the room who we aren't calling yet; drop calls to people who left.
  function sync() {
    if (!V.mic) return;
    const want = new Set(humans().map((a) => a.id.slice(2)));
    for (const [pid, c] of V.out) if (!want.has(pid) || !c.open && c._dead) { try { c.close(); } catch { /* gone */ } V.out.delete(pid); }
    for (const pid of want) {
      if (V.out.has(pid)) continue;
      try {
        const c = peer.call(pid, V.mic, { metadata: { voice: 1 } });
        if (!c) continue;
        V.out.set(pid, c);
        const drop = () => { c._dead = true; if (V.out.get(pid) === c) V.out.delete(pid); };
        c.on('close', drop);
        c.on('error', drop);
      } catch (e) { console.warn('[voice] call', e); }
    }
  }

  V.toggleMic = () => (V.mic ? micOff() : micOn());
  V.toggleDeaf = () => {
    V.deafened = !V.deafened;
    if (V.deafened) for (const pid of [...V.inc.keys()]) detach(pid);
    g.action?.(g.me, V.deafened ? 'Voices muted · Shift+G to hear players again' : 'You can hear players again', 2);
    g.ingame?.updateDock?.();
  };
  V.live = () => !!V.mic;
  // After a host switch: hang up on the old host and call whoever is missing.
  V.resync = () => {
    const here = new Set(humans().map((a) => a.id.slice(2)));
    for (const pid of [...V.inc.keys()]) if (!here.has(pid)) detach(pid);
    sync();
  };

  const level = (an, buf) => { an.getByteTimeDomainData(buf); let s = 0; for (let i = 0; i < buf.length; i += 4) { const v = buf[i] - 128; s += v * v; } return Math.sqrt(s / (buf.length / 4)); };
  const myBuf = new Uint8Array(512);

  // Each frame: volume by distance, and who is talking.
  let syncT = 0, hudKey = '';
  g.frameHooks.push((dt) => {
    if (g.disposed) return;
    syncT += dt;
    if (syncT > 2) { syncT = 0; sync(); }
    const me = g.me?.body?.pos;
    const talking = [];
    for (const [pid, r] of V.inc) {
      const a = g.actors.get(`p-${pid}`);
      let vol = 0;
      if (a?.body && me) {
        const d = Math.hypot(a.body.pos.x - me.x, a.body.pos.y - me.y, a.body.pos.z - me.z);
        vol = d <= NEAR ? 1 : Math.max(0, 1 - (d - NEAR) / (FAR - NEAR));
      }
      r.gain.gain.value += (vol - r.gain.gain.value) * Math.min(1, dt * 8);
      r.talking = level(r.an, r.buf) > 6 ? 0.35 : Math.max(0, r.talking - dt);
      if (r.talking > 0 && vol > 0.02 && a) talking.push(a.name);
    }
    if (V.myAn) V.meTalking = level(V.myAn, myBuf) > 6;
    // Talking list on the HUD
    const key = `${V.meTalking ? 1 : 0}|${talking.join(',')}`;
    if (key !== hudKey) {
      hudKey = key;
      let el = document.getElementById('vc-talk');
      if (!el) { el = document.createElement('div'); el.id = 'vc-talk'; (g.hud?.root ?? document.body).appendChild(el); }
      const names = [...(V.meTalking ? ['You'] : []), ...talking];
      el.innerHTML = names.map((n) => `<span><i></i>${String(n).replace(/[<>&]/g, '')}</span>`).join('');
    }
  });

  // As soon as you're in an online room (even an empty one), ask once whether
  // to join voice chat. "Remember" skips the question next time (yes or no).
  const askT = setTimeout(() => { if (!g.disposed) askToJoin(); }, 1200);
  function askToJoin() {
    const st = getProfile().settings;
    if (st.voiceAuto === 'yes') { micOn(); return; }
    if (st.voiceAuto === 'no' || document.getElementById('vc-ask')) return;
    const el = document.createElement('div');
    el.id = 'vc-ask';
    el.className = 'modal';
    el.style.zIndex = '60';
    el.innerHTML = `<div class="modal-card panel vc-ask">
      <div class="panel-title">Join voice chat?</div>
      <p class="modal-small">Talk to players near you with your microphone. Voices get quieter the further away people are. <b>G</b> turns your mic on or off, <b>Shift+G</b> mutes everyone else.</p>
      <div class="fs-ask-btns"><button class="btn btn-green" data-vc="1">JOIN VOICE</button><button class="btn btn-blue" data-vc="0">NOT NOW</button></div>
      <label class="fs-ask-never"><input type="checkbox" data-vcremember> Remember my choice</label>
    </div>`;
    document.exitPointerLock?.();
    el.addEventListener('mousedown', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-vc]');
      if (!b) return;
      const yes = b.dataset.vc === '1';
      if (el.querySelector('[data-vcremember]')?.checked) { getProfile().settings.voiceAuto = yes ? 'yes' : 'no'; saveProfile(); }
      el.remove();
      if (yes) { audioCtx(); micOn(); }
    });
    document.body.appendChild(el);
  }

  V.dispose = () => {
    clearTimeout(askT);
    document.getElementById('vc-ask')?.remove();
    try { micOff(); } catch { /* gone */ }
    for (const pid of [...V.inc.keys()]) detach(pid);
    try { peer.off('call', onCall); } catch { /* gone */ }
    try { V.ctx?.close(); } catch { /* gone */ }
    document.getElementById('vc-talk')?.remove();
  };
  return V;
}
