// The hub's Events button, the big event title and the Events panel: the
// live event (your Party Bucks, the daily gift, today's event earnings, the
// event shop with try-on) and the calendar of upcoming events. Data in
// src/events.js; the daily counters and the gift in profile.js. hub.js wires these in (see the "events" bits there).
import { getLang, t } from '../i18n.js';
import { play } from '../engine/audio.js';
import { ICON } from '../ui/icons.js';
import { CAPES, RARITY } from '../cosmetics/catalog.js';
import { hasEventModel } from '../cosmetics/eventmodels.js';
import { EARN, EVENTS, EVENT_BY_ID, EVENT_ITEMS, currentEvent, fmtDate, upcomingEvents } from '../events.js';
import { SLOT_OF, claimEventGift, eventDay, eventGiftStatus, getProfile, save, spend } from '../profile.js';
import { thumb } from './thumbs.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const GEM = '<i class="cur buck"></i>';
const COIN = '<i class="cur coin"></i>';
const cur = (c) => (c === 'gems' ? GEM : COIN);
const fmt = (n) => (n >= 10000 ? `${(n / 1000).toFixed(n >= 100000 ? 0 : 1)}k` : String(n));
const CAT_NAME = { hats: 'Hat', shoulders: 'Shoulder buddy', capes: 'Cape', trails: 'Trail' };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const daysText = (ev) => (ev.daysLeft <= 1 ? 'Last day!' : `${ev.daysLeft} days left`);

// Small calendar glyph for the button when no event is live.
const CAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" fill="#fff" stroke="currentColor" stroke-width="2"/><path d="M3 10h18" stroke="currentColor" stroke-width="2"/><path d="M8 3v4M16 3v4" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><rect x="7" y="13" width="4" height="4" rx="1" fill="currentColor"/></svg>';

function nextEvent() { return upcomingEvents().find((u) => !u.live); }

// ------------------------------------------------------------ main menu bits

export function eventButtonHtml() {
  return '<button class="btn btn-event events-btn mini-btn" data-tab="events"></button>';
}

export function refreshEventBits(hub) {
  const ev = currentEvent();
  const btn = hub.root.querySelector('.events-btn');
  if (btn) {
    const gift = ev ? eventGiftStatus() : null;
    if (ev) {
      btn.style.setProperty('--ev', ev.colors.main);
      btn.innerHTML = `<span class="nav-ico ev-ico-wrap">${ev.cur.icon}</span>EVENTS<small>${esc(ev.phase?.name ?? ev.name)} · ${daysText(ev)}</small>${gift?.ready ? '<i class="ev-dot" title="Daily gift ready"></i>' : ''}`;
    } else {
      const nx = nextEvent();
      btn.style.removeProperty('--ev');
      btn.innerHTML = `<span class="nav-ico">${CAL}</span>EVENTS<small>${nx ? `${esc(nx.event.name)} in ${plural(nx.daysUntil, 'day')}` : 'Coming soon'}</small>`;
    }
    btn.title = btn.querySelector('small')?.textContent ?? 'Events';
    btn.classList.toggle('active', hub.tab === 'events');
    btn.classList.toggle('live', !!ev);
  }
  // Big event title over the island (home screen only): the event name in
  // large bobbing letters, days left underneath. With no event live: a small
  // "Next: <event> in N days" line instead.
  let ban = hub.root.querySelector('.ev-banner');
  if (!ban) {
    ban = document.createElement('button');
    ban.className = 'ev-banner';
    ban.dataset.tab = 'events';
    hub.root.querySelector('.hub-body').appendChild(ban);
  }
  const shown = ev ? (ev.phase?.name ?? ev.name) : null;
  const key = ev ? `${ev.id}|${shown}|${ev.daysLeft}|${ev.preview}|${getLang()}` : `next|${nextEvent()?.event.id}|${nextEvent()?.daysUntil}`;
  if (ban.dataset.key !== key) {
    ban.dataset.key = key;
    ban.classList.toggle('next', !ev);
    if (ev) {
      ban.style.setProperty('--ev', ev.colors.main);
      ban.style.setProperty('--ev2', ev.colors.accent);
      ban.style.setProperty('--evd', ev.colors.dark);
      const words = t(shown).toLocaleUpperCase().split(' ');   // letters are split, so translate first
      let i = 0;
      const title = words.map((w) => `<span class="evb-word">${[...w].map((c) => `<span style="--i:${i++}">${esc(c)}</span>`).join('')}</span>`).join(' ');
      ban.innerHTML = `<span class="evb-title">${title}</span><span class="evb-days"><span class="evb-ico">${ev.cur.icon}</span>${daysText(ev)}${ev.preview ? ' · preview' : ''}</span>`;
    } else {
      const nx = nextEvent();
      ban.style.setProperty('--ev', nx?.event.colors.main ?? '#7a5cff');
      ban.innerHTML = nx ? `<span class="evb-days">Next: <b>${esc(nx.event.name)}</b> in ${plural(nx.daysUntil, 'day')}</span>` : '';
    }
  }
}

