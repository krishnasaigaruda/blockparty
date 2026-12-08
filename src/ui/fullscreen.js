// Full screen on / off (hub top bar and the in-game pause menu).
export const FS_ICON = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
export function isFullscreen() { return !!(document.fullscreenElement || document.webkitFullscreenElement); }
export function toggleFullscreen() {
  try {
    if (isFullscreen()) (document.exitFullscreen || document.webkitExitFullscreen)?.call(document);
    else { const el = document.documentElement; (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el, { navigationUI: 'hide' })?.catch?.(() => {}); }
  } catch (e) { /* not allowed here */ }
}
