// Keyboard and mouse state with pointer lock and double-tap detection.

const DOUBLE_TAP_MS = 380;

// Keys the fullscreen keyboard lock keeps from the browser (Ctrl+W, Ctrl+T, ...).
const KEY_LOCK = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyT', 'KeyN', 'KeyR', 'KeyF', 'Tab', 'Space', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight'];

export const IS_WINDOWS = /win/i.test(navigator.userAgentData?.platform || navigator.platform || '');

// 'KeyF' -> 'F', 'CapsLock' -> 'Caps Lock'.
export function keyName(code) {
  if (!code) return 'None';
  return code.replace(/^Key|^Digit/, '').replace(/([a-z])([A-Z])/g, '$1 $2');
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set();
    this.doubles = new Set();
    this.doubleAt = new Map();   // double-taps last until a game tick reads them (ticks are slower than frames)
    this.lastDown = new Map();
    this.mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
    // Attack and place can also be keys (for touchpads, where Windows ignores
    // taps while a key is held). Each button remembers whether the mouse or
    // the key is holding it.
    this.binds = { attack: null, place: null };
    this.holds = { left: [false, false], right: [false, false] };
    this.raw = true;
    this.locked = false;
    this.enabled = true;
    // Every listener goes when the game ends (old games used to stay alive
    // through them and keep reacting to the next game's pointer lock).
    this.ac = new AbortController();
    const signal = this.ac.signal;

    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable)) return;
      // While playing, stop the browser acting on game keys: Ctrl+S/D/F/A
      // (sprint + move) and Alt (Windows focuses the browser menu on Alt).
      // Ctrl+W/T/N can only be held back by the keyboard lock (fullscreen).
      if (e.code === 'Tab' || (this.locked && (e.code === 'Space' || e.ctrlKey || e.altKey || e.code.startsWith('Alt')))) e.preventDefault();
      if (e.repeat) return;
      const now = performance.now();
      if (now - (this.lastDown.get(e.code) ?? -1e9) < DOUBLE_TAP_MS) {
        this.doubles.add(e.code);
        this.doubleAt.set(e.code, now);
        this.lastDown.set(e.code, -1e9);
      } else this.lastDown.set(e.code, now);
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (this.locked && e.code === this.binds.attack) this.press('left', 1);
      if (this.locked && e.code === this.binds.place) this.press('right', 1);
    }, { signal });
    window.addEventListener('keyup', (e) => {
      if (this.locked && e.code.startsWith('Alt')) e.preventDefault();   // Windows: releasing Alt would focus the menu bar
      this.keys.delete(e.code);
      if (e.code === this.binds.attack) this.release('left', 1);
      if (e.code === this.binds.place) this.release('right', 1);
    }, { signal });
    window.addEventListener('blur', () => { this.keys.clear(); this.releaseAll(); }, { signal });

    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouse.dx += e.movementX;
      this.mouse.dy += e.movementY;
    }, { signal });
    // Left / right button, or the other way round with "Swap mouse buttons"
    // (left click places, right click breaks).
    const btn = (b) => (b === 0 ? (this.swap ? 'right' : 'left') : b === 2 ? (this.swap ? 'left' : 'right') : null);
    this.rightAt = -1e9;
    // On the whole document, not just the canvas: some Windows setups send
    // the locked mouse's clicks to another element.
    document.addEventListener('mousedown', (e) => {
      if (!this.locked) return;
      if (e.button > 2) { e.preventDefault(); return; }   // side buttons would go Back/Forward out of the game
      const w = btn(e.button);
      if (!w) return;
      if (e.button === 2) this.rightAt = e.timeStamp;
      this.press(w, 0);
    }, { signal, capture: true });
    window.addEventListener('mouseup', (e) => {
      if (this.locked && e.button > 2) e.preventDefault();
      const w = btn(e.button);
      if (w) this.release(w, 0);
    }, { signal });
    // Some Windows touchpads only send "contextmenu" for a right click (no
    // button 2 press). Count that as a quick right click.
    document.addEventListener('contextmenu', (e) => {
      if (!this.locked && e.target !== canvas) return;
      e.preventDefault();
      if (!this.locked || e.timeStamp - this.rightAt < 500) return;
      const w = btn(2);
      this.press(w, 0);
      setTimeout(() => this.release(w, 0), 120);
    }, { signal, capture: true });
    // One hotbar step per wheel notch. A mouse sends one event per notch
    // (100px or 3 lines on Windows, smaller on some Macs), but touchpads and
    // smooth wheels send a burst of tiny ones that used to fly through the
    // whole hotbar. The first event of a burst always steps; the rest add up.
    this.wheelAcc = 0; this.wheelAt = 0;
    window.addEventListener('wheel', (e) => {
      if (!this.locked || !e.deltaY) return;
      const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
      const fresh = e.timeStamp - this.wheelAt > 150;
      this.wheelAt = e.timeStamp;
      if (fresh || Math.abs(d) >= 50) { this.mouse.wheel += Math.sign(d); this.wheelAcc = 0; return; }
      if (Math.sign(d) !== Math.sign(this.wheelAcc)) this.wheelAcc = 0;
      this.wheelAcc += d;
      if (Math.abs(this.wheelAcc) >= 50) { this.mouse.wheel += Math.sign(this.wheelAcc); this.wheelAcc = 0; }
    }, { passive: true, signal });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (!this.locked) { this.keys.clear(); this.releaseAll(); }
      // In fullscreen the keyboard lock lets the game have Ctrl+W (sprint + forward)
      // instead of the browser closing the tab. Esc stays the browser's.
      try {
        if (this.locked) navigator.keyboard?.lock?.(KEY_LOCK)?.catch?.(() => {});
        else navigator.keyboard?.unlock?.();
      } catch { /* not supported */ }
      this.onLockChange?.(this.locked);
    }, { signal });
  }

  // which: 'left' | 'right'; src: 0 mouse, 1 key.
  press(which, src) {
    this.holds[which][src] = true;
    this.mouse[which] = true;
    this.mouse[`${which}Pressed`] = true;
  }
  release(which, src) {
    this.holds[which][src] = false;
    this.mouse[which] = this.holds[which][0] || this.holds[which][1];
  }
  releaseAll() {
    for (const h of Object.values(this.holds)) h[0] = h[1] = false;
    this.mouse.left = this.mouse.right = false;
  }

  // Raw input skips the system's pointer acceleration. Good for a mouse, but
  // a Windows touchpad needs that acceleration to be usable.
  lock() {
    const p = this.canvas.requestPointerLock?.(this.raw ? { unadjustedMovement: true } : undefined);
    // Chrome refuses a re-lock for about a second after Esc; tell the game so
    // it can show "Click to play" instead of leaving the mouse free with no card.
    const failed = () => this.onLockError?.();
    p?.catch?.(() => { if (this.raw) { const q = this.canvas.requestPointerLock(); if (q?.catch) q.catch(failed); } else failed(); });
  }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  dispose() { this.ac.abort(); this.onLockChange = this.onLockError = null; try { navigator.keyboard?.unlock?.(); } catch { /* not supported */ } }

  down(code) { return this.locked && this.keys.has(code); }
  tapped(code) { return this.pressed.has(code); }
  doubleTapped(code) {
    if (!this.locked) return false;
    const t = this.doubleAt.get(code);
    if (t == null || performance.now() - t > 250) return false;
    this.doubleAt.delete(code);   // consumed once
    return true;
  }

  endFrame() {
    this.pressed.clear();
    this.doubles.clear();
    this.mouse.dx = this.mouse.dy = 0;
    this.mouse.leftPressed = this.mouse.rightPressed = false;
    this.mouse.wheel = 0;
  }
}
