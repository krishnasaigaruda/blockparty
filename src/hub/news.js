// NEWS (Update 1.0 articles with screenshots) and GAME RULES, both opened
// from the button row at the top of the hub.
export const CONTACT = 'orbixstudiodev@outlook.com';
const img = (f) => new URL(`../../assets/news/${f}`, import.meta.url).href;

export const VERSION = '1.0';
const ARTICLES = [
  { pic: 'hub.png', tag: 'UPDATE 1.0', date: 'December 6, 2026', title: 'BlockParty Update 1.0 is here!',
    body: 'Our biggest update yet. Every game now shows how many people are playing it right now, friends find you by your plain name, you can talk to nearby players with voice chat (press G), and the game asks if you want full screen when you press play.' },
  { pic: 'guns.png', tag: 'GUNS', date: 'December 6, 2026', title: 'Every gun rebuilt with moving parts',
    body: 'All guns except the Last Stand Minigun have new, more detailed models. Pistol slides kick back, shotguns pump, sniper bolts lift and pull, rifle bolts slam, triggers pull, and shells fly out of the ejection port. Barrels smoke after a long burst. Infection, War and Capture the Flag now have unlimited spare ammo.' },
  { pic: 'gunsheet.png', tag: 'LOADOUTS', date: 'December 6, 2026', title: 'Switch guns and kits mid-game',
    body: 'Press B any time to switch. In Infection, survivors swap guns mid-round and keep their share of ammo. In War and Capture the Flag, a picked kit swaps in right away, during the countdown or mid-match (once every 10 seconds, and your health stays the same).' },
  { pic: 'infection.png', tag: 'INFECTION', date: 'December 6, 2026', title: 'The horde grows angry',
    body: 'Zombies bite much harder now: they aim straight, press right in and never back off. If 20 seconds go by without anyone infected, the horde grows angry and every zombie gets faster and tougher. Survivors climb the parkour lookout more often, and zombies follow them up.' },
  { pic: 'parkour.png', tag: 'PARKOUR', date: 'December 6, 2026', title: 'Racing bots that finish the course',
    body: 'Parkour bots now jump around wall corners, bounce off bounce blocks and time long jumps from the very edge, so races are close all the way to the finish.' },
];

const RULES = [
  ['Be kind.', 'Treat every player with respect. No bullying, threats, hate speech or harassment of any kind. Breaking this rule can get you banned.'],
  ['Keep chat and voice friendly.', 'No swearing at people, spamming, or sharing anything that isn\'t okay for all ages. Mute (Shift+G) anyone you don\'t want to hear.'],
  ['Stay safe.', 'Never share your real name, address, school, phone number, passwords or other personal details with anyone in the game.'],
  ['No cheats or hacked clients.', 'No aimbots, speed or fly hacks, x-ray, auto-clickers or anything else that gives you an unfair advantage.'],
  ['Report bugs, don\'t abuse them.', 'Found a way through walls, a way to copy items or a way to never die? Tell us at the email below instead of using it.'],
  ['Play fair.', 'No teaming in free-for-all games, no spawn camping on purpose, and no using a second account to win.'],
  ['No buying or selling for real money.', 'Coins, Party Bucks, items and accounts can\'t be traded for real money or anything outside the game.'],
  ['Mods only where they belong.', 'Mods work in your own worlds. Don\'t try to force mods or scripts on other players.'],
  ['Hosts: be fair.', 'Kick, teleport and heal tools are for running private games, not for picking on players.'],
  ['When in doubt, don\'t.', 'Not every bad thing can be listed. If it would ruin the game for someone else, it\'s against the rules.'],
];

export function openNews(hub) {
  hub.modal(`<div class="news">
    <div class="panel-title">News</div>
    <div class="news-ver">UPDATE ${VERSION}</div>
    <div class="news-list">${ARTICLES.map((a, i) => `<article class="news-card" data-art="${i}" tabindex="0" title="Read more">
      <img src="${img(a.pic)}" alt="" loading="lazy">
      <div class="news-txt"><div class="news-meta"><span class="news-tag">${a.tag}</span>${a.date}</div>
      <h3>${a.title}</h3><p>${a.body}</p></div></article>`).join('')}</div>
    <p class="news-contact">Ideas or problems? <span>Contact us</span>: <a href="mailto:${CONTACT}">${CONTACT}</a></p>
  </div>`, (el) => {
    el.classList.add('news-modal');
    const open = (e) => { const c = e.target.closest('[data-art]'); if (c) openArticle(hub, Number(c.dataset.art)); };
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') open(e); });
  });
}

// One article, big: full-width picture, the whole story, back to the list.
function openArticle(hub, i) {
  const a = ARTICLES[i];
  if (!a) return;
  hub.modal(`<div class="news news-one">
    <button class="btn btn-blue news-back" data-back>BACK</button>
    <img class="news-hero" src="${img(a.pic)}" alt="">
    <div class="news-meta"><span class="news-tag">${a.tag}</span>${a.date} · Update ${VERSION}</div>
    <h2>${a.title}</h2>
    <p>${a.body}</p>
    <div class="news-nav">${i > 0 ? `<button class="btn btn-wood" data-go="${i - 1}">PREVIOUS</button>` : '<span></span>'}${i < ARTICLES.length - 1 ? `<button class="btn btn-green" data-go="${i + 1}">NEXT</button>` : ''}</div>
    <p class="news-contact">Ideas or problems? <span>Contact us</span>: <a href="mailto:${CONTACT}">${CONTACT}</a></p>
  </div>`, (el) => {
    el.classList.add('news-modal');
    el.addEventListener('click', (e) => {
      if (e.target.closest('[data-back]')) { openNews(hub); return; }
      const g = e.target.closest('[data-go]');
      if (g) openArticle(hub, Number(g.dataset.go));
    });
  });
}

export function openRules(hub) {
  hub.modal(`<div class="rules">
    <div class="panel-title">Game Rules</div>
    <ol class="rules-list">${RULES.map(([h, t]) => `<li><b>${h}</b> ${t}</li>`).join('')}</ol>
    <p class="news-contact">Report a player or a bug: <a href="mailto:${CONTACT}">${CONTACT}</a></p>
    <div class="row"><button class="btn btn-wood" data-close>CLOSE</button></div>
  </div>`, (el) => {
    el.classList.add('news-modal');
    el.querySelector('[data-close]')?.addEventListener('click', () => hub.closeModal());
  });
}
