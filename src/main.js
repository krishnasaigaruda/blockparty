// Boot: one renderer shared by the hub and the games. The hub shows first;
// picking a mode loads it into the game runtime, and leaving returns here.
import { setMusic, setMusicVolume, setVolume, unlockAudio } from './engine/audio.js';
import { Renderer } from './engine/render/renderer.js';
import { Hub } from './hub/hub.js';
import { Stage } from './hub/stage.js';
import { modeById } from './modes/catalog.js';
import { getProfile } from './profile.js';
import { initI18n } from './i18n.js';
import { getItemModel, preloadItems, preloadModels } from './cosmetics/glb.js';
import { setItemModelSource } from './engine/render/models.js';
import { MODES } from './modes/catalog.js';
import { refreshArt, setArtReady } from './hub/modeart.js';
import { refreshThumbs } from './hub/thumbs.js';
import * as friends from './net/friends.js';
import { menuTrack } from './events.js';
import { onEventModels, preloadForBoot } from './cosmetics/eventmodels.js';

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const stage = new Stage(renderer);
let game = null;

function applySettings() {
  const s = getProfile().settings;
  setVolume(s.volume);
  setMusicVolume(s.music);
  game?.applySettings?.();
}

// What friends see while you play: the mode, and the room code once there is one.
function updateStatus() {
  if (!game) { friends.setStatus({ where: 'hub', mode: null, room: null }); return; }
  // Public rooms have no code: friends join those by their Quick Play slot.
  const slot = game.roomCode || game.role === 'offline' ? null : game.roomSlot ?? null;
  friends.setStatus({ where: 'game', mode: game.mode?.id ?? null, room: game.roomCode ?? null, slot, ts: game.opts?.teamSize ?? null });
}

let starting = false;
async function startMode(id, opts = {}) {
  const meta = modeById(id);
  if (!meta?.load || starting) return;
  starting = true;
  const { invite, ...gameOpts } = opts;
  const loading = document.getElementById('loading');
  loading.classList.remove('hidden');
  try {
    const [{ Game }, mod] = await Promise.all([import('./game/runtime.js'), meta.load()]);
    hub.hide();
    stage.leave();
    game = new Game({ renderer, canvas, root: document.getElementById('ingame'), invRoot: document.getElementById('inv'), onExit: exitGame,
      // Switching games keeps the kind of game: bots stay bots, online stays online.
      // Picking another game in the pause menu opens its PLAY popup (online / bots / private / team size).
      onSwitch: (next) => { exitGame(null); setTimeout(() => hub.modeDetails?.(next), 50); },
      // Friends list over the game (from the Esc menu): join theirs or invite them here.
      openFriends: () => {
        const r = hub.root, fp = hub.friends;
        r.classList.remove('hidden'); r.classList.add('modal-only', 'friends-only');
        fp.open();
        const close = fp.close;
        fp.close = function () { close.call(fp); fp.close = close; r.classList.remove('modal-only', 'friends-only'); if (game) r.classList.add('hidden'); };
      },
      openSettings: () => { const r = hub.root; r.classList.remove('hidden'); r.classList.add('modal-only'); hub.settings(); hub.onModalClose = () => { r.classList.remove('modal-only'); if (game) r.classList.add('hidden'); }; } }, mod.default, { ...gameOpts, meta });
    updateStatus();
    await game.start();
    updateStatus();
    // Invites picked in the Friends list go out once the room has its code.
    if (invite?.length && game?.roomCode) {
      const sent = await Promise.all(invite.map((code) => friends.invite(code, id, game.roomCode)));
      game?.hud?.showTip?.(sent.some(Boolean) ? `Invite sent! Room code <b>${game.roomCode}</b>` : `Couldn't reach your friend. Room code <b>${game.roomCode}</b>`, 8);
    }
  } catch (err) {
    console.error(err);
    try { game?.dispose?.(); } catch { /* half-built game */ }
    game = null;
    updateStatus();
    hub.show();
    stage.enter();
    // A room that refused us says why; anything else is a mode that failed to load.
    hub.toast(err?.userMessage ? `Couldn't join: ${err.message}` : `${meta.name} is still being built. Coming soon!`);
  } finally {
    starting = false;
    loading.classList.add('hidden');
  }
}