// ------------------------------------------------------------ the panel

function itemThumb(it) {
  const v = it.model ? (hasEventModel(it.model) ? 2 : 1) : 0;
  if (it.cat === 'hats') return thumb({ kind: 'avatar', view: 'head', look: { outfit: 'none' }, hat: it.id, name: 'shop', v });
  if (it.cat === 'shoulders') return thumb({ kind: 'avatar', view: 'shoulder', look: { outfit: 'none' }, shoulder: it.id, name: 'shop', v });
  if (it.cat === 'capes') return thumb({ kind: 'avatar', view: 'back', look: { outfit: 'none' }, cape: CAPES.find((c) => c.id === it.id), name: 'shop' });
  const cols = it.colors ?? [[200, 200, 200]];
  return `<div class="trail-thumb">${[0, 1, 2, 3, 4, 5].map((i) => { const c = cols[i % cols.length]; return `<i style="--x:${i};background:rgb(${c})"></i>`; }).join('')}</div>`;
}

const owns = (it) => getProfile().owned[it.cat]?.includes(it.id);
const wearing = (it) => getProfile().equipped[SLOT_OF[it.cat]] === it.id;

export function renderEventsPanel(hub) {
  const ev = currentEvent();
  const st = hub.evState ??= { sel: null };
  let body, bar = '';
  if (ev) {
    const p = getProfile();
    const gift = eventGiftStatus();
    const day = eventDay(p);
    const items = EVENT_ITEMS.filter((it) => it.event === ev.id);
    const sel = items.find((it) => it.id === st.sel);
    const grid = items.map((it, i) => {
      const r = RARITY[it.rarity] ?? RARITY.common;
      const tag = wearing(it) ? 'EQUIPPED' : owns(it) ? 'OWNED' : `${cur(it.currency)}${fmt(it.price)}`;
      return `<button class="item ev-item ${st.sel === it.id ? 'sel' : ''} ${wearing(it) ? 'on' : ''}" data-evitem="${it.id}" style="--r:${r.color};--i:${i}">${itemThumb(it)}<span class="item-name">${esc(it.name)}</span><span class="item-price">${tag}</span></button>`;
    }).join('');
    let action = '<div class="shop-hint">Tap items to try them on (they go in your cart). Event items are only sold while the event is on.</div>';
    if (sel) {
      const r = RARITY[sel.rarity] ?? RARITY.common;
      const poor = (p[sel.currency] ?? 0) < sel.price;
      const btn = wearing(sel) ? '<button class="btn btn-wood" disabled>Equipped</button>'
        : owns(sel) ? `<button class="btn btn-green" data-evequip="${sel.id}">EQUIP</button>`
          : `<button class="btn btn-yellow ${poor ? 'poor' : ''}" data-evbuy="${sel.id}">BUY ${cur(sel.currency)}${fmt(sel.price)}</button>`;
      action = `<div class="shop-sel"><div><b>${esc(sel.name)}</b><span class="rarity" style="color:${r.color}">${r.name} ${CAT_NAME[sel.cat]}</span></div>${btn}</div>`;
    }
    // The cart: everything tried on here or in the main shop that you don't
    // own yet. Remove single items, buy one, or buy them all.
    const cart = hub.cartItems?.() ?? [];
    if (cart.length) {
      const tot = {};
      for (const c of cart) tot[c.it.currency ?? 'coins'] = (tot[c.it.currency ?? 'coins'] ?? 0) + (c.it.price ?? 0);
      const price = Object.entries(tot).map(([c, n]) => `${cur(c)}${fmt(n)}`).join(' + ');
      action += `<div class="shop-cart ev-cart"><div class="ev-cart-list">${cart.map((c) => `<span class="ev-chip">${esc(c.it.name)} <b>${cur(c.it.currency)}${fmt(c.it.price)}</b><button class="ev-x" data-evuncart="${c.cat}" title="Remove from cart">x</button></span>`).join('')}</div>
        <button class="btn btn-wood" data-evclear="1">CLEAR</button><button class="btn btn-yellow" data-evbuyall="1">BUY ALL ${price}</button></div>`;
    }
    const found = p.evFound?.[ev.id] ?? 0;
    const meter = (n, max) => `<span class="ev-meter">${Array.from({ length: max }, (_, k) => `<i class="${k < n ? 'on' : ''}"></i>`).join('')}</span>`;
    body = `
      <div class="ev-hero" style="--ev:${ev.colors.main};--ev2:${ev.colors.accent};--evd:${ev.colors.dark}">
        <div class="ev-hero-ico">${ev.cur.icon}</div>
        <div class="ev-hero-txt"><div class="ev-hero-name">${esc(ev.name)}</div>
          <div class="ev-hero-sub">${ev.phase ? `<b>${esc(ev.phase.name)}!</b> ` : ''}${esc(ev.blurb)}</div>
          <div class="ev-hero-dates">${fmtDate(ev.start)} to ${fmtDate(ev.end)} · <b>${daysText(ev)}</b>${ev.preview ? ' · preview' : ''}</div></div>
        <div class="ev-bal" title="Party Bucks">${GEM}<b>${p.gems}</b><small>Party Bucks</small></div>
      </div>
      <div class="ev-row">
        <div class="ev-gift ${gift?.ready ? 'ready' : ''}">
          <div class="ev-card-title">${ICON.gift} Daily Event Gift</div>
          ${gift?.ready ? `<button class="btn btn-green ev-claim" data-evgift="1">CLAIM ${GEM}${gift.bucks} + ${COIN}${gift.coins}</button>`
            : `<div class="ev-claimed">${ICON.check} Claimed today. Come back tomorrow!</div>`}
          <small>Free every day while ${esc(ev.name)} is on.</small>
        </div>
        <div class="ev-earn">
          <div class="ev-card-title">Party Bucks today</div>
          <div class="ev-today"><span>Daily gift</span>${meter(day.gift ? 1 : 0, 1)}</div>
          <div class="ev-today"><span>${esc(ev.cur.plural)} found <small>(${EARN.picksPerBuck} = ${GEM}1)</small></span>${meter(day.pickBucks, EARN.pickBucksPerDay)}<small>${day.pickBucks >= EARN.pickBucksPerDay ? 'max today' : `${day.picks}/${EARN.picksPerBuck}`}</small></div>
          <div class="ev-today"><span>Lucky wins</span>${meter(day.win, EARN.winBucksPerDay)}</div>
          <small>Look for floating ${esc(ev.cur.plural.toLowerCase())} on every map (walk into them). Wins sometimes add a Party Buck. You have found ${found} this event.</small>
        </div>
      </div>
      <div class="ev-sec-title">Event Shop</div>
      <div class="item-grid ev-grid">${grid}</div>`;
    bar = `<div class="shop-bar">${action}</div>`;
  } else {
    const nx = nextEvent();
    body = nx ? `
      <div class="ev-hero off" style="--ev:${nx.event.colors.main};--ev2:${nx.event.colors.accent};--evd:${nx.event.colors.dark}">
        <div class="ev-hero-ico">${nx.event.cur.icon}</div>
        <div class="ev-hero-txt"><div class="ev-hero-name">Next: ${esc(nx.event.name)}</div>
          <div class="ev-hero-sub">${esc(nx.event.blurb)}</div>
          <div class="ev-hero-dates">Starts ${fmtDate(nx.start)}</div></div>
        <div class="ev-count"><b>${nx.daysUntil}</b><small>day${nx.daysUntil === 1 ? '' : 's'} to go</small></div>
      </div>` : '';
  }
  const cal = upcomingEvents().map((u) => {
    const e = u.event;
    return `<div class="ev-cal-row ${u.live ? 'live' : ''}" style="--ev:${e.colors.main}">
      <span class="ev-cal-ico">${e.cur.icon}</span>
      <span class="ev-cal-name">${esc(e.name)}<small>${fmtDate(u.start)} to ${fmtDate(u.end)}</small></span>
      <span class="ev-cal-when">${u.live ? 'LIVE NOW' : u.daysUntil === 1 ? 'Tomorrow' : `in ${u.daysUntil} days`}</span>
    </div>`;
  }).join('');
  hub.keepScroll(() => {
    hub.panel.innerHTML = `<div class="panel-head"><div class="panel-title">Events</div><button class="icon-btn" data-close>${ICON.close}</button></div>
      <div class="ev-scroll">${body}
        <div class="ev-sec-title">Event Calendar</div>
        <div class="ev-cal">${cal}</div>
      </div>${bar}`;
  });
  if (!hub.evBound) {
    hub.evBound = true;
    hub.panel.addEventListener('click', (e) => { if (hub.tab === 'events') onPanelClick(hub, e); });
  }
}

