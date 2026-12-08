// Friends drawer (right side of the hub): your name tag (Name#1234), add
// people by name (with their number, or pick from people you played with),
// friend requests to accept or decline, friends with online status and what
// they're playing, Join / Invite / view their profile.
// Also the invite notifications, which live on <body> so they show up in a
// game too.
import { play } from '../engine/audio.js';
import { faceIcon } from '../engine/render/models.js';
import { MODES, modeById } from '../modes/catalog.js';
import * as F from '../net/friends.js';
import { HUB_ICON as I } from './hubicons.js';
import { ICON } from '../ui/icons.js';
import { cardHTML } from './profileui.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const modeName = (id) => modeById(id)?.name ?? (id ? id[0].toUpperCase() + id.slice(1) : 'a game');

export function friendStatus(info) {
  if (!info) return { cls: 'off', text: 'Offline' };
  if (info.where === 'game') return { cls: 'game', text: `Playing ${modeName(info.mode)}${info.room ? ` · Room ${info.room}` : ''}` };
  return { cls: 'on', text: 'In the hub' };
}

export class FriendsPanel {
  constructor(hub) {
    this.hub = hub;
    this.el = hub.root.querySelector('.friends-drawer');
    this.isOpen = false;
    this.armed = null;      // friend code whose Remove was pressed once
    this.notes = document.createElement('div');
    this.notes.className = 'bp-notes';
    document.body.appendChild(this.notes);
    F.on('change', () => { hub.refreshFriendsBadge(); if (this.isOpen) this.render(); });
    F.on('presence', () => { hub.refreshFriendsBadge(); if (this.isOpen) this.render(); });
    F.on('request', (m) => {
      play('ding');
      if (m.t === 'add') { this.note(`${I.friends}<span><b class="no-tr">${esc(m.name)}</b> added you as a friend</span>`); return; }
      this.note(`${I.friends}<span><b class="no-tr">${esc(m.name)}</b>${m.tag ? `#${esc(m.tag)}` : ''} wants to be friends</span>`, [
        { label: 'ACCEPT', cls: 'go', fn: () => F.acceptRequest(m.code) },
        { label: 'Decline', cls: 'ghost', fn: () => F.declineRequest(m.code) },
      ], 15000);
    });
    F.on('accepted', (m) => { play('ding'); this.note(`${I.friends}<span><b class="no-tr">${esc(m.name)}</b> accepted your friend request</span>`); });
    F.on('invite', (m) => this.inviteNote(m));
    // The notification bell (friend requests, games sent to you, invites).
    setTimeout(() => import('./notify.js').then((n) => n.installNotifications(hub)).catch((e) => console.warn('[notes]', e)), 0);
    this.el.addEventListener('click', (e) => this.onClick(e));
    this.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter' && e.target.matches('[data-addcode]')) this.add();
    });
    // Typing a name without its number: show matching people you played with.
    this.el.addEventListener('input', (e) => { if (e.target.matches('[data-addcode]')) this.renderMatches(e.target.value); });
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  open() {
    this.isOpen = true;
    this.el.classList.remove('hidden');
    this.el.classList.remove('closing');
    this.render();
    F.refresh();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.el.classList.add('closing');
    setTimeout(() => { if (!this.isOpen) this.el.classList.add('hidden'); }, 180);
  }

  render() {
    const handle = F.findName();
    const pres = F.presenceState();
    const list = [...F.friends()].sort((a, b) => (!!F.onlineInfo(b.code) - !!F.onlineInfo(a.code)) || a.name.localeCompare(b.name));
    const online = list.filter((f) => F.onlineInfo(f.code)).length;
    const presText = { online: 'Online · friends can find you', connecting: 'Connecting…', offline: "Offline · can't reach the friend server" }[pres];
    const who = (f) => `<b class="no-tr">${esc(f.name)}</b>`;
    const rows = list.map((f) => {
      const info = F.onlineInfo(f.code);
      const st = friendStatus(info);
      const canJoin = info?.where === 'game' && (info.room || Number.isInteger(info.slot));
      return `<div class="fr-row ${st.cls}">
        <button class="fr-face" data-fcard="${f.code}" title="View profile"><img src="${faceIcon(f.name, info?.look ?? null)}" alt=""><i class="fr-dot ${st.cls}"></i></button>
        <button class="fr-who" data-fcard="${f.code}" title="View profile">${who(f)}<span>${esc(st.text)}</span></button>
        <div class="fr-acts">
          ${canJoin ? `<button class="mini-btn go" data-fjoin="${f.code}">JOIN</button>` : ''}
          ${info ? `<button class="mini-btn" data-finvite="${f.code}">INVITE</button>` : ''}
          <button class="mini-btn ghost ${this.armed === f.code ? 'armed' : ''}" data-fremove="${f.code}" title="Remove friend">${this.armed === f.code ? 'Remove?' : ICON.close}</button>
        </div>
      </div>`;
    }).join('');
    const reqs = F.requests().map((r) => `<div class="fr-row req"><div class="fr-face"><img src="${faceIcon(r.name, null)}" alt=""></div>
      <div class="fr-who">${who(r)}<span>Wants to be friends</span></div>
      <div class="fr-acts"><button class="mini-btn go" data-faccept="${r.code}">ACCEPT</button><button class="mini-btn ghost" data-fdecline="${r.code}" title="Decline">${ICON.close}</button></div></div>`).join('');
    const outs = F.pendingOut().map((r) => `<div class="fr-row off"><div class="fr-face"><img src="${faceIcon(r.name, null)}" alt=""></div>
      <div class="fr-who">${who(r)}<span>Request sent · waiting</span></div>
      <div class="fr-acts"><button class="mini-btn ghost" data-fcancel="${r.code}" title="Cancel request">${ICON.close}</button></div></div>`).join('');
    this.el.innerHTML = `
      <div class="fd-head"><div class="panel-title small">Friends</div><button class="icon-btn small" data-fclose>${ICON.close}</button></div>
      <div class="fd-code">
        <span class="field-label">FRIENDS FIND YOU AS</span>
        <div class="fd-code-row"><div class="fd-handle" title="Friends add you with this">${esc(handle)}</div><button class="btn btn-blue fd-copy" data-fcopy>${I.copy} COPY</button></div>
        <div class="fd-pres ${pres}"><i></i>${presText}</div>
        ${F.nameIsTaken() ? `<div class="fd-taken">Someone else online is already called ${esc(handle.split('#')[0])}, so friends need the number too. Pick a different name on the home screen to drop it.</div>` : ''}
      </div>
      <div class="fd-add">
        <input class="input" data-addcode maxlength="24" placeholder="Friend's name" spellcheck="false" autocomplete="off">
        <button class="btn btn-green" data-fadd>ADD</button>
      </div>
      <div class="fd-matches hidden"></div>
      <div class="fd-list">
        ${reqs ? `<div class="fd-sec">FRIEND REQUESTS</div>${reqs}` : ''}
        ${outs ? `<div class="fd-sec">SENT</div>${outs}` : ''}
        <div class="fd-sub"><span>${list.length ? `${online} of ${list.length} online` : 'No friends yet'}</span><button class="mini-btn ghost" data-frefresh title="Refresh">${I.refresh}</button></div>
        ${rows || `<div class="fd-empty">${I.friends}<p>Type a friend's name above, or add people from the Players list in a game (B). You both need the game open.</p></div>`}
      </div>`;
  }

  // Matches among people you played with, for a name typed without its number.
  renderMatches(q) {
    const box = this.el.querySelector('.fd-matches');
    if (!box) return;
    const list = String(q).includes('#') ? [] : F.findRecent(q);
    box.classList.toggle('hidden', !list.length);
    box.innerHTML = list.length ? `<div class="fd-sec">PLAYED WITH RECENTLY</div>${list.map((r) => {
      const st = F.friendState(r.code);
      return `<div class="fr-row on"><div class="fr-face"><img src="${faceIcon(r.name, null)}" alt=""></div><div class="fr-who"><b class="no-tr">${esc(r.name)}</b><span>${esc(new Date(r.at).toLocaleDateString())}</span></div>
        <div class="fr-acts">${st === 'friend' ? '<span class="fr-tagline">FRIENDS</span>' : st === 'pending' ? '<span class="fr-tagline">PENDING</span>' : `<button class="mini-btn go" data-faddrecent="${r.code}">ADD</button>`}</div></div>`;
    }).join('')}` : '';
  }

  async onClick(e) {
    const t = e.target.closest('[data-fclose],[data-fcopy],[data-fadd],[data-frefresh],[data-fjoin],[data-finvite],[data-fremove],[data-faccept],[data-fdecline],[data-fcancel],[data-faddrecent],[data-fcard]');
    if (!t) return;
    const d = t.dataset;
    if (d.fclose !== undefined) { play('click'); this.close(); return; }
    if (d.fcopy !== undefined) return this.copy(t);
    if (d.fadd !== undefined) return this.add();
    if (d.frefresh !== undefined) { play('click'); t.classList.add('spin'); await F.refresh(); return; }
    if (d.fjoin) return this.join(d.fjoin);
    if (d.faccept) { play('ding'); await F.acceptRequest(d.faccept); return; }
    if (d.fdecline) { play('click'); F.declineRequest(d.fdecline); return; }
    if (d.fcancel) { play('click'); F.cancelRequest(d.fcancel); return; }
    if (d.faddrecent) { const r = F.recentPlayers().find((x) => x.code === d.faddrecent); if (r) return this.add(r); return; }
    if (d.fcard) return this.viewCard(d.fcard);
    if (d.finvite) return this.chooseInvite(d.finvite);
    if (d.fremove) {
      play('click');
      if (this.armed === d.fremove) { this.armed = null; F.removeFriend(d.fremove); return; }
      this.armed = d.fremove;
      this.render();
      setTimeout(() => { if (this.armed === d.fremove) { this.armed = null; if (this.isOpen) this.render(); } }, 3000);
    }
  }

  // A friend's profile card, fetched from them (they must be online).
  async viewCard(code) {
    const f = F.friends().find((x) => x.code === code);
    play('click');
    this.hub.modal(`<div class="pc-modal">${cardHTML(null, { name: f?.name ?? 'Friend', look: F.onlineInfo(code)?.look ?? null })}</div><div class="row"><button class="btn btn-wood" data-close>Close</button></div>`, (el) => {
      el.classList.add('pc-host');
      el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) this.hub.closeModal(); });
    });
    const card = await F.fetchCard(code);
    const box = this.hub.modalEl.querySelector('.pc-modal');
    if (!box) return;
    box.innerHTML = card ? cardHTML(card, { look: F.onlineInfo(code)?.look ?? null }) : `<p class="modal-small">${esc(f?.name ?? 'They')} ${f ? 'is' : 'are'} offline, so their profile can't be loaded right now.</p>`;
  }

  async copy(btn) {
    const code = F.findName();
    let ok = false;
    try { await navigator.clipboard.writeText(code); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = code; document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    play(ok ? 'pop' : 'deny');
    btn.innerHTML = ok ? `${ICON.check} COPIED` : 'Copy failed';
    setTimeout(() => { if (btn.isConnected) btn.innerHTML = `${I.copy} COPY`; }, 1600);
  }

  // Add by "Name#1234", an old friend code, or someone from the recent list.
  async add(target = null) {
    const inp = this.el.querySelector('[data-addcode]');
    const btn = this.el.querySelector('[data-fadd]');
    const text = target ?? inp.value.trim();
    if (!text) { inp.focus(); return; }
    btn.disabled = true;
    btn.textContent = '…';
    const r = await F.requestFriend(text);
    play(r.ok ? 'ding' : 'deny');
    this.hub.toast(r.ok ? (r.already ? `You're already friends with <b class="no-tr">${esc(r.name)}</b>` : r.pending ? `Friend request sent to <b class="no-tr">${esc(r.name)}</b>` : `You and <b class="no-tr">${esc(r.name)}</b> are now friends!`) : esc(r.why));
    if (this.isOpen) { this.render(); if (!r.ok && r.matches?.length) { const i = this.el.querySelector('[data-addcode]'); i.value = text; this.renderMatches(text); } }
  }

  join(code) {
    const info = F.onlineInfo(code);
    if (!info?.room && !Number.isInteger(info?.slot)) { play('deny'); this.hub.toast('They are not in a room you can join right now'); return; }
    play('go');
    this.close();
    this.hub.handlers.joinRoom?.(info.mode, info.room, info.slot, info.ts);
  }

  // Pick a game, open a private room for it and send the invite once the
  // room code exists (main.js sends it after the game starts).
  chooseInvite(code) {
    const f = F.friends().find((x) => x.code === code);
    const info = this.hub.handlers.gameInfo?.();
    if (info?.room) { this.sendInvite(code, info.mode, info.room); return; }
    play('click');
    const cards = MODES.filter((m) => !m.hubScreen).map((m) => `<button class="invite-card" data-invmode="${m.id}" style="--c:${m.color}"><img src="${this.hub.posterNow(m.id)}" alt=""><b>${m.name}</b></button>`).join('');
    this.hub.modal(`<div class="panel-title">Invite ${esc(f?.name ?? 'friend')}</div>
      <p class="modal-small">Pick a game. We'll open a private room and send ${esc(f?.name ?? 'them')} an invite with the code.</p>
      <div class="invite-grid">${cards}</div>
      <label class="toggle-row"><span class="toggle"><input type="checkbox" data-invbots><i></i></span>Fill empty spots with bots</label>
      <div class="row"><button class="btn btn-wood" data-close>Cancel</button></div>`, (el) => {
      el.classList.add('wide-modal');
      el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-invmode]');
        if (!b) return;
        const mode = b.dataset.invmode;
        const bots = el.querySelector('[data-invbots]').checked;
        this.hub.closeModal();
        this.close();
        play('go');
        this.hub.handlers.startMode(mode, { net: 'host', bots, difficulty: this.hub.difficulty(), invite: [code] });
      });
    });
  }

  async sendInvite(code, mode, room) {
    const ok = await F.invite(code, mode, room);
    play(ok ? 'ding' : 'deny');
    this.hub.toast(ok ? 'Invite sent!' : "Couldn't reach them. They may have just gone offline.");
    return ok;
  }

  // A notification card with buttons; stays a while, then slides away.
  note(html, actions = [], ttl = 8000) {
    const n = document.createElement('div');
    n.className = 'bp-note';
    n.innerHTML = `<div class="bp-note-body">${html}</div>${actions.length ? `<div class="bp-note-acts">${actions.map((a, i) => `<button class="mini-btn ${a.cls ?? ''}" data-i="${i}">${a.label}</button>`).join('')}</div>` : ''}<i class="bp-note-time" style="animation-duration:${ttl}ms"></i>`;
    const kill = () => { n.classList.add('out'); setTimeout(() => n.remove(), 250); };
    n.addEventListener('click', (e) => {
      const b = e.target.closest('[data-i]');
      if (!b) return;
      actions[+b.dataset.i].fn?.();
      kill();
    });
    this.notes.appendChild(n);
    setTimeout(kill, ttl);
    while (this.notes.children.length > 4) this.notes.firstChild.remove();
    return n;
  }

  inviteNote(m) {
    play('ding');
    const inGame = !!this.hub.handlers.gameInfo?.();
    this.note(`${I.mail}<span><b>${esc(m.from)}</b> invited you to <b>${esc(modeName(m.mode))}</b>${m.room ? ` · Room ${esc(m.room)}` : ''}${inGame ? '<small>Press Esc to use the mouse</small>' : ''}</span>`, [
      { label: 'JOIN', cls: 'go', fn: () => {
        play('go');
        this.hub.handlers.joinRoom?.(m.mode, m.room);
      } },
      { label: 'Later', cls: 'ghost' },
    ], 20000);
  }

  // Invite section for the settings window while you're hosting a room.
  inviteListHtml(info) {
    const list = F.friends().filter((f) => F.onlineInfo(f.code));
    if (!list.length) return `<div class="set-invite"><span class="field-label">INVITE FRIENDS · ROOM ${esc(info.room)}</span><p class="modal-small">No friends online right now. Your room code is <b>${esc(info.room)}</b>.</p></div>`;
    return `<div class="set-invite"><span class="field-label">INVITE FRIENDS · ROOM ${esc(info.room)}</span>
      ${list.map((f) => `<div class="fr-row on"><div class="fr-face"><img src="${faceIcon(f.name, F.onlineInfo(f.code)?.look ?? null)}" alt=""><i class="fr-dot on"></i></div><div class="fr-who"><b class="no-tr">${esc(f.name)}</b><span>${esc(friendStatus(F.onlineInfo(f.code)).text)}</span></div><div class="fr-acts"><button class="mini-btn go" data-sinvite="${f.code}">INVITE</button></div></div>`).join('')}</div>`;
  }
}