function exitGame(result) {
  // Whatever goes wrong while tearing the game down, always get back to the
  // menu (a cleanup error used to leave the hub's 3D scene with no menu).
  try { game?.dispose(); } catch (e) { console.error('[exit] game cleanup failed', e); }
  game = null;
  starting = false;
  try { document.exitPointerLock?.(); } catch (e) { /* not locked */ }
  const r = hub.root;
  r?.classList.remove('hidden', 'modal-only', 'friends-only');
  try { updateStatus(); } catch (e) { console.error(e); }
  try { stage.enter(); } catch (e) { console.error('[exit] stage', e); }
  try { hub.show(); } catch (e) { console.error('[exit] hub', e); r?.classList.remove('hidden'); }
  setMusic(menuTrack());   // seasonal event theme while one is live
  if (result) { try { hub.results(result); } catch (e) { console.error('[exit] results', e); } }
}

// Join a friend's room (from the Friends list or an invite), leaving any game first.
function joinRoom(mode, code, slot = null, teamSize = null) {
  if (!mode || (!code && slot == null)) return;
  if (game) exitGame(null);
  if (code) startMode(mode, { net: 'join', code, difficulty: getProfile().settings.difficulty });
  else startMode(mode, { net: 'slot', slot, ...(teamSize ? { teamSize } : {}), difficulty: getProfile().settings.difficulty });
}

const gameInfo = () => (game ? { mode: game.mode?.id, room: game.roomCode ?? null, role: game.role } : null);

const hub = new Hub(document.getElementById('hub'), stage, { startMode, applySettings, joinRoom, gameInfo });
stage.enter();
// Real 3D pets, dinosaurs and items load in the background; swap them in when
// ready, then paint the game posters (they use those models).
const modelsLoaded = preloadModels().then(() => { stage.petKey = ''; stage.rebuild(); stage.refreshPets?.(); refreshThumbs(); }).catch((e) => console.warn('models', e));
const itemsLoaded = preloadItems().then(() => {
  setItemModelSource(getItemModel);
  refreshThumbs();
  // A game that started before the 3D items loaded shows stand-ins: swap them.
  const g = window.bp?.game;
  if (g?.fp) g.fp.shownId = undefined;
  if (g?.views) for (const v of g.views.values()) if (v.model) v.model.heldKey = undefined;
}).catch((e) => console.warn('items', e));
// Posters wait for the models (or 8 s on a slow connection); if they had to
// start without them, they are painted again once the models arrive.
let artStarted = false;
const startArt = () => { if (!artStarted) { artStarted = true; setArtReady(MODES.map((m) => m.id)); } };
Promise.allSettled([modelsLoaded, itemsLoaded]).then(() => {
  if (artStarted) refreshArt(MODES.map((m) => m.id));
  else startArt();
});
setTimeout(startArt, 8000);
// Friends: keep a presence open so friends can see you and invite you.
friends.startPresence();
setInterval(updateStatus, 3000);
applySettings();
window.addEventListener('pointerdown', () => { unlockAudio(); if (!game) setMusic(menuTrack()); }, { once: true });
// Seasonal event models (decorations + event cosmetics): swap them in once loaded.
onEventModels(() => { stage.rebuild(); stage.refreshEvent?.(); });
preloadForBoot().catch((e) => console.warn('event models', e));

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (game) game.frame(dt);
  else { stage.update(dt); renderer.update(dt); renderer.render(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Debug handle for automation.
window.bp = { renderer, stage, hub, get game() { return game; }, startMode };

// Languages (Settings): menus and HUD in the chosen language.
try { Promise.resolve(initI18n(getProfile().settings.lang)).then(() => hub.refreshTop?.()).catch((e) => console.warn('[i18n]', e)); } catch (e) { console.warn('[i18n]', e); }
