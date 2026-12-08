// Notification bell next to the Friends button in the hub. The red number
// counts what you haven't seen yet: friend requests, games other players sent
// you, and invites. Times show in your own time zone.
import * as F from '../net/friends.js';
import { play } from '../engine/audio.js';
import { t } from '../i18n.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BELL = '<svg class="ico np-bell" viewBox="0 0 32 32" width="26" height="26"><path d="M16 3.5c-1.4 0-2.4 1-2.4 2.3v.9C9.4 7.8 7 11.4 7 15.6v5.2l-2.6 3.1c-.6.7-.1 1.8.8 1.8h21.6c.9 0 1.4-1.1.8-1.8L25 20.8v-5.2c0-4.2-2.4-7.8-6.6-8.9v-.9c0-1.3-1-2.3-2.4-2.3Z" fill="#ffd23f" stroke="#0c0826" stroke-width="2.4" stroke-linejoin="round"/><path d="M11 15c0-2.4 1.4-4.3 3.6-5" fill="none" stroke="#fff6c4" stroke-width="2" stroke-linecap="round"/><path d="M12.6 26.6a3.4 3.4 0 0 0 6.8 0" fill="#ffb21f" stroke="#0c0826" stroke-width="2.4" stroke-linejoin="round"/></svg>';

// "Today 4:05 PM (PST)", "Yesterday ...", or a date, in the viewer's zone.
function when(ms) {
  const d = new Date(ms), now = new Date();
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  if (diff === 0) return `${t('Today')} ${time}`;
  if (diff === 1) return `${t('Yesterday')} ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })} ${time}`;
}

export function installNotifications(hub) {
  const pill = hub.root?.querySelector('.friends-pill');
  if (!pill || hub.root.querySelector('.notes-pill')) return;
  const bell = document.createElement('button');
  bell.className = 'pill notes-pill';
  bell.title = 'Notifications';
  bell.innerHTML = `${BELL}<b class="np-count hidden">0</b>`;
  pill.insertAdjacentElement('afterend', bell);
  const panel = document.createElement('div');
  panel.className = 'notes-panel hidden';
  document.body.appendChild(panel);
  let open = false;

  const count = () => {
    const n = F.unreadNotes();
    const b = bell.querySelector('.np-count');
    b.textContent = n > 9 ? '9+' : String(n);
    b.classList.toggle('hidden', n === 0);
  };
  const render = () => {
    const reqs = F.requests().map((r) => ({ kind: 'req', from: r.name, tag: r.tag, code: r.code, sent: r.at ?? r.added ?? Date.now(), read: false, id: `req:${r.code}` }));
    const items = [...reqs, ...F.inbox()].sort((a, b) => (b.sent ?? 0) - (a.sent ?? 0));
    const out = F.outbox();
    const row = (n) => {
      const who = `<b class="no-tr">${esc(n.from)}</b>${n.tag ? `<i>#${esc(n.tag)}</i>` : ''}`;
      let text = '', acts = '';
      if (n.kind === 'req') { text = `${who} ${t('wants to be friends')}`; acts = `<button class="btn btn-green" data-nreq="${esc(n.code)}">${t('ACCEPT')}</button><button class="btn btn-ghost" data-ndec="${esc(n.code)}">${t('Decline')}</button>`; }
      else if (n.kind === 'game') { text = `${who} ${t('sent you a custom game')}: <b class="no-tr">${esc(n.title)}</b>`; acts = n.hasData ? `<button class="btn btn-green" data-nplay="${esc(n.id)}">${t('VIEW AND PLAY')}</button>` : ''; }
      else if (n.kind === 'invite') { text = `${who} ${t('invited you to a game')}`; acts = n.room ? `<button class="btn btn-green" data-njoin="${esc(n.id)}">${t('JOIN')}</button>` : ''; }
      else text = `${who}: ${esc(n.text)}`;
      return `<div class="note-row ${n.read ? '' : 'unread'}"><div class="nr-text">${text}<small>${esc(when(n.sent))}</small></div><div class="nr-acts">${acts}${n.kind !== 'req' ? `<button class="nr-x" data-ndel="${esc(n.id)}" title="Remove">&times;</button>` : ''}</div></div>`;
    };
    panel.innerHTML = `<div class="np-head"><b>${t('Notifications')}</b><button class="nr-x" data-nclose>&times;</button></div>
      <div class="np-list">${items.length ? items.map(row).join('') : `<div class="np-empty">${t('Nothing new. Friend requests, games people send you and invites show up here.')}</div>`}</div>
      ${out.length ? `<div class="np-out">${t('Waiting to deliver')}: ${out.map((m) => `<b class="no-tr">${esc(m.title)}</b> &rarr; <b class="no-tr">${esc(m.to)}</b>`).join(', ')}<small>${t('They get it the next time you are both online.')}</small></div>` : ''}`;
  };
  const show = () => { open = true; panel.classList.remove('hidden'); render(); F.refresh?.(); setTimeout(() => { F.markNotesRead(); count(); }, 1500); };
  const hide = () => { open = false; panel.classList.add('hidden'); };
  bell.addEventListener('click', (e) => { e.stopPropagation(); play('click'); if (open) hide(); else show(); });
  document.addEventListener('click', (e) => { if (open && !panel.contains(e.target) && e.target !== bell) hide(); });
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.stopPropagation();
    const d = b.dataset;
    if (d.nclose !== undefined) { hide(); return; }
    if (d.nreq) { play('pop'); await F.acceptRequest(d.nreq); }
    else if (d.ndec) { play('click'); F.declineRequest(d.ndec); }
    else if (d.ndel) { play('click'); F.removeNote(d.ndel); }
    else if (d.nplay) {
      const n = F.inbox().find((x) => x.id === d.nplay);
      const data = n ? await F.mailData(n.id) : null;
      if (!data) { play('deny'); hub.toast?.(t('That game could not be opened')); return; }
      try {
        const cg = await import('./customgames.js');
        const def = await cg.importGameText(data);
        play('ding');
        hide();
        hub.toast?.(`${t('Added to your Custom Games')}: <b class="no-tr">${esc(def.name)}</b>`);
        cg.openCustomGames(hub, { select: def.id });
      } catch (err) { play('deny'); hub.toast?.(t('That game could not be opened')); }
    } else if (d.njoin) {
      const n = F.inbox().find((x) => x.id === d.njoin);
      if (n) { hide(); play('go'); hub.handlers?.joinRoom?.(n.mode, n.room); }
    }
    render(); count();
  });
  for (const ev of ['notes', 'change', 'request', 'invite', 'mail', 'sent']) F.on(ev, () => { count(); if (open) render(); });
  F.on('mail', () => play('ding'));
  count();
  F.flushOutbox?.();
}
