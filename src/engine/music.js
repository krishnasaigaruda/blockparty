// Procedural music engine: composed songs (hand-written melodies, chord
// progressions, bass lines and drum patterns) played by small Web Audio
// synths. No audio files.
//
// Signal flow: voices -> per-track bus (dry / reverb send / delay send)
//              -> music out (level) -> compressor -> destination.
// Each track instance has its own buses so two tracks can crossfade.
//
// Songs are written as sections. Each section lists one chord per bar, a
// melody string ("E5:2 G5:2 r:4", durations in 16th notes), patterns for
// bass and drums (16 characters per bar) and which layers play.

// ------------------------------------------------------------ note helpers

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function noteNum(name) {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error(`bad note ${name}`);
  return NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
}

const QUALITY = {
  '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10],
  m9: [0, 3, 7, 10, 14], sus4: [0, 5, 7], dim: [0, 3, 6], add9: [0, 4, 7, 14], 9: [0, 4, 7, 10, 14],
};

// "C#m7" -> { root: pitch class, iv: intervals }
function parseChord(sym) {
  const m = /^([A-G])([#b]?)(.*)$/.exec(sym);
  const root = (NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12) % 12;
  const iv = QUALITY[m[3]];
  if (!iv) throw new Error(`bad chord ${sym}`);
  return { root, iv };
}

// "E5:2 r:2 G5:4" -> [[step, midi, len], ...]
function parseMelody(str, totalSteps) {
  const out = [];
  let step = 0;
  for (const tok of str.trim().split(/\s+/)) {
    if (!tok) continue;
    const [n, d] = tok.split(':');
    const len = Number(d || 1);
    if (n !== 'r') out.push([step, noteNum(n), len]);
    step += len;
  }
  if (totalSteps && step !== totalSteps) console.warn(`melody length ${step} != ${totalSteps}: ${str.slice(0, 40)}…`);
  return out;
}

// ------------------------------------------------------------ songs

const rep = (s, n) => Array(n).fill(s).join('');

const SONGS = {
  // Hub theme: bright and bouncy. C major, marimba hook, pluck chorus.
  menu: {
    bpm: 112, swing: 0.1, loopFrom: 1,
    order: ['intro', 'verse', 'chorus', 'verse2', 'bridge', 'chorus'],
    sections: {
      intro: {
        chords: ['C', 'G', 'Am', 'F'],
        pad: 'pad', arp: { inst: 'marimba', pat: [0, 1, 2, 1, 3, 2, 1, 2], rate: 2, oct: 5, vel: 0.5 },
        bass: rep('x.......x.......', 4), drums: { k: rep('x...............', 4), h: rep('..x...x...x...x.', 4) },
      },
      verse: {
        chords: ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F'],
        lead: { inst: 'marimba', vel: 0.9, notes: `
          E5:2 G5:2 C6:2 G5:2 A5:2 G5:2 E5:4
          D5:2 G5:2 B5:2 G5:2 A5:3 G5:1 D5:4
          C5:2 E5:2 A5:2 E5:2 G5:2 E5:2 C5:4
          A4:2 C5:2 F5:2 A5:2 G5:4 r:4
          E5:2 G5:2 C6:2 G5:2 A5:2 G5:2 E5:4
          D5:2 G5:2 B5:2 G5:2 A5:3 G5:1 D5:4
          C5:2 E5:2 A5:2 E5:2 G5:2 E5:2 C5:4
          A5:2 G5:2 F5:2 E5:2 D5:2 E5:2 G5:4` },
        pad: 'pad', bass: rep('x..xo.x.x..xo.5.', 8),
        drums: { k: rep('x.......x.x.....', 8), c: rep('....x.......x...', 8), h: rep('..x...x...x...x.', 8) },
      },
      chorus: {
        chords: ['F', 'G', 'Em', 'Am', 'F', 'G', 'C', 'C'],
        lead: { inst: 'pluck', vel: 0.85, notes: `
          C6:3 A5:3 F5:2 A5:2 C6:2 D6:4
          B5:3 G5:3 D5:2 G5:2 B5:2 D6:4
          E6:3 B5:3 G5:2 B5:2 E6:2 D6:2 B5:2
          C6:6 B5:2 A5:4 r:4
          C6:3 A5:3 F5:2 A5:2 C6:2 F6:4
          D6:3 B5:3 G5:2 B5:2 D6:2 G6:4
          E6:4 D6:2 C6:2 G5:4 E5:4
          C6:8 r:8` },
        lead2: { inst: 'marimba', vel: 0.45, octave: -12, same: true },
        pad: 'pad', arp: { inst: 'arp', pat: [0, 2, 1, 2], rate: 1, oct: 5, vel: 0.35 },
        bass: rep('x.xox.xox.xox.xo', 8),
        drums: { k: rep('x...x...x...x...', 8), c: rep('....x.......x...', 8), h: rep('..x...x...x...x.', 8), sh: rep('xxxxxxxxxxxxxxxx', 8) },
      },
      verse2: { ref: 'verse', drums: { k: rep('x.......x.x...x.', 8), c: rep('....x.......x...', 8), h: rep('x.x.x.x.x.x.x.x.', 8) }, arp: { inst: 'arp', pat: [0, 1, 2, 3], rate: 2, oct: 5, vel: 0.25 } },
      bridge: {
        chords: ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Dm7', 'G7', 'Cmaj7', 'G7'],
        lead: { inst: 'bell', vel: 0.7, notes: `
          F5:4 E5:2 D5:2 A5:4 F5:4
          G5:4 F5:2 D5:2 B4:4 D5:4
          E5:4 G5:2 B5:2 C6:4 G5:4
          A5:6 G5:2 E5:8
          F5:4 E5:2 D5:2 A5:4 F5:4
          G5:4 F5:2 D5:2 B4:4 D5:4
          E5:4 G5:2 B5:2 C6:4 G5:4
          G5:2 A5:2 B5:2 D6:2 F6:4 D6:4` },
        pad: 'pad', bass: rep('x.....x...x.....', 8),
        drums: { k: rep('x.........x.....', 8), h: rep('..x...x...x...x.', 8), sh: rep('x.x.x.x.x.x.x.x.', 8) },
      },
    },
  },

  // Battle: A minor, four on the floor, driving 8th bass, saw riff.
  game: {
    bpm: 128, swing: 0, loopFrom: 1,
    order: ['intro', 'riff', 'chorus', 'break', 'riff', 'chorus'],
    sections: {
      intro: {
        chords: ['Am', 'Am', 'F', 'G'],
        arp: { inst: 'arp', pat: [0, 1, 2, 3, 2, 1], rate: 1, oct: 5, vel: 0.45 },
        bass: rep('x.x.x.x.x.x.x.x.', 4), drums: { k: rep('x...x...x...x...', 4), h: rep('xxxxxxxxxxxxxxxx', 4) },
      },
      riff: {
        chords: ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'],
        lead: { inst: 'saw', vel: 0.75, notes: `
          A5:2 A5:1 C6:1 r:2 A5:2 E6:2 D6:2 C6:2 B5:2
          C6:2 C6:1 A5:1 r:2 F5:2 A5:2 C6:2 D6:2 C6:2
          E6:2 E6:1 D6:1 r:2 C6:2 G5:2 C6:2 D6:2 E6:2
          D6:4 B5:4 G5:4 r:4
          A5:2 A5:1 C6:1 r:2 A5:2 E6:2 D6:2 C6:2 B5:2
          C6:2 C6:1 A5:1 r:2 F5:2 A5:2 C6:2 D6:2 C6:2
          E6:2 E6:1 D6:1 r:2 C6:2 G5:2 C6:2 D6:2 E6:2
          D6:2 E6:2 D6:2 B5:2 G5:2 A5:2 B5:4` },
        arp: { inst: 'arp', pat: [0, 1, 2, 1], rate: 1, oct: 4, vel: 0.3 },
        bass: rep('x.x.o.x.x.x.o.x.', 8),
        drums: { k: rep('x...x...x...x...', 8), s: rep('....x.......x...', 8), h: rep('x.x.x.x.x.x.x.x.', 8), o: rep('..x...x...x...x.', 8) },
      },
      chorus: {
        chords: ['F', 'G', 'Am', 'Am', 'F', 'G', 'E', 'E'],
        lead: { inst: 'saw', vel: 0.85, notes: `
          A6:4 G6:2 F6:2 E6:4 C6:4
          D6:4 E6:2 F6:2 G6:4 D6:4
          E6:6 D6:2 C6:4 B5:2 C6:2
          A5:8 r:4 E6:2 G6:2
          A6:4 G6:2 F6:2 E6:4 F6:4
          G6:4 F6:2 E6:2 D6:4 B5:4
          G#6:6 F6:2 E6:4 D6:2 B5:2
          E6:8 G#5:4 B5:4` },
        lead2: { inst: 'pluck', vel: 0.4, octave: -12, same: true },
        pad: 'pad', arp: { inst: 'arp', pat: [0, 2, 1, 3], rate: 1, oct: 5, vel: 0.35 },
        bass: rep('xoxoxoxoxoxoxoxo', 8),
        drums: { k: rep('x...x...x...x...', 8), s: rep('....x.......x...', 8), c: rep('....x.......x...', 8), h: rep('xxxxxxxxxxxxxxxx', 8), o: rep('..x...x...x...x.', 8) },
      },
      break: {
        chords: ['Am', 'Am', 'F', 'G'],
        pad: 'pad', bass: rep('x.......x..x....', 4),
        arp: { inst: 'pluck', pat: [0, 2, 1, 2, 3, 2, 1, 2], rate: 2, oct: 5, vel: 0.5 },
        drums: { k: rep('x.........x.....', 3) + 'x.x.x.x.xxxxxxxx', s: rep('................', 3) + '....x.x.x.xxxxxx', h: rep('..x...x...x...x.', 4) },
      },
    },
  },

  // Building / survival: lofi, jazzy sevenths, soft swung drums, bell tune.
  chill: {
    bpm: 88, swing: 0.22, loopFrom: 0,
    order: ['a', 'b', 'a2', 'b'],
    sections: {
      a: {
        chords: ['Fmaj7', 'Em7', 'Dm7', 'Cmaj7', 'Bbmaj7', 'Am7', 'Gm7', 'C7'],
        lead: { inst: 'bell', vel: 0.7, notes: `
          A5:4 C6:4 E6:6 r:2
          D6:2 B5:2 G5:6 r:6
          F5:4 A5:4 C6:6 r:2
          B5:2 G5:2 E5:8 r:4
          D6:4 F6:4 A6:4 F6:4
          E6:4 C6:4 A5:8
          Bb5:4 D6:4 F6:4 E6:4
          E6:2 D6:2 C6:2 Bb5:2 G5:8` },
        pad: 'rhodes', stabs: rep('x.....x...x.....', 8),
        bass: rep('x.......x.....x.', 8),
        drums: { k: rep('x.......x.....x.', 8), r: rep('....x.......x...', 8), h: rep('x.x.x.x.x.x.x.x.', 8) },
      },
      b: {
        chords: ['Bbmaj7', 'C7', 'Am7', 'Dm7', 'Gm7', 'C7', 'Fmaj7', 'Fmaj7'],
        lead: { inst: 'bell', vel: 0.65, notes: `
          F5:6 A5:2 D6:8
          E6:6 D6:2 Bb5:8
          C6:6 E6:2 G6:8
          F6:4 E6:2 D6:2 A5:8
          Bb5:4 A5:2 G5:2 D6:8
          C6:4 Bb5:2 G5:2 E5:8
          F5:4 A5:4 C6:4 E6:4
          F6:12 r:4` },
        pad: 'rhodes', stabs: rep('x.......x.x.....', 8),
        bass: rep('x.....x.x.......', 8),
        drums: { k: rep('x.........x.....', 8), r: rep('....x.......x...', 8), h: rep('x.x.x.x.x.x.x.x.', 8), sh: rep('..x...x...x...x.', 8) },
      },
      a2: { ref: 'a', arp: { inst: 'marimba', pat: [0, 1, 2, 3], rate: 4, oct: 5, vel: 0.3 } },
    },
  },

  // Boss / dinosaurs: D minor, heavy kick, staccato string ostinato, saw brass.
  boss: {
    bpm: 140, swing: 0, loopFrom: 0,
    order: ['a', 'b'],
    sections: {
      a: {
        chords: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'Dm', 'Gm', 'A'],
        lead: { inst: 'brass', vel: 0.7, notes: `
          D5:4 F5:4 A5:6 G5:2
          F5:4 E5:4 D5:8
          D5:4 F5:4 Bb5:6 A5:2
          G5:4 E5:4 C5:8
          D6:4 C6:2 A5:2 F5:4 A5:4
          D6:4 E6:2 F6:2 E6:4 D6:4
          Bb5:4 A5:2 G5:2 D6:8
          C#6:8 E6:4 A5:4` },
        arp: { inst: 'strings', pat: [0, 0, 2, 0, 1, 0, 2, 1], rate: 1, oct: 3, vel: 0.6 },
        pad: 'pad', bass: rep('x..x..x.x..x..x.', 8),
        drums: { k: rep('x..x..x.x..x..x.', 8), s: rep('....x.......x...', 8), c: rep('....x.......x...', 8), h: rep('x.x.x.x.x.x.x.x.', 8) },
      },
      b: {
        chords: ['Gm', 'Bb', 'A', 'A', 'Gm', 'Bb', 'C', 'A'],
        lead: { inst: 'brass', vel: 0.8, notes: `
          G5:2 G5:2 Bb5:2 D6:2 G6:8
          F6:2 F6:2 D6:2 Bb5:2 F6:8
          E6:2 E6:2 C#6:2 A5:2 E6:8
          A6:8 G6:4 E6:4
          G6:4 F6:2 D6:2 Bb5:8
          Bb5:4 C6:2 D6:2 F6:8
          E6:4 G6:4 C6:8
          C#6:4 E6:4 A6:8` },
        arp: { inst: 'strings', pat: [0, 1, 2, 1], rate: 1, oct: 4, vel: 0.55 },
        pad: 'pad', bass: rep('xxxxxxxxxxxxxxxx', 8),
        drums: { k: rep('x.x.x.x.x.x.x.x.', 8), s: rep('....x.......x...', 8), c: rep('....x.......x..x', 8), h: rep('xxxxxxxxxxxxxxxx', 8) },
      },
    },
  },

  // Short fanfare, plays once.
  victory: {
    bpm: 120, swing: 0, once: true,
    order: ['fanfare'],
    sections: {
      fanfare: {
        chords: ['C', 'F', 'C'],
        lead: { inst: 'brass', vel: 0.9, notes: `
          G4:1 C5:1 E5:1 G5:1 C6:4 G5:2 C6:2 E6:4
          F6:4 E6:2 D6:2 C6:4 A5:4
          C6:2 E6:2 G6:12` },
        lead2: { inst: 'marimba', vel: 0.6, octave: 0, same: true },
        pad: 'pad', bass: 'x.......x.......x.......x.......x...............',
        drums: { k: 'x.......x.......x...x...x.x.x.x.x...............', s: '............xxxx........xxxxxxxxx...............', c: 'x...............................x...............' },
      },
    },
  },
};

// Flatten a song into bars: [{ chord, steps: [[event...] x16] }].
function compile(song) {
  const bars = [];
  const sectionBars = {};
  for (const [name, sec0] of Object.entries(song.sections)) {
    const sec = sec0.ref ? { ...song.sections[sec0.ref], ...sec0 } : sec0;
    const n = sec.chords.length;
    const steps = Array.from({ length: n * 16 }, () => []);
    const add = (i, ev) => { if (i >= 0 && i < steps.length) steps[i].push(ev); };
    const chords = sec.chords.map(parseChord);
    const leadNotes = sec.lead ? parseMelody(sec.lead.notes, n * 16) : [];
    for (const [s, m, len] of leadNotes) {
      add(s, { i: sec.lead.inst, m, len, v: sec.lead.vel, send: 1 });
      if (sec.lead2?.same) add(s, { i: sec.lead2.inst, m: m + (sec.lead2.octave ?? 0), len, v: sec.lead2.vel, send: 0.6 });
    }
    for (let b = 0; b < n; b++) {
      const ch = chords[b];
      const root3 = 48 + ch.root;                       // C3..B3
      const tones = ch.iv.map((iv) => root3 + 12 + iv);  // voiced around C4
      if (sec.pad) {
        if (sec.stabs) {
          for (let k = 0; k < 16; k++) if (sec.stabs[b * 16 + k] === 'x') add(b * 16 + k, { i: sec.pad, chord: tones, len: 3, v: 0.5, send: 0.8 });
        } else add(b * 16, { i: sec.pad, chord: [root3, ...tones], len: 16, v: 0.5, send: 0.9 });
      }
      if (sec.bass) {
        const pat = sec.bass.slice(b * 16, b * 16 + 16);
        for (let k = 0; k < 16; k++) {
          const c = pat[k];
          if (!c || c === '.') continue;
          let len = 1;
          while (k + len < 16 && pat[k + len] === '.') len++;
          const m = 36 + ch.root + (c === 'o' ? 12 : c === '5' ? 7 : 0);
          add(b * 16 + k, { i: 'bass', m, len: Math.min(len, 4), v: 0.8 });
        }
      }
      if (sec.arp) {
        const a = sec.arp;
        let idx = 0;
        for (let k = 0; k < 16; k += a.rate) {
          const deg = a.pat[idx++ % a.pat.length];
          const iv = ch.iv[deg % ch.iv.length] + 12 * Math.floor(deg / ch.iv.length);
          add(b * 16 + k, { i: a.inst, m: (a.oct + 1) * 12 + ch.root + iv, len: a.rate, v: a.vel, send: 0.7, extra: true });
        }
      }
    }
    if (sec.drums) {
      for (const [kit, pat] of Object.entries(sec.drums)) {
        for (let k = 0; k < Math.min(pat.length, n * 16); k++) if (pat[k] === 'x') add(k, { d: kit });
      }
    }
    sectionBars[name] = { n, steps, chords };
  }
  const orderBars = [];
  const loopAt = [];
  song.order.forEach((name, oi) => {
    if (oi === (song.loopFrom ?? 0)) loopAt.push(orderBars.length);
    const s = sectionBars[name];
    for (let b = 0; b < s.n; b++) orderBars.push({ steps: s.steps.slice(b * 16, b * 16 + 16) });
  });
  return { bars: orderBars, loopBar: loopAt[0] ?? 0 };
}

// ------------------------------------------------------------ per-mode themes
// Each mode gets its own song, built from a small section template.
const DR = {
  drive: (n) => ({ k: rep('x...x...x...x...', n), s: rep('....x.......x...', n), h: rep('x.x.x.x.x.x.x.x.', n), o: rep('..x...x...x...x.', n) }),
  half: (n) => ({ k: rep('x.........x.....', n), s: rep('........x.......', n), h: rep('x.x.x.x.x.x.x.x.', n) }),
  march: (n) => ({ k: rep('x.......x.......', n), s: rep('....x.x.....x.xx', n), h: rep('x...x...x...x...', n) }),
  lofi: (n) => ({ k: rep('x.......x.....x.', n), r: rep('....x.......x...', n), h: rep('x.x.x.x.x.x.x.x.', n) }),
  sneak: (n) => ({ k: rep('x.....x.........', n), r: rep('........x.......', n), sh: rep('..x...x...x...x.', n) }),
  chip: (n) => ({ k: rep('x...x...x...x...', n), s: rep('....x.......x...', n), h: rep('xxxxxxxxxxxxxxxx', n) }),
  tense: (n) => ({ k: rep('x.......x.......', n), h: rep('..x...x...x...x.', n) }),
  sleigh: (n) => ({ k: rep('x.......x.......', n), r: rep('....x.......x...', n), sh: rep('xxxxxxxxxxxxxxxx', n) }),
  island: (n) => ({ k: rep('x..x....x..x....', n), r: rep('....x.......x...', n), sh: rep('..x...x...x...x.', n) }),
};
function sec(chords, inst, notes, o = {}) {
  const n = chords.length;
  return {
    chords, lead: { inst, vel: o.vel ?? 0.8, notes },
    ...(o.lead2 ? { lead2: { inst: o.lead2, vel: 0.4, octave: -12, same: true } } : {}),
    ...(o.pad === false ? {} : { pad: o.pad ?? 'pad' }),
    ...(o.arp ? { arp: { inst: o.arp, pat: o.pat ?? [0, 1, 2, 1], rate: o.rate ?? 1, oct: o.oct ?? 4, vel: o.arpVel ?? 0.3 } } : {}),
    bass: rep(o.bass ?? 'x.x.o.x.x.x.o.x.', n),
    drums: DR[o.drums ?? 'drive'](n),
  };
}
function theme(bpm, swing, a, b, drumsB) {
  return { bpm, swing, loopFrom: 0, order: ['a', 'b', 'a2', 'b'], sections: { a, b, a2: { ref: 'a', drums: drumsB } } };
}
Object.assign(SONGS, {
  skywars: theme(118, 0.05,
    sec(['D', 'A', 'Bm', 'G'], 'pluck', 'F#5:4 A5:4 D6:4 A5:4 E5:4 A5:4 C#6:4 A5:4 D5:4 F#5:4 B5:4 F#5:4 G5:4 B5:4 D6:4 B5:4', { arp: 'marimba', rate: 2, oct: 5, drums: 'half' }),
    sec(['G', 'A', 'F#m', 'Bm'], 'bell', 'B5:2 D6:2 G6:4 F#6:4 D6:4 E6:2 C#6:2 A5:4 E6:8 F#6:4 E6:4 C#6:4 A5:4 B5:8 D6:4 F#6:4', { arp: 'arp', lead2: 'pluck' }),
    DR.drive(4)),
  bedwars: theme(132, 0,
    sec(['Em', 'C', 'G', 'D'], 'saw', 'E5:2 G5:2 B5:2 E6:2 D6:4 B5:4 C6:2 E6:2 G6:4 E6:4 C6:4 B5:2 D6:2 G6:4 D6:4 B5:4 A5:2 D6:2 F#6:4 E6:4 D6:4', { arp: 'arp' }),
    sec(['C', 'D', 'Em', 'Em'], 'saw', 'G6:4 F#6:4 E6:4 C6:4 A6:4 G6:4 F#6:4 D6:4 B6:6 A6:2 G6:4 E6:4 E6:8 r:8', { lead2: 'pluck', arp: 'arp', bass: 'xoxoxoxoxoxoxoxo' }),
    DR.chip(4)),
  infection: theme(96, 0,
    sec(['C#m', 'A', 'F#m', 'G#'], 'strings', 'C#5:8 E5:8 A4:8 C#5:8 F#4:8 A4:8 G#4:8 B4:8', { vel: 0.6, bass: 'x.......x.......', drums: 'tense' }),
    sec(['C#m', 'C#m', 'A', 'G#'], 'bell', 'G#5:2 r:2 G#5:2 r:2 A5:4 G#5:4 E5:4 r:4 C#5:8 E5:2 F#5:2 G#5:2 A5:2 B5:8 G#5:8 r:8', { arp: 'strings', rate: 4, arpVel: 0.25, bass: 'x..x....x..x....', drums: 'half' }),
    DR.half(4)),
  hideseek: theme(104, 0.15,
    sec(['Dm', 'Bb', 'A7', 'Dm'], 'marimba', 'D5:2 r:2 F5:2 r:2 A5:2 r:2 F5:2 r:2 Bb4:2 r:2 D5:2 r:2 F5:2 r:2 D5:2 r:2 C#5:2 r:2 E5:2 r:2 G5:2 r:2 E5:2 r:2 D5:2 E5:2 F5:2 G5:2 A5:4 r:4', { pad: false, bass: 'x...x...x...x...', drums: 'sneak' }),
    sec(['Gm', 'Dm', 'A7', 'Dm'], 'pluck', 'G5:4 Bb5:4 D6:4 Bb5:4 A5:4 F5:4 D5:8 E5:2 G5:2 Bb5:2 A5:2 G5:2 E5:2 C#5:4 D5:8 r:8', { vel: 0.6, bass: 'x...x...x...x...', drums: 'sneak' }),
    DR.lofi(4)),
  ctf: theme(120, 0,
    sec(['C', 'F', 'G', 'C'], 'brass', 'C5:4 E5:2 G5:2 C6:8 A5:4 F5:2 A5:2 C6:8 B5:4 G5:2 B5:2 D6:8 C6:8 G5:4 E5:4', { arp: 'strings', drums: 'march' }),
    sec(['Am', 'F', 'G', 'G'], 'brass', 'E6:4 C6:4 A5:4 C6:4 F6:4 C6:4 A5:8 G5:4 B5:4 D6:4 F6:4 G6:12 r:4', { lead2: 'strings', drums: 'march' }),
    DR.drive(4)),
  war: theme(136, 0,
    sec(['Dm', 'Bb', 'C', 'A'], 'brass', 'D5:4 D5:2 F5:2 A5:8 Bb5:4 A5:2 G5:2 F5:8 E5:4 G5:2 C6:2 E6:8 C#6:8 A5:8', { arp: 'strings', rate: 2, drums: 'march' }),
    sec(['Dm', 'C', 'Bb', 'A'], 'saw', 'A5:2 D6:2 F6:4 E6:4 D6:4 G5:2 C6:2 E6:4 D6:4 C6:4 F5:2 Bb5:2 D6:4 C6:4 Bb5:4 A5:8 C#6:4 E6:4', { arp: 'strings', rate: 2, lead2: 'brass' }),
    DR.drive(4)),
  parkour: theme(150, 0,
    sec(['G', 'D', 'Em', 'C'], 'pluck', 'G5:2 B5:2 D6:2 G6:2 F#6:2 D6:2 B5:4 A5:2 D6:2 F#6:2 A6:2 G6:2 F#6:2 D6:4 E6:2 G6:2 B6:2 G6:2 E6:2 B5:2 G5:4 C6:2 E6:2 G6:2 E6:2 D6:4 B5:4', { arp: 'arp', rate: 2, oct: 5, drums: 'chip' }),
    sec(['C', 'D', 'B7', 'Em'], 'marimba', 'E6:4 D6:2 C6:2 G6:8 F#6:4 E6:2 D6:2 A6:8 D#6:2 F#6:2 A6:2 F#6:2 D#6:4 B5:4 E6:8 G6:4 B6:4', { lead2: 'pluck', arp: 'arp', rate: 2, oct: 5, drums: 'chip' }),
    DR.drive(4)),
  raid: theme(126, 0,
    sec(['Fm', 'Db', 'Eb', 'C'], 'saw', 'F5:2 Ab5:2 C6:2 F6:2 Eb6:4 C6:4 Db6:2 F6:2 Ab6:4 F6:4 Db6:4 Eb6:2 G6:2 Bb6:4 G6:4 Eb6:4 E6:8 C6:8', { arp: 'strings', rate: 2 }),
    sec(['Db', 'Eb', 'Fm', 'Fm'], 'brass', 'Ab6:4 G6:4 F6:4 Db6:4 Bb6:4 Ab6:4 G6:4 Eb6:4 C7:6 Bb6:2 Ab6:4 F6:4 F6:8 r:8', { arp: 'strings', rate: 2, lead2: 'saw' }),
    DR.chip(4)),
  build: theme(92, 0.2,
    sec(['Amaj7', 'F#m7', 'Dmaj7', 'E7'], 'bell', 'C#6:4 E6:4 A6:6 r:2 A5:4 C#6:4 F#6:6 r:2 F#5:4 A5:4 D6:6 r:2 G#5:4 B5:4 E6:8', { pad: 'rhodes', bass: 'x.......x.....x.', drums: 'lofi' }),
    sec(['Dmaj7', 'E7', 'C#m7', 'F#m7'], 'marimba', 'F#6:6 E6:2 D6:8 E6:6 D6:2 B5:8 C#6:4 B5:4 G#5:8 A5:12 r:4', { pad: 'rhodes', bass: 'x.....x.x.......', drums: 'lofi' }),
    DR.lofi(4)),
  island: theme(100, 0.1,
    sec(['F', 'C', 'Dm', 'Bb'], 'marimba', 'A5:2 C6:2 F6:4 E6:4 C6:4 G5:2 C6:2 E6:4 D6:4 C6:4 F5:2 A5:2 D6:4 C6:4 A5:4 Bb5:4 D6:4 F6:8', { arp: 'pluck', rate: 2, oct: 5, arpVel: 0.2, bass: 'x.......x...x...', drums: 'lofi' }),
    sec(['Bb', 'C', 'Am', 'Dm'], 'bell', 'D6:4 C6:4 Bb5:8 E6:4 D6:4 C6:8 C6:4 A5:4 E5:8 D5:12 r:4', { bass: 'x.......x...x...', drums: 'lofi' }),
    DR.half(4)),
  explore: theme(96, 0.12,
    sec(['Em7', 'Cmaj7', 'G', 'D'], 'bell', 'B5:4 G5:4 E5:8 G5:4 E5:4 C5:8 D5:4 G5:4 B5:8 A5:8 F#5:8', { pad: 'pad', arp: 'marimba', rate: 2, oct: 5, arpVel: 0.2, bass: 'x.......x.......', drums: 'half' }),
    sec(['Cmaj7', 'D', 'Bm', 'Em'], 'pluck', 'E6:6 D6:2 C6:8 F#6:6 E6:2 D6:8 D6:4 B5:4 F#5:8 E5:12 r:4', { vel: 0.6, bass: 'x.......x.......', drums: 'half' }),
    DR.lofi(4)),
});

// Seasonal event themes (src/events.js picks one for the hub while its event
// is live). All melodies are original, written for BlockParty.
Object.assign(SONGS, {
  // Spooky Nights: creeping minor bells over a tiptoe groove.
  ev_spooky: theme(108, 0.12,
    sec(['Dm', 'Bb', 'Gm', 'A7'], 'bell', 'D5:2 F5:2 A5:2 C#6:2 D6:4 A5:4 Bb5:2 A5:2 G5:2 F5:2 D5:8 G5:2 Bb5:2 D6:2 Bb5:2 G5:4 E5:4 E5:2 G5:2 C#6:2 E6:2 A5:8', { arp: 'marimba', pat: [0, 2, 1, 2], rate: 2, oct: 4, arpVel: 0.35, bass: 'x...x...x...x...', drums: 'sneak' }),
    sec(['Gm', 'Dm', 'Eb', 'A7'], 'marimba', 'G5:4 r:2 G5:2 Bb5:4 A5:4 F5:4 r:2 F5:2 A5:4 D6:4 Eb6:2 D6:2 C6:2 Bb5:2 G5:4 Eb5:4 C#6:4 E6:4 A5:8', { lead2: 'bell', arp: 'strings', rate: 4, arpVel: 0.25, bass: 'x..x....x..x....', drums: 'sneak' }),
    DR.half(4)),
  // Harvest Festival: a plucky folk dance.
  ev_harvest: theme(116, 0.15,
    sec(['G', 'C', 'D', 'G'], 'pluck', 'B4:2 D5:2 G5:2 D5:2 B5:3 A5:1 G5:4 C5:2 E5:2 G5:2 C6:2 B5:2 A5:2 G5:4 A5:2 F#5:2 D5:2 F#5:2 A5:2 C6:2 B5:2 A5:2 G5:6 D5:2 G5:8', { arp: 'marimba', pat: [0, 1, 2, 1], rate: 2, oct: 4, arpVel: 0.3, bass: 'x...o...x...o...', drums: 'half' }),
    sec(['Em', 'C', 'G', 'D'], 'marimba', 'E5:2 G5:2 B5:4 A5:2 G5:2 E5:4 C5:2 E5:2 G5:4 E6:4 D6:4 B5:2 A5:2 G5:2 B5:2 D6:8 C6:2 B5:2 A5:2 G5:2 F#5:4 A5:4', { lead2: 'pluck', arp: 'arp', rate: 2, oct: 5, arpVel: 0.2, bass: 'x...o...x...o...', drums: 'drive' }),
    DR.march(4)),
  // Feast Week: warm, cosy and a little jazzy.
  ev_feast: theme(96, 0.2,
    sec(['Fmaj7', 'Bbmaj7', 'Gm7', 'C7'], 'bell', 'A5:4 C6:2 A5:2 G5:4 F5:4 D6:4 C6:2 Bb5:2 A5:8 Bb5:2 A5:2 G5:2 F5:2 D5:4 F5:4 E5:2 G5:2 Bb5:2 C6:2 E6:8', { pad: 'rhodes', bass: 'x.......x.....x.', drums: 'lofi' }),
    sec(['Dm7', 'Gm7', 'C7', 'Fmaj7'], 'marimba', 'F6:4 E6:2 D6:2 A5:8 Bb5:4 D6:2 F6:2 G6:4 F6:4 E6:4 C6:4 Bb5:2 G5:2 E5:4 F5:12 r:4', { pad: 'rhodes', arp: 'pluck', rate: 4, oct: 4, arpVel: 0.2, bass: 'x.....x.x.......', drums: 'lofi' }),
    DR.half(4)),
  // Frostfall Holidays: bright bells and a sleigh-ride shaker.
  ev_winter: theme(120, 0,
    sec(['A', 'F#m', 'D', 'E'], 'bell', 'E5:2 A5:2 C#6:2 E6:2 D6:2 C#6:2 B5:4 C#6:2 A5:2 F#5:2 A5:2 C#6:4 A5:4 D6:2 F#6:2 E6:2 D6:2 A5:4 F#5:4 G#5:2 B5:2 E6:2 G#5:2 B5:8', { arp: 'marimba', pat: [0, 1, 2, 1], rate: 2, oct: 5, arpVel: 0.25, bass: 'x...o...x...o...', drums: 'sleigh' }),
    sec(['D', 'E', 'C#m', 'F#m'], 'pluck', 'F#6:4 E6:4 D6:4 A5:4 G#5:4 B5:4 E6:8 E6:2 D6:2 C#6:2 B5:2 G#5:4 C#6:4 A5:2 C#6:2 F#6:4 E6:8', { lead2: 'bell', arp: 'arp', rate: 2, oct: 5, arpVel: 0.2, bass: 'x.x.o.x.x.x.o.x.', drums: 'sleigh' }),
    DR.drive(4)),
  // Summer Splash: sunny marimba with an island bounce.
  ev_summer: theme(104, 0.1,
    sec(['C', 'Am', 'F', 'G'], 'marimba', 'G5:2 E5:2 G5:2 C6:2 r:2 A5:2 G5:4 A5:2 C6:2 E6:2 C6:2 r:2 A5:2 E5:4 F5:2 A5:2 C6:2 F6:2 E6:2 D6:2 C6:4 B5:2 D6:2 G6:2 D6:2 B5:4 G5:4', { arp: 'pluck', pat: [0, 2, 1, 2], rate: 2, oct: 5, arpVel: 0.2, bass: 'x..x..x.x..x..x.', drums: 'island' }),
    sec(['F', 'G', 'Em', 'Am'], 'bell', 'A5:4 C6:4 F6:6 E6:2 D6:4 B5:4 G5:8 G5:2 B5:2 E6:2 G6:2 E6:4 B5:4 C6:2 B5:2 A5:2 E5:2 A5:8', { lead2: 'marimba', arp: 'pluck', rate: 2, oct: 5, arpVel: 0.2, bass: 'x..x..x.x..x..x.', drums: 'island' }),
    DR.lofi(4)),
  // Spring Bloom: light and skipping, like birdsong.
  ev_spring: theme(100, 0.12,
    sec(['D', 'Bm', 'G', 'A'], 'pluck', 'A5:2 F#5:2 D5:2 F#5:2 A5:4 D6:4 B5:2 F#5:2 D5:2 F#5:2 B5:8 G5:2 B5:2 D6:2 G6:2 F#6:2 E6:2 D6:4 E6:2 C#6:2 A5:2 C#6:2 E6:4 r:4', { arp: 'marimba', rate: 2, oct: 5, arpVel: 0.22, bass: 'x.......x...x...', drums: 'half' }),
    sec(['Em', 'A', 'F#m', 'Bm'], 'bell', 'G5:4 B5:2 E6:2 D6:4 B5:4 C#6:4 E6:2 A6:2 G6:4 E6:4 F#6:4 E6:2 C#6:2 A5:8 B5:2 C#6:2 D6:2 F#6:2 B5:8', { lead2: 'pluck', arp: 'arp', rate: 2, oct: 5, arpVel: 0.18, bass: 'x.......x...x...', drums: 'lofi' }),
    DR.lofi(4)),
  // Hearts Week: a slow, sweet groove.
  ev_hearts: theme(84, 0.2,
    sec(['Ebmaj7', 'Dm7', 'Cm7', 'F7'], 'bell', 'G5:4 Bb5:2 D6:2 G6:6 r:2 F6:4 D6:2 A5:2 C6:8 Eb6:4 D6:2 C6:2 G5:4 Bb5:4 A5:2 C6:2 Eb6:2 F6:2 A6:8', { pad: 'rhodes', bass: 'x.......x.....x.', drums: 'lofi' }),
    sec(['Gm7', 'Cm7', 'F7', 'Bbmaj7'], 'marimba', 'Bb5:4 D6:4 F6:4 D6:4 Eb6:6 D6:2 C6:8 A5:2 C6:2 Eb6:2 F6:2 Eb6:4 C6:4 D6:12 r:4', { pad: 'rhodes', arp: 'bell', rate: 4, oct: 5, arpVel: 0.15, bass: 'x.....x.x.......', drums: 'lofi' }),
    DR.half(4)),
});

const COMPILED = {};
function compiled(name) {
  if (!COMPILED[name]) COMPILED[name] = compile(SONGS[name]);
  return COMPILED[name];
}

// ------------------------------------------------------------ engine

export const TRACK_NAMES = Object.keys(SONGS);
// Compiles every song (throws on bad notes/chords); handy for tests.
export const checkSongs = () => TRACK_NAMES.map((n) => [n, compiled(n).bars.length]);

export function createMusic(ctx) {
  const MAX_VOICES = 56;
  let voices = 0;
  let level = 0.5;

  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.2;
  comp.connect(ctx.destination);
  const out = ctx.createGain();
  out.gain.value = level * 0.55;
  out.connect(comp);

  // Reverb: decaying stereo noise impulse.
  const verb = ctx.createConvolver();
  const len = Math.floor(ctx.sampleRate * 2.1);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  verb.buffer = ir;
  const verbOut = ctx.createGain();
  verbOut.gain.value = 0.32;
  verb.connect(verbOut).connect(out);

  // Tempo-synced dotted-eighth delay with darkened feedback.
  const delay = ctx.createDelay(2);
  const fb = ctx.createGain();
  fb.gain.value = 0.32;
  const fbf = ctx.createBiquadFilter();
  fbf.type = 'lowpass'; fbf.frequency.value = 2400;
  delay.connect(fbf).connect(fb).connect(delay);
  const delayOut = ctx.createGain();
  delayOut.gain.value = 0.22;
  fbf.connect(delayOut).connect(out);

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

  // ---------------------------------------------------------- voice helpers

  // Wires a voice's output gain to a track's buses and frees it when done.
  function finish(src, g, bus, send, stopAt) {
    g.connect(bus.dry);
    if (send) {
      const r = ctx.createGain(); r.gain.value = send * 0.5; g.connect(r); r.connect(bus.rev);
      const d = ctx.createGain(); d.gain.value = send * 0.35; g.connect(d); d.connect(bus.dly);
    }
    voices++;
    src.onended = () => { voices--; g.disconnect(); };
    src.stop(stopAt);
  }

  function osc(type, freq, t, detune = 0) {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.detune.value = detune;
    o.start(t);
    return o;
  }

  function env(t, a, peak, dec, sus, rel, end) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.setTargetAtTime(peak * sus, t + a, dec);
    g.gain.setTargetAtTime(0.0001, end, rel);
    return g;
  }

  const INST = {
    pluck(bus, t, m, dur, v, send) {
      const f = mtof(m), end = t + dur;
      const o1 = osc('sawtooth', f, t, -7), o2 = osc('square', f, t, 7);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 4;
      lp.frequency.setValueAtTime(600 + 4200 * v, t);
      lp.frequency.setTargetAtTime(700, t, 0.09);
      const g = env(t, 0.004, 0.11 * v, 0.12, 0.35, 0.08, end);
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      o2.stop(end + 0.5);
      finish(o1, g, bus, send, end + 0.5);
    },
    marimba(bus, t, m, dur, v, send) {
      const f = mtof(m);
      const o1 = osc('sine', f, t), o2 = osc('sine', f * 3.99, t), o3 = osc('triangle', f * 2, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.2 * v, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      const g2 = ctx.createGain();
      g2.gain.setValueAtTime(0.09 * v, t);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      const g3 = ctx.createGain();
      g3.gain.value = 0.25;
      o1.connect(g); o3.connect(g3).connect(g); o2.connect(g2).connect(g);
      o2.stop(t + 0.1); o3.stop(t + 0.6);
      finish(o1, g, bus, send, t + 0.6);
    },
    bell(bus, t, m, dur, v, send) {
      const f = mtof(m);
      const g = ctx.createGain();
      g.gain.value = 1;
      const parts = [[1, 0.16, 1.6], [2.76, 0.05, 0.6], [5.4, 0.025, 0.25], [2, 0.04, 1.0]];
      let first = null;
      for (const [r, a, d] of parts) {
        const o = osc('sine', f * r, t);
        const pg = ctx.createGain();
        pg.gain.setValueAtTime(0.0001, t);
        pg.gain.linearRampToValueAtTime(a * v, t + 0.004);
        pg.gain.exponentialRampToValueAtTime(0.0001, t + d);
        o.connect(pg).connect(g);
        if (!first) first = o; else o.stop(t + d + 0.05);
      }
      finish(first, g, bus, send, t + 1.7);
    },
    saw(bus, t, m, dur, v, send) {
      const f = mtof(m), end = t + dur * 0.95;
      const o1 = osc('sawtooth', f, t, -9), o2 = osc('sawtooth', f, t, 9);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 2;
      lp.frequency.setValueAtTime(900, t);
      lp.frequency.linearRampToValueAtTime(3200 * v + 800, t + 0.03);
      lp.frequency.setTargetAtTime(1600, t + 0.03, 0.15);
      const g = env(t, 0.01, 0.075 * v, 0.2, 0.7, 0.06, end);
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      o2.stop(end + 0.4);
      finish(o1, g, bus, send, end + 0.4);
    },
    brass(bus, t, m, dur, v, send) {
      const f = mtof(m), end = t + dur * 0.92;
      const o1 = osc('sawtooth', f, t, -5), o2 = osc('sawtooth', f * 0.5, t, 4);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 1;
      lp.frequency.setValueAtTime(500, t);
      lp.frequency.linearRampToValueAtTime(2600, t + 0.06);
      lp.frequency.setTargetAtTime(1800, t + 0.06, 0.2);
      const g = env(t, 0.04, 0.08 * v, 0.3, 0.8, 0.08, end);
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      o2.stop(end + 0.5);
      finish(o1, g, bus, send, end + 0.5);
    },
    strings(bus, t, m, dur, v, send) {
      const f = mtof(m), end = t + Math.min(dur, 0.14);
      const o1 = osc('sawtooth', f, t, -12), o2 = osc('sawtooth', f, t, 12);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 2300; lp.Q.value = 0.8;
      const g = env(t, 0.006, 0.07 * v, 0.06, 0.4, 0.04, end);
      o1.connect(lp); o2.connect(lp); lp.connect(g);
      o2.stop(end + 0.3);
      finish(o1, g, bus, send, end + 0.3);
    },
    arp(bus, t, m, dur, v, send) {
      const f = mtof(m), end = t + Math.min(dur, 0.1);
      const o = osc('square', f, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 3;
      lp.frequency.setValueAtTime(3800, t);
      lp.frequency.setTargetAtTime(900, t, 0.04);
      const g = env(t, 0.003, 0.05 * v, 0.05, 0.3, 0.03, end);
      o.connect(lp).connect(g);
      finish(o, g, bus, send, end + 0.25);
    },
    pad(bus, t, chord, dur, v, send) {
      const end = t + dur;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.022 * v, t + 0.45);
      g.gain.setTargetAtTime(0.0001, end - 0.05, 0.35);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1300; lp.Q.value = 0.5;
      lp.connect(g);
      let first = null;
      for (const m of chord) {
        for (const det of [-10, 10]) {
          const o = osc('sawtooth', mtof(m), t, det);
          o.connect(lp);
          if (!first) first = o; else o.stop(end + 1.6);
        }
      }
      finish(first, g, bus, send, end + 1.6);
    },
    rhodes(bus, t, chord, dur, v, send) {
      const end = t + dur;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05 * v, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.012 * v, t + 0.6);
      g.gain.setTargetAtTime(0.0001, end, 0.25);
      let first = null;
      for (const m of chord) {
        const f = mtof(m);
        const o = osc('sine', f, t);
        const o2 = osc('triangle', f * 2, t);
        const g2 = ctx.createGain(); g2.gain.value = 0.18;
        o.connect(g); o2.connect(g2).connect(g);
        o2.stop(end + 1.2);
        if (!first) first = o; else o.stop(end + 1.2);
      }
      finish(first, g, bus, send, end + 1.2);
    },
    bass(bus, t, m, dur, v) {
      const f = mtof(m), end = t + dur * 0.9;
      const o = osc('sawtooth', f, t), sub = osc('sine', f, t);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.Q.value = 6;
      lp.frequency.setValueAtTime(1900, t);
      lp.frequency.setTargetAtTime(320, t, 0.06);
      const g = env(t, 0.004, 0.11 * v, 0.1, 0.7, 0.03, end);
      const sg = env(t, 0.004, 0.16 * v, 0.2, 0.8, 0.03, end);
      o.connect(lp).connect(g);
      sub.connect(sg).connect(g);
      sub.stop(end + 0.2);
      finish(o, g, bus, 0, end + 0.2);
    },
  };

  function noiseHit(bus, t, { type, freq, q = 1, gain, decay, start = 0, send = 0 }) {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g);
    src.start(t, start + Math.random() * 0.4);
    finish(src, g, bus, send, t + decay + 0.05);
  }

  const DRUM = {
    k(bus, t, accent = 1) {
      const o = osc('sine', 150, t);
      o.frequency.exponentialRampToValueAtTime(44, t + 0.11);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.85 * accent, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.38);
      o.connect(g);
      finish(o, g, bus, 0, t + 0.4);
      noiseHit(bus, t, { type: 'highpass', freq: 3500, gain: 0.08 * accent, decay: 0.012 });
    },
    s(bus, t) {
      noiseHit(bus, t, { type: 'bandpass', freq: 1900, q: 0.7, gain: 0.22, decay: 0.17, send: 0.4 });
      const o = osc('triangle', 200, t);
      o.frequency.exponentialRampToValueAtTime(150, t + 0.08);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g);
      finish(o, g, bus, 0, t + 0.12);
    },
    c(bus, t) {
      for (let i = 0; i < 3; i++) noiseHit(bus, t + i * 0.011, { type: 'bandpass', freq: 1250, q: 1.2, gain: 0.13, decay: 0.03 });
      noiseHit(bus, t + 0.033, { type: 'bandpass', freq: 1150, q: 1, gain: 0.12, decay: 0.16, send: 0.6 });
    },
    r(bus, t) {   // soft rim / lofi snare
      noiseHit(bus, t, { type: 'bandpass', freq: 2600, q: 2, gain: 0.08, decay: 0.07, send: 0.3 });
      const o = osc('triangle', 420, t);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.07, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
      o.connect(g);
      finish(o, g, bus, 0, t + 0.06);
    },
    h(bus, t, accent = 1) { noiseHit(bus, t, { type: 'highpass', freq: 8200, gain: 0.05 * accent, decay: 0.04 }); },
    o(bus, t) { noiseHit(bus, t, { type: 'highpass', freq: 7600, gain: 0.045, decay: 0.24 }); },
    sh(bus, t, accent = 1) { noiseHit(bus, t, { type: 'bandpass', freq: 6200, q: 1.2, gain: 0.025 * accent, decay: 0.05 }); },
  };

  // ---------------------------------------------------------- tracks

  let current = null;       // { name, song, data, bus, step, next, stopAt }
  const fading = [];
  let previous = null;      // where the victory stinger returns to
  let timer = null;

  function makeBus() {
    const dry = ctx.createGain(), rev = ctx.createGain(), dly = ctx.createGain();
    dry.connect(out); rev.connect(verb); dly.connect(delay);
    return { dry, rev, dly, all: [dry, rev, dly] };
  }

  function fadeBus(bus, from, to, t, dur) {
    for (const g of bus.all) {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(from, t);
      g.gain.linearRampToValueAtTime(to, t + dur);
    }
  }

  function start(name, fade = 1.5) {
    const now = ctx.currentTime;
    if (current) {
      fadeBus(current.bus, current.bus.dry.gain.value, 0, now, fade);
      current.stopAt = now + fade + 0.1;
      fading.push(current);
      current = null;
    }
    if (!name) return;
    const song = SONGS[name];
    const bus = makeBus();
    fadeBus(bus, 0, 1, now, fading.length ? fade : 0.6);
    delay.delayTime.setTargetAtTime((60 / song.bpm) * 0.75, now, 0.05);
    current = { name, song, data: compiled(name), bus, step: 0, next: now + 0.08 };
    if (!timer) timer = setInterval(tick, 25);
  }

  function schedule(tr) {
    const s16 = 60 / tr.song.bpm / 4;
    const now = ctx.currentTime;
    if (tr.next < now - 0.2) tr.next = now + 0.05;   // tab was asleep: skip ahead
    const bars = tr.data.bars;
    while (tr.next < now + 0.12) {
      const barIdx = Math.floor(tr.step / 16);
      if (barIdx >= bars.length) {
        if (tr.song.once) { tr.done = true; return; }
        tr.step = tr.data.loopBar * 16;
        continue;
      }
      const pos = tr.step % 16;
      const swing = pos % 2 === 1 ? (tr.song.swing ?? 0) * s16 : 0;
      const t = tr.next + swing;
      if (level > 0.001) {
        for (const ev of bars[barIdx].steps[pos]) {
          if (ev.d) {
            if (ev.d !== 'k' && voices > MAX_VOICES) continue;
            const accent = pos % 4 === 0 ? 1 : 0.7;
            DRUM[ev.d](tr.bus, ev.d === 'h' || ev.d === 'sh' ? t : tr.next, accent);
          } else {
            if (voices > MAX_VOICES && (ev.extra || voices > MAX_VOICES + 16)) continue;
            const fn = INST[ev.i];
            if (ev.chord) fn(tr.bus, tr.next, ev.chord, ev.len * s16, ev.v, ev.send ?? 0);
            else fn(tr.bus, tr.next, ev.m, ev.len * s16, ev.v, ev.send ?? 0);
          }
        }
      }
      tr.next += s16;
      tr.step++;
    }
  }

  function tick() {
    const now = ctx.currentTime;
    if (current) {
      schedule(current);
      if (current.done) {
        // One-shot finished: let its tail ring, then go back.
        const back = previous;
        current.stopAt = now + 3;
        fading.push(current);
        current = null;
        previous = null;
        if (back) start(back, 1.5);
      }
    }
    for (let i = fading.length - 1; i >= 0; i--) {
      const f = fading[i];
      if (now >= f.stopAt) {
        // Disconnect after tails die out (voices already stopped by then).
        setTimeout(() => { for (const g of f.bus.all) g.disconnect(); }, 2500);
        fading.splice(i, 1);
      } else if (!f.done) schedule(f);
    }
    if (!current && !fading.length) { clearInterval(timer); timer = null; }
  }

  return {
    play(name) {
      if (name && !SONGS[name]) name = null;
      if ((current?.name ?? null) === name) return;
      if (name && SONGS[name].once) previous = current && !current.song.once ? current.name : previous;
      else previous = null;
      start(name);
    },
    stop() { start(null); },
    setLevel(v) {
      level = v;
      out.gain.setTargetAtTime(v * 0.55, ctx.currentTime, 0.05);
    },
    get track() { return current?.name ?? null; },
  };
}
