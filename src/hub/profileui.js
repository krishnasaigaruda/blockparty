// Profile cards and the profile editor.
//  - cardHTML(card, opts): the card other players see (B menu Players tab,
//    friends list). Every text field is profanity-masked and HTML-escaped here.
//  - openProfileEditor(hub): the hub's PROFILE window (bio, location, pronouns,
//    favourite game, accent colour, 3 showcase picks, hide location).
// The profile itself is saved on this device only (profile.js); others get
// the small public card (net/profilecard.js) when you join their room.
import { play } from '../engine/audio.js';
import { faceIcon } from '../engine/render/models.js';
import { HATS, FACES, BACKS, CAPES, TRAILS, SKINS } from '../cosmetics/catalog.js';
import { MODES, modeById } from '../modes/catalog.js';
import { fullLook, getProfile, save } from '../profile.js';
import { ACCENTS, BIO_MAX, LOC_MAX, PRON_MAX, SHOWCASE, badgeName, clean, publicCard } from '../net/profilecard.js';
import { myCode } from '../net/friends.js';
import { levelBadge, rankOf } from '../game/hud.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const show = (s) => esc(clean(s));   // masked + escaped: for anything someone typed
const COS_LISTS = [HATS, FACES, BACKS, CAPES, TRAILS];
const cosName = (id) => { for (const l of COS_LISTS) { const c = l.find((x) => x.id === id); if (c) return c.name; } return null; };
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : null);

function statValue(card, k) {
  const s = card.stats ?? {};
  return { games: s.games, wins: s.wins, kills: s.kills, level: card.level, pets: card.pets, streak: card.streak }[k] ?? 0;
}

// The card. opts: { look, bot, buttons (HTML), you }
export function cardHTML(card, opts = {}) {
  if (opts.bot) {
    return `<div class="pcard bot" style="--pa:#8f88d8">
      <div class="pc-top"><img class="pc-face" src="${faceIcon(card.name, opts.look ?? null)}" alt="">
        <div class="pc-id"><b class="no-tr">${esc(card.name)}</b><span class="pc-bot">BOT</span></div>${levelBadge(card.level ?? 1, 'big')}</div>
      <p class="pc-bio dim">A computer player. Bots fill empty places in a room.</p>
      <div class="pc-acts">${opts.buttons ?? ''}</div></div>`;
  }
  if (!card) {
    return `<div class="pcard"><div class="pc-top"><img class="pc-face" src="${faceIcon(opts.name ?? '', opts.look ?? null)}" alt="">
      <div class="pc-id"><b>${esc(opts.name ?? 'Player')}</b><small>Loading profile…</small></div></div><div class="pc-acts">${opts.buttons ?? ''}</div></div>`;
  }
  const r = rankOf(card.level);
  const fav = card.fav ? modeById(card.fav) : null;
  const facts = [
    card.pron ? `<span>${show(card.pron)}</span>` : '',
    card.loc ? `<span title="Location">${svgPin}${show(card.loc)}</span>` : '',
    fav ? `<span title="Favourite game" style="--fc:${fav.color}">${svgStar}${esc(fav.name)}</span>` : '',
    card.joined ? `<span title="Playing since">${svgCal}Since ${esc(fmtDate(card.joined))}</span>` : '',
  ].filter(Boolean).join('');
  const picks = card.show?.length ? card.show : ['games', 'wins', 'kills'];
  const stats = picks.map((k) => `<div class="pc-stat"><b>${(statValue(card, k) ?? 0).toLocaleString()}</b><small>${esc(SHOWCASE[k])}</small></div>`).join('');
  const cos = (card.cos ?? []).map(cosName).filter(Boolean);
  const badges = (card.badges ?? []).map((b) => `<span class="pc-badge">${esc(badgeName(b))}</span>`).join('');
  return `<div class="pcard" style="--pa:${esc(card.accent)}">
    <div class="pc-top"><img class="pc-face" src="${faceIcon(card.name, opts.look ?? null)}" alt="">
      <div class="pc-id"><b class="no-tr">${esc(card.name)}</b><small class="rk-${r.id}">${r.label.toUpperCase()} · LEVEL ${card.level}</small></div>
      ${levelBadge(card.level, 'big')}</div>
    ${facts ? `<div class="pc-facts">${facts}</div>` : ''}
    <p class="pc-bio ${card.bio ? '' : 'dim'}">${card.bio ? show(card.bio) : (opts.you ? 'Add a bio in PROFILE on the home screen.' : 'No bio yet.')}</p>
    <div class="pc-stats">${stats}</div>
    ${badges ? `<div class="pc-row"><span class="pc-lbl">BADGES</span>${badges}</div>` : ''}
    ${cos.length ? `<div class="pc-row"><span class="pc-lbl">WEARING</span>${cos.map((c) => `<span class="pc-cos">${esc(c)}</span>`).join('')}</div>` : ''}
    <div class="pc-acts">${opts.buttons ?? ''}</div>
  </div>`;
}

const svgPin = '<svg viewBox="0 0 24 24" class="pc-i"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>';
const svgStar = '<svg viewBox="0 0 24 24" class="pc-i"><path fill="currentColor" d="m12 2 3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21l1.5-7L2 9.3l7-.8z"/></svg>';
const svgCal = '<svg viewBox="0 0 24 24" class="pc-i"><path fill="currentColor" d="M7 2h2v2h6V2h2v2h3v18H4V4h3zm-1 8v10h12V10z"/></svg>';

