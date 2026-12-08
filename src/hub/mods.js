// The MODS window (hub, next to DOCS): import mods from a file, by drag and
// drop or by pasting JSON; install the example mods with one click; switch
// mods on and off, export or remove them. Validation errors are listed in
// plain words. Mods are stored by src/mods/store.js and load when a game of a
// mod mode starts (Survival, Creative, Custom Games, Raid).
import { esc } from '../game/hud.js';
import { play } from '../engine/audio.js';
import { EXAMPLES, MOD_MODES, fetchExample, installMod, listMods, removeMod, setEnabled } from '../mods/store.js';
import { MODES } from '../modes/catalog.js';

const modeNames = () => [...MOD_MODES].map((id) => MODES.find((m) => m.id === id)?.name ?? id).join(', ');

export function openMods() {
  document.getElementById('mods-win')?.remove();
  const root = document.createElement('div');
  root.id = 'mods-win';
  root.className = 'modal docs-modal';
  root.innerHTML = `
    <div class="docs-card mods-card">
      <div class="dc-side">
        <div class="dc-head"><b>MODS</b><button class="icon-btn dc-x" aria-label="Close">X</button></div>
        <div class="md-side">
          <div class="md-drop" tabindex="0"><b>Drop a mod file here</b><span>.bpmod or .json</span></div>
          <div class="md-row"><button class="btn mini-btn md-file">IMPORT FILE</button><button class="btn mini-btn md-paste-btn">PASTE JSON</button></div>
          <input type="file" class="md-input" accept=".bpmod,.json,application/json" hidden>
          <div class="md-g">Example mods</div>
          <div class="md-ex">${EXAMPLES.map((x) => `<div class="md-excard"><b>${esc(x.name)}</b><span>${esc(x.blurb)}</span><button class="btn mini-btn go md-exbtn" data-file="${esc(x.file)}">INSTALL</button></div>`).join('')}</div>
          <button class="btn mini-btn ghost md-guide">How to make a mod</button>
        </div>
      </div>
      <div class="dc-main md-main">
        <h2>Installed mods</h2>
        <p class="md-note">Mods add blocks, liquids, items, recipes and creatures. Switched-on mods load in <b>${esc(modeNames())}</b>. They change only your own games: when you host, players who join get your mods' blocks and items too (mod scripts only ever run on the host).</p>
        <div class="md-msg" hidden></div>
        <div class="md-paste" hidden>
          <textarea class="input md-text" spellcheck="false" placeholder='{ "id": "my_mod", "name": "My Mod", "blocks": [ ... ] }'></textarea>
          <div class="md-row"><button class="btn mini-btn go md-paste-ok">INSTALL</button><button class="btn mini-btn ghost md-paste-x">Cancel</button></div>
        </div>
        <div class="md-list"></div>
      </div>
    </div>`;
  document.body.appendChild(root);
  const $ = (s) => root.querySelector(s);
  const msg = $('.md-msg');
  const say = (html, bad = false) => { msg.hidden = false; msg.className = `md-msg ${bad ? 'bad' : 'good'}`; msg.innerHTML = html; };

  const render = () => {
    const list = listMods();
    $('.md-list').innerHTML = list.length ? list.map((m) => {
      const x = m.manifest;
      const parts = [
        x.blocks.length && `${x.blocks.length} block${x.blocks.length > 1 ? 's' : ''}`,
        x.blocks.some((b) => b.liquid) && `${x.blocks.filter((b) => b.liquid).length} liquid`,
        x.items.length && `${x.items.length} item${x.items.length > 1 ? 's' : ''}`,
        x.mobs.length && `${x.mobs.length} creature${x.mobs.length > 1 ? 's' : ''}`,
        x.recipes.length && `${x.recipes.length} recipe${x.recipes.length > 1 ? 's' : ''}`,
        Object.keys(x.smelting).length && 'smelting',
        x.script?.trim() && 'script',
      ].filter(Boolean);
      return `<div class="md-mod ${m.enabled ? '' : 'off'}" data-id="${esc(m.id)}">
        <div class="md-mtop"><b>${esc(x.name)}</b><span class="md-ver">v${esc(x.version)}${x.author ? ` · by ${esc(x.author)}` : ''}</span>
          <label class="toggle md-tog" title="On / off"><input type="checkbox" ${m.enabled ? 'checked' : ''}><i></i></label></div>
        ${x.description ? `<p>${esc(x.description)}</p>` : ''}
        <div class="md-tags">${parts.map((p) => `<span>${esc(p)}</span>`).join('')}<span class="md-id">${esc(x.id)}</span></div>
        <div class="md-row"><button class="btn mini-btn ghost md-export">Export</button><button class="btn mini-btn ghost md-del">Remove</button></div>
      </div>`;
    }).join('') : '<p class="md-empty">No mods yet. Install an example on the left, or import a mod file.</p>';
    const have = new Set(list.map((m) => m.id));
    root.querySelectorAll('.md-exbtn').forEach((b) => { const on = have.has(b.dataset.file.replace(/\.bpmod$/, '')); b.textContent = on ? 'REINSTALL' : 'INSTALL'; b.classList.toggle('go', !on); });
  };

  const install = (text, from) => {
    const r = installMod(text);
    if (!r.ok) {
      play('deny');
      say(`<b>${esc(from)} could not be installed:</b><ul>${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul>`, true);
      return false;
    }
    play('coin');
    say(`<b>${esc(r.mod.name)}</b> ${r.updated ? 'was updated' : 'is installed and switched on'}. Start a ${esc(modeNames())} game to try it.`);
    render();
    return true;
  };
  const readFile = (f) => {
    if (!f) return;
    if (f.size > 700000) { say(`<b>${esc(f.name)}</b> is too big for a mod (at most 600 KB).`, true); return; }
    const rd = new FileReader();
    rd.onload = () => install(String(rd.result), f.name);
    rd.onerror = () => say('That file could not be read.', true);
    rd.readAsText(f);
  };

  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t === root || t.closest('.dc-x')) { root.remove(); return; }
    if (t.closest('.md-file') || t.closest('.md-drop')) { $('.md-input').click(); return; }
    if (t.closest('.md-paste-btn')) { $('.md-paste').hidden = false; $('.md-text').focus(); return; }
    if (t.closest('.md-paste-x')) { $('.md-paste').hidden = true; return; }
    if (t.closest('.md-paste-ok')) { if (install($('.md-text').value, 'The pasted mod')) { $('.md-paste').hidden = true; $('.md-text').value = ''; } return; }
    if (t.closest('.md-guide')) { root.remove(); import('./docs.js').then((m) => m.openDocs('mods')).catch((err) => console.warn('[docs]', err)); return; }
    const ex = t.closest('.md-exbtn');
    if (ex) {
      ex.disabled = true;
      try { install(await fetchExample(ex.dataset.file), ex.dataset.file); } catch (err) { say(esc(err.message), true); }
      ex.disabled = false;
      return;
    }
    const card = t.closest('.md-mod');
    if (!card) return;
    const id = card.dataset.id;
    if (t.closest('.md-del')) {
      if (!t.classList.contains('armed')) { t.classList.add('armed'); t.textContent = 'Sure?'; setTimeout(() => { if (t.isConnected) { t.classList.remove('armed'); t.textContent = 'Remove'; } }, 2500); return; }
      removeMod(id); play('click'); say('Mod removed. Worlds that used its blocks show "Missing Mod Block" until you install it again.'); render(); return;
    }
    if (t.closest('.md-export')) {
      const m = listMods().find((x) => x.id === id);
      if (!m) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(m.manifest, null, 2)], { type: 'application/json' }));
      a.download = `${id}.bpmod`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('.md-input')) { readFile(e.target.files?.[0]); e.target.value = ''; return; }
    const card = e.target.closest('.md-mod');
    if (card && e.target.matches('.md-tog input')) { setEnabled(card.dataset.id, e.target.checked); play('click'); card.classList.toggle('off', !e.target.checked); }
  });
  // Drag and drop anywhere on the window.
  root.addEventListener('dragover', (e) => { e.preventDefault(); $('.md-drop').classList.add('hot'); });
  root.addEventListener('dragleave', (e) => { if (e.target === root) $('.md-drop').classList.remove('hot'); });
  root.addEventListener('drop', (e) => { e.preventDefault(); $('.md-drop').classList.remove('hot'); readFile(e.dataTransfer?.files?.[0]); });
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') root.remove(); e.stopPropagation(); });
  render();
}
