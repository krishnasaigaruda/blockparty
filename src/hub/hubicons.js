// Drawn SVG icons for the hub (same chunky outlined style as ui/icons.js).
const svg = (body, vb = '0 0 24 24') => `<svg class="ico" viewBox="${vb}" aria-hidden="true">${body}</svg>`;
const S = 'stroke="#0c0826" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';

export const HUB_ICON = {
  play: svg(`<path ${S} fill="#ffffff" d="M7 4.5v15l12.5-7.5z"/>`),
  bag: svg(`<path ${S} fill="#ffffff" d="M4 8h16l-1.2 12.5H5.2z"/><path ${S} fill="none" d="M8.5 10V6.5a3.5 3.5 0 0 1 7 0V10"/><rect x="9" y="12" width="6" height="3" rx="1" fill="#ffd23f" ${S}/>`),
  paw: svg(`<ellipse cx="12" cy="16" rx="5" ry="4.2" fill="#ffffff" ${S}/><circle cx="6" cy="10.5" r="2.2" fill="#ffffff" ${S}/><circle cx="18" cy="10.5" r="2.2" fill="#ffffff" ${S}/><circle cx="9.2" cy="6.5" r="2.2" fill="#ffffff" ${S}/><circle cx="14.8" cy="6.5" r="2.2" fill="#ffffff" ${S}/>`),
  hanger: svg(`<path ${S} fill="none" d="M12 8.5V7a2.2 2.2 0 1 0-2.2-2.2"/><path ${S} fill="#ffffff" d="M12 8.5L2.5 16.5c-.6.6-.2 1.5.6 1.5h17.8c.8 0 1.2-.9.6-1.5z"/>`),
  friends: svg(`<circle cx="8.5" cy="8" r="3.6" fill="#ffd23f" ${S}/><path ${S} fill="#ffd23f" d="M1.8 20c0-4 3-6.4 6.7-6.4s6.7 2.4 6.7 6.4z"/><circle cx="16.5" cy="7.5" r="3.1" fill="#7cf7ff" ${S}/><path ${S} fill="#7cf7ff" d="M14.3 13.6c.7-.2 1.4-.3 2.2-.3 3.2 0 5.7 2.1 5.7 5.7h-6"/>`),
  cube: svg(`<path ${S} fill="#b9a8ff" d="M12 2.5l8.5 4.8v9.4L12 21.5l-8.5-4.8V7.3z"/><path ${S} fill="#7a5cff" d="M12 12v9.5l8.5-4.8V7.3z"/><path ${S} fill="#ffffff" d="M3.5 7.3L12 12l8.5-4.7L12 2.5z"/><path d="M9 9.5l2 1.2M13 13.5l3-1.7" stroke="#3ff0ff" stroke-width="1.6" stroke-linecap="round"/>`),
  copy: svg(`<rect x="8" y="8" width="12" height="13" rx="2.5" fill="#ffffff" ${S}/><path ${S} fill="#cfe8ff" d="M16 8V5.5A2.5 2.5 0 0 0 13.5 3h-7A2.5 2.5 0 0 0 4 5.5v9A2.5 2.5 0 0 0 6.5 17H8"/>`),
  refresh: svg(`<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="#0c0826" stroke-width="5" stroke-linecap="round"/><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="#ffffff" stroke-width="2.4" stroke-linecap="round"/><path ${S} fill="#ffffff" d="M20.5 3.5v5h-5z"/>`),
  bot: svg(`<rect x="4" y="7" width="16" height="12" rx="3.5" fill="#ffffff" ${S}/><path ${S} d="M12 3.5V7"/><circle cx="12" cy="3" r="1.6" fill="#ff4f6a" ${S}/><circle cx="9" cy="12.5" r="1.8" fill="#3fb8ff" ${S}/><circle cx="15" cy="12.5" r="1.8" fill="#3fb8ff" ${S}/><path ${S} d="M9.5 16h5"/><path ${S} d="M2 12v3M22 12v3"/>`),
  key: svg(`<circle cx="8" cy="12" r="4.8" fill="#ffd23f" ${S}/><circle cx="8" cy="12" r="1.6" fill="#0c0826"/><path ${S} fill="#ffd23f" d="M12.5 10.5h9v3h-2v2.5h-3v-2.5h-4z"/>`),
  list: svg(`<rect x="3" y="4" width="18" height="16" rx="3" fill="#ffffff" ${S}/><path d="M7 9h10M7 12.5h10M7 16h6" stroke="#0c0826" stroke-width="2" stroke-linecap="round"/><circle cx="17.5" cy="16" r="1.5" fill="#5bd23c"/>`),
  globe: svg(`<circle cx="12" cy="12" r="9" fill="#7cf7ff" ${S}/><path ${S} fill="none" d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>`),
  external: svg(`<path ${S} fill="none" d="M14 4h6v6M20 4l-8 8"/><path ${S} fill="none" d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>`),
  mail: svg(`<rect x="2.5" y="5" width="19" height="14" rx="2.5" fill="#ffffff" ${S}/><path ${S} fill="none" d="M3 6.5l9 6.5 9-6.5"/>`),
  crown: svg(`<path ${S} fill="#ffd23f" d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z"/>`),
  users: svg(`<circle cx="12" cy="8" r="4" fill="#ffffff" ${S}/><path ${S} fill="#ffffff" d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z"/>`),
  save: svg(`<path ${S} fill="#ffffff" d="M4 4h12.5L20 7.5V20H4z"/><rect x="7" y="4" width="8" height="5" fill="#3fb8ff" ${S}/><rect x="7" y="13" width="10" height="7" fill="#e8e6ff" ${S}/>`),
  sparkle: svg(`<path ${S} fill="#ffd23f" d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2z"/>`),
};