function onPanelClick(hub, e) {
  const ev = currentEvent();
  const t = e.target.closest('[data-evitem],[data-evbuy],[data-evequip],[data-evgift],[data-evuncart],[data-evclear],[data-evbuyall]');
  if (!t || !ev) return;
  if (t.dataset.evuncart) { play('click'); delete hub.tryOn?.[t.dataset.evuncart]; hub.applyTryOn(); renderEventsPanel(hub); return; }
  if (t.dataset.evclear) { play('click'); hub.tryOn = {}; hub.evState.sel = null; hub.applyTryOn(); renderEventsPanel(hub); return; }
  if (t.dataset.evbuyall) { hub.buyAll(); hub.tab = 'events'; renderEventsPanel(hub); return; }
  if (t.dataset.evgift) {
    const got = claimEventGift();
    if (got) {
      play('ding');
      hub.stage.celebrate?.(ev.colors.main);
      hub.toast(`+${got.bucks} Party Buck and +${got.coins} coins!`);
    }
    renderEventsPanel(hub);
    return;
  }
  const id = t.dataset.evitem ?? t.dataset.evbuy ?? t.dataset.evequip;
  const it = EVENT_ITEMS.find((x) => x.id === id);
  if (!it) return;
  if (t.dataset.evitem) {
    play('click');
    hub.evState.sel = id;
    // Wear it together with everything else tried on (the shared cart).
    hub.tryOn ??= {};
    if (hub.tryOn[it.cat] === id) delete hub.tryOn[it.cat];   // tap again to take it off
    else hub.tryOn[it.cat] = id;
    hub.applyTryOn();
  } else if (t.dataset.evbuy) {
    if (it.event !== ev.id) return;
    if (!spend(it.price, it.currency)) { play('deny'); hub.toast(it.currency === 'gems' ? `Not enough Party Bucks! Find ${esc(ev.cur.plural.toLowerCase())} on the maps and claim the daily gift.` : 'Not enough coins! Play games to earn more.'); return; }
    const p = getProfile();
    (p.owned[it.cat] ??= []).includes(id) || p.owned[it.cat].push(id);
    p.equipped[SLOT_OF[it.cat]] = id;
    save();
    if (hub.tryOn) delete hub.tryOn[it.cat];
    hub.applyTryOn();
    play('ding');
    hub.stage.celebrate?.((RARITY[it.rarity] ?? RARITY.common).color);
    hub.toast(`Unlocked <b>${esc(it.name)}</b>!`);
  } else if (t.dataset.evequip) {
    const p = getProfile();
    p.equipped[SLOT_OF[it.cat]] = id;
    save();
    hub.stage.setPreview(null);
    play('pop');
  }
  renderEventsPanel(hub);
}

// Results screen: a note when the event added a Party Buck for the win.
export function resultsEventHtml(reward) {
  return reward?.evBuck ? '<div class="rw ev-rw"><small>Event bonus: +1 Party Buck</small></div>' : '';
}

export { EVENTS };
