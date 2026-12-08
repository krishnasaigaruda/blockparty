// Small drawn SVG icons used in place of emoji across the UI.
const svg = (body, vb = '0 0 24 24') => `<svg class="ico" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const S = 'stroke="#0c0826" stroke-width="2" stroke-linejoin="round"';

export const ICON = {
  gear: svg(`<path ${S} fill="#ffffff" d="M10 2h4l.6 2.6 2.2 1 2.3-1.4 2.8 2.8-1.4 2.3 1 2.2L24 12v0l-2.6.6-1 2.2 1.4 2.3-2.8 2.8-2.3-1.4-2.2 1L14 22h-4l-.6-2.6-2.2-1-2.3 1.4-2.8-2.8 1.4-2.3-1-2.2L0 12l2.6-.6 1-2.2L2.2 6.9 5 4.1l2.3 1.4 2.2-1z"/><circle cx="12" cy="12" r="3.6" fill="#5a4ac8" ${S}/>`),
  dice: svg(`<rect x="3" y="3" width="18" height="18" rx="4" fill="#ffffff" ${S}/><circle cx="8" cy="8" r="1.8" fill="#0c0826"/><circle cx="16" cy="16" r="1.8" fill="#0c0826"/><circle cx="12" cy="12" r="1.8" fill="#0c0826"/><circle cx="16" cy="8" r="1.8" fill="#0c0826"/><circle cx="8" cy="16" r="1.8" fill="#0c0826"/>`),
  gift: svg(`<rect x="3" y="9" width="18" height="12" rx="2" fill="#ff4f6a" ${S}/><rect x="2" y="6" width="20" height="5" rx="1.5" fill="#ff7a8a" ${S}/><rect x="10.5" y="6" width="3" height="15" fill="#ffd23f" ${S}/><path d="M12 6c-2-4-6-3-5 0zM12 6c2-4 6-3 5 0z" fill="#ffd23f" ${S}/>`),
  check: svg(`<path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#0c0826" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12.5l5 5L20 6.5" fill="none" stroke="#5bd23c" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`),
  skull: svg(`<path ${S} fill="#ffffff" d="M12 2c5 0 9 3.6 9 8.4 0 2.6-1.2 4.2-3 5.2V20h-3v-2h-2v2h-2v-2H9v2H6v-4.4c-1.8-1-3-2.6-3-5.2C3 5.6 7 2 12 2z"/><circle cx="8.5" cy="11" r="2.2" fill="#0c0826"/><circle cx="15.5" cy="11" r="2.2" fill="#0c0826"/>`),
  bio: svg(`<circle cx="12" cy="12" r="10" fill="#5bd23c" ${S}/><circle cx="12" cy="12" r="2.5" fill="#0c0826"/><circle cx="12" cy="6.5" r="3" fill="#0c0826"/><circle cx="7" cy="15" r="3" fill="#0c0826"/><circle cx="17" cy="15" r="3" fill="#0c0826"/>`),
  timer: svg(`<circle cx="12" cy="13" r="8.5" fill="#ffffff" ${S}/><rect x="9" y="1.5" width="6" height="3" rx="1" fill="#ffffff" ${S}/><path d="M12 13V8.5" stroke="#0c0826" stroke-width="2.5" stroke-linecap="round"/><path d="M12 13l3 2" stroke="#ff4f6a" stroke-width="2.5" stroke-linecap="round"/>`),
  sword: svg(`<path d="M20 3l-9.5 9.5 1 1L21 4z" fill="#dfe5ef" ${S}/><path d="M7 13l4 4M5 19l3-3" stroke="#0c0826" stroke-width="3" stroke-linecap="round"/><path d="M7 13l4 4" stroke="#ffd23f" stroke-width="1.6"/>`),
  bullet: svg(`<path d="M3 10h11l5 2-5 2H3z" fill="#ffd23f" ${S}/><rect x="3" y="10" width="4" height="4" fill="#d8962a" ${S}/>`),
  fall: svg(`<path d="M12 3v14M6 12l6 6 6-6" fill="none" stroke="#0c0826" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 3v14M6 12l6 6 6-6" fill="none" stroke="#7cf7ff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`),
  star: svg(`<path d="M12 2l3 6.5 7 .8-5.2 4.8 1.5 7L12 17.6 5.7 21l1.5-7L2 9.3l7-.8z" fill="#ffd23f" ${S}/>`),
  close: svg(`<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/>`),
};