// The editor window (hub modal), with a live preview of your card.
export function openProfileEditor(hub) {
  const p = getProfile();
  play('click');
  const sel = new Set(p.showcase ?? ['games', 'wins', 'kills']);
  const modes = MODES.map((m) => `<option value="${m.id}" ${p.favMode === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  hub.modal(`<div class="panel-title">Your Profile</div>
    <div class="pe-wrap">
      <div class="pe-form">
        <div class="pe-handle"><span class="field-label">FRIENDS FIND YOU AS</span><b class="no-tr">${esc(p.name)}</b><small>Friends add you with this. Change your name on the home screen.</small></div>
        <label class="pe-f"><span class="field-label">BIO</span><textarea class="input" data-pf="bio" maxlength="${BIO_MAX}" rows="3" placeholder="Say hi, your favourite builds, who you play with…">${esc(p.bio ?? '')}</textarea><small class="pe-count" data-cnt="bio"></small></label>
        <div class="pe-two">
          <label class="pe-f"><span class="field-label">LOCATION</span><input class="input" data-pf="loc" maxlength="${LOC_MAX}" placeholder="Optional" value="${esc(p.loc ?? '')}"></label>
          <label class="pe-f"><span class="field-label">PRONOUNS</span><input class="input" data-pf="pronouns" maxlength="${PRON_MAX}" placeholder="Optional" value="${esc(p.pronouns ?? '')}"></label>
        </div>
        <p class="pe-note">Your location is public: everyone in your rooms and your friends can see it. Keep it general, like a country or city, and never your address or school.</p>
        <label class="toggle-row"><span class="toggle"><input type="checkbox" data-pf="hideLoc" ${p.hideLoc ? 'checked' : ''}><i></i></span>Hide my location</label>
        <label class="pe-f"><span class="field-label">FAVOURITE GAME</span><select class="input" data-pf="favMode"><option value="">None</option>${modes}</select></label>
        <div class="pe-f"><span class="field-label">ACCENT COLOUR</span><div class="pe-accents">${ACCENTS.map((c) => `<button class="pe-acc ${(p.accent ?? ACCENTS[0]) === c ? 'on' : ''}" data-acc="${c}" style="--c:${c}" aria-label="Accent colour"></button>`).join('')}</div></div>
        <div class="pe-f"><span class="field-label">SHOWCASE (PICK 3)</span><div class="pe-show">${Object.entries(SHOWCASE).map(([k, l]) => `<button class="chip ${sel.has(k) ? 'on' : ''}" data-show="${k}">${esc(l)}</button>`).join('')}</div></div>
      </div>
      <div class="pe-prev"><span class="field-label">WHAT OTHERS SEE</span><div data-prev></div></div>
    </div>
    <div class="row"><button class="btn btn-wood" data-close>Close</button><button class="btn btn-green" data-psave>SAVE</button></div>`, (el) => {
    el.classList.add('wide-modal', 'pe-modal');
    const draft = { bio: p.bio ?? '', loc: p.loc ?? '', pronouns: p.pronouns ?? '', hideLoc: !!p.hideLoc, favMode: p.favMode ?? '', accent: p.accent ?? ACCENTS[0] };
    const preview = () => {
      const c = publicCard(myCode());
      Object.assign(c, { bio: draft.bio.trim(), loc: draft.hideLoc ? '' : draft.loc.trim(), pron: draft.pronouns.trim(), fav: draft.favMode || null, accent: draft.accent, show: [...sel] });
      el.querySelector('[data-prev]').innerHTML = cardHTML(c, { look: fullLook(p), you: true });
      el.querySelector('[data-cnt="bio"]').textContent = `${draft.bio.length} / ${BIO_MAX}`;
    };
    el.addEventListener('keydown', (e) => e.stopPropagation());
    el.addEventListener('input', (e) => {
      const k = e.target.dataset.pf;
      if (!k) return;
      draft[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
      preview();
    });
    el.addEventListener('click', (e) => {
      const acc = e.target.closest('[data-acc]');
      if (acc) { draft.accent = acc.dataset.acc; el.querySelectorAll('.pe-acc').forEach((b) => b.classList.toggle('on', b === acc)); play('click'); preview(); return; }
      const sh = e.target.closest('[data-show]');
      if (sh) {
        const k = sh.dataset.show;
        if (sel.has(k)) sel.delete(k); else { if (sel.size >= 3) sel.delete([...sel][0]); sel.add(k); }
        el.querySelectorAll('[data-show]').forEach((b) => b.classList.toggle('on', sel.has(b.dataset.show)));
        play('click'); preview(); return;
      }
      if (e.target.closest('[data-close]')) { hub.closeModal(); return; }
      if (e.target.closest('[data-psave]')) {
        const q = getProfile();
        q.bio = draft.bio.replace(/\s+/g, ' ').trim().slice(0, BIO_MAX);
        q.loc = draft.loc.replace(/\s+/g, ' ').trim().slice(0, LOC_MAX);
        q.pronouns = draft.pronouns.replace(/\s+/g, ' ').trim().slice(0, PRON_MAX);
        q.hideLoc = !!draft.hideLoc;
        q.favMode = draft.favMode || null;
        q.accent = draft.accent;
        q.showcase = [...sel];
        save();
        play('pop');
        hub.closeModal();
        hub.toast('Profile saved');
      }
    });
    preview();
  });
}

export { SKINS };
