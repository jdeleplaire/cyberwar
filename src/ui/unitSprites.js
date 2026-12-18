// Sprites des 32 unités, tournés vers la droite.
// Codes : 'o' contour, '#' couleur de l'ère, '+' reflet, '*' ombre, 'w' blanc, 'r' rouge, '.' vide.
// "move" choisit l'animation générée automatiquement sous le corps :
//   legs (deux pattes), wheels (roues), hover (lévitation + ombre au sol), crawl (reptation).
// Pour remplacer par des PNG : renvoyer une image depuis buildUnitSprite().

export const UNIT_SPRITES = {
  // ---------- Ère 1 : ARPANET ----------
  paquet_perdu: { move: 'legs', body: [
    '.oooooooooo.',
    'o++++++++++o',
    'o+#++++++#+o',
    'o*##++++##*o',
    'o*#w#++#w#*o',
    'o*#o#++#o#*o',
    'o**######**o',
    '.oooooooooo.',
  ] },
  boucle_routage: { move: 'wheels', body: [
    '....oooooo.o..',
    '..oo++++++oo+o',
    '.o++######+++o',
    'o+#oo....oo#o.',
    'o+o........o..',
    'o#o...ww...o#o',
    'o#o...wo...o*o',
    'o*#oo....oo#*o',
    '.o*##oooo##*o.',
    '..oo******oo..',
    '....oooooo....',
  ] },
  ping: { move: 'legs', body: [
    '+.........+',
    '.+..ooo..+.',
    '+..o+++o..+',
    '.+.o#w#o.+.',
    '....o#o....',
    '...o###o...',
    '..o#+++#o..',
    '..o#*#*#o..',
    '..o#####o..',
    '...ooooo...',
  ] },
  ver_morris: { move: 'crawl', body: [
    '...........oooo.',
    '..........o+++#o',
    '.........o+w+o#o',
    '.........o+wo##o',
    '....oooo.o####o.',
    '...o++++oo###o..',
    '..o+####+o##o...',
    '.o+#****#+#o....',
    'o+#*oooo*##o....',
    'o#*o....o*o.....',
    '.oo......o......',
  ] },

  // ---------- Ère 2 : Minitel ----------
  spam_telematique: { move: 'hover', body: [
    '.ooooooooo..',
    'o+++++++++o.',
    'o+*****++w+o',
    'o+++++++oo+o',
    'o+*****+++#o',
    'o+++++++++#o',
    'o+****+++##o',
    'o+++++++###o',
    '.ooooooooooo',
  ] },
  virus_disquette: { move: 'legs', body: [
    'oooooooooooooo',
    'o*#oooooooo#*o',
    'o*#o++++++o#*o',
    'o*#o+oo+++o#*o',
    'o*#oooooooo#*o',
    'o*##########*o',
    'o*#wwo##wwo#*o',
    'o*#wro##wro#*o',
    'o*##########*o',
    'o**oooooooo**o',
    'o**o++++++o**o',
    'oooooooooooooo',
  ] },
  pirate_3615: { move: 'legs', body: [
    '...oooo.....',
    '..o####o....',
    '.o##**##o...',
    '.o#*ww*#o...',
    '.o#*ro*#o...',
    '..o####o....',
    '.o######oooo',
    'o##++##o+++o',
    'o#++++#o+w+o',
    'o#++++#oooo.',
    '.oooooo.....',
  ] },
  phreaker: { move: 'legs', body: [
    'oooo......oooo',
    'o++#o....o#++o',
    'o+##oooooo##+o',
    '.o##########o.',
    '..oo######oo..',
    '...o#*ww*#o...',
    '..o##*ro*##o..',
    '.o####**####o.',
    'o#++++++++++#o',
    'o#+w+w+w+w+#+o',
    'o#++++++++++#o',
    '.oooooooooooo.',
  ] },

  // ---------- Ère 3 : Modem 56k ----------
  ver: { move: 'crawl', body: [
    '.......ooooo.',
    '......o+++++o',
    '......o+wo++o',
    '..oooo.o###o.',
    '.o####oo##o..',
    'o#*##*#o#o...',
    'o*#oo#*#o....',
    '.oo..ooo.....',
  ] },
  cheval_troie: { move: 'wheels', body: [
    '.........ooo..',
    '........o##+o.',
    '.......o#w#+o.',
    '.......o###oo.',
    '.oooooo####o..',
    'o+++++++###o..',
    'o#*#*#*#*##o..',
    'o##########o..',
    'o*#*#*#*#*#o..',
    '.oooooooooo...',
  ] },
  popup_bombe: { move: 'legs', body: [
    'oooooooooooo',
    'o**********o',
    'o*ww*oooooo.',
    'oooooooooooo',
    'o++++++++++o',
    'o+..ooro..+o',
    'o+.o####o.+o',
    'o+.o#w##o.+o',
    'o+..oooo..+o',
    'oooooooooooo',
  ] },
  iloveyou: { move: 'hover', body: [
    '..oooo..oooo..',
    '.o++++oo++++o.',
    'o++ww++++ww++o',
    'o+#wo#++#wo#+o',
    'o+##########+o',
    'o+####**####+o',
    '.o##########o.',
    '..o########o..',
    '...o######o...',
    '....o####o....',
    '.....o##o.....',
    '......oo......',
  ] },

  // ---------- Ère 4 : ADSL ----------
  phishing: { move: 'hover', body: [
    '.......oo....',
    '......o+o....',
    '.oooooo+ooooo',
    'o#++++++++#o.',
    'o##+#####w#oo',
    'oo###****#r#o',
    'o##########o.',
    'o#*****###o..',
    '.ooooooooo...',
  ] },
  botnet_zombie: { move: 'legs', body: [
    '.oooooooooooo.',
    'o############o',
    'o#oooooooooo#o',
    'o#o+w+++w++o#o',
    'o#o+r+++r++o#o',
    'o#o++oooo++o#o',
    'o#oooooooooo#o',
    'o############o',
    '.oooo####oooo.',
    '....o####o....',
    '..oo######oo..',
    '.o##*oooo*##o.',
  ] },
  spyware: { move: 'legs', body: [
    '...oooooo...',
    '..o******o..',
    'oooooooooooo',
    '.o++++++++o.',
    'o++oooooo++o',
    'o+o#wwww#o+o',
    'o+o#wooo#o+o',
    'o++oooooo++o',
    '.o++++++++o.',
    '..oooooooo..',
  ] },
  rootkit: { move: 'crawl', body: [
    '......ooooooo...',
    '....oo#######o..',
    '...o##+++####wo.',
    '..o#++++####oro.',
    '.o#++######**o..',
    'o#+#######***o..',
    'o##*#*#*#****o..',
    '.o*o*o*o*o*oo...',
    '..o.o.o.o.o.....',
  ] },

  // ---------- Ère 5 : Fibre ----------
  ddos: { move: 'hover', body: [
    'o..oooo..o',
    '.oo####oo.',
    '.o#+ww+#o.',
    '.o#+wo+#o.',
    '..o####o..',
    'o..oooo..o',
  ] },
  ransomware: { move: 'wheels', body: [
    '....oooooo....',
    '...o++++++o...',
    '..o+oooooo+o..',
    '..o+o....o+o..',
    'oooooooooooooo',
    'o############o',
    'o#++++oo++++#o',
    'o#+++o##o+++#o',
    'o#++++oo++++#o',
    'o#+++++o++++#o',
    'o************o',
    'oooooooooooooo',
  ] },
  injection_sql: { move: 'legs', body: [
    '..........o.',
    '.........o+o',
    'oooooooooo+o',
    'o++++++++#oo',
    'o+**+**++#ow',
    'o++++++++#oo',
    'oooooooooo+o',
    '.........o+o',
    '..........o.',
  ] },
  apt: { move: 'crawl', body: [
    '..........oooooo',
    '.........o######o',
    '........o#ww#**o.',
    '........o#ro#o...',
    '.ooo....o####o...',
    'o###o..o####o....',
    'o#*##oo###*#o....',
    '.o*#######*o.....',
    '..oo*###**o......',
    '....ooooo........',
  ] },

  // ---------- Ère 6 : Laser ----------
  zero_day: { move: 'legs', body: [
    '..oooooooo..',
    '.o++++++++o.',
    'o++++++++++o',
    'o+ooo++ooo+o',
    'o+orr++orr+o',
    'o+ooo++ooo+o',
    'o++++oo++++o',
    '.o+o+o+o+o+o',
    '..oooooooooo',
  ] },
  firmware_piege: { move: 'legs', body: [
    '.o.o.o.o.o.o..',
    'oooooooooooooo',
    'o************o',
    'o*##########*o',
    'o*#+++++++w#*o',
    'o*#+oooo++r#*o',
    'o*#++++++++#*o',
    'o*##########*o',
    'o************o',
    'oooooooooooooo',
  ] },
  eblouisseur: { move: 'legs', body: [
    '...ooooo....',
    '..o#####o...',
    '.o#+ooo+#ooo',
    '.o#owww+#+++',
    '.o#owww+#+++',
    '.o#+ooo+#ooo',
    '..o#####o...',
    '...o###o....',
    '..o#####o...',
    '..ooooooo...',
  ] },
  deepfake: { move: 'hover', body: [
    '...oooooooo...',
    '..o++++++++o..',
    '.o++++++++++o.',
    'o+++ooo++ooo+o',
    'o++owwo++owwoo',
    'o+++ooo++ooo+o',
    'o++++++++++++o',
    'o+++o++++o+++o',
    '.o+++oooo+++o.',
    '..o++++++++o..',
    '...o******o...',
    '....oooooo....',
  ] },

  // ---------- Ère 7 : Satellite ----------
  spoofing_gps: { move: 'hover', body: [
    '..oooooo..',
    '.o######o.',
    'o##oooo##o',
    'o#o+ww+o#o',
    'o#o+wo+o#o',
    'o##oooo##o',
    '.o######o.',
    '..o####o..',
    '...o##o...',
    '....oo....',
  ] },
  debris_orbital: { move: 'wheels', body: [
    '....oooooo....',
    '..oo**####oo..',
    '.o***######+o.',
    'o**##*####++#o',
    'o*###**##+++#o',
    'o*####**###w#o',
    'o**###*####r#o',
    '.o**####*###o.',
    '..oo***###oo..',
    '....oooooo....',
  ] },
  brouilleur: { move: 'hover', body: [
    '.....+.+.....',
    '....+.o.+....',
    '.......o.....',
    '..ooooooooo..',
    '.o+++++++++o.',
    'o++#######++o',
    '.o#########o.',
    '..ooo#w#ooo..',
    '....o###o....',
    '...o.ooo.o...',
  ] },
  ia_offensive: { move: 'legs', body: [
    '.....oo.......',
    '....o++o......',
    '.....oo.......',
    '..oooooooooo..',
    '.o##########o.',
    'o##oooooooo##o',
    'o#o+ww++ww+o#o',
    'o#o+rr++rr+o#o',
    'o##oooooooo##o',
    'o###o####o###o',
    '.o##########o.',
    '..o*o####o*o..',
    '.o**o####o**o.',
    '.oooo####oooo.',
  ] },

  // ---------- Ère 8 : Quantique ----------
  bit_quantique: { move: 'hover', body: [
    '....ooo....',
    '..oo+w+oo..',
    '.o+++o+++o.',
    'o++++o++++o',
    'o#+++o+++#o',
    'o##oooooo#o',
    'o#########o',
    '.o#######o.',
    '..oo###oo..',
    '....ooo....',
  ] },
  superposition: { move: 'hover', body: [
    'oooooo.oooooo',
    'o++++o.o++++o',
    'o+##+o.o+##+o',
    'o+##+ooo+##+o',
    'o++++owo++++o',
    'o+##+ooo+##+o',
    'o+##+o.o+##+o',
    'o++++o.o++++o',
    'o+##+o.o+##+o',
    'o++++o.o++++o',
    'oooooo.oooooo',
  ] },
  shor: { move: 'hover', body: [
    'o...ooo...o',
    'o+..o+o..+o',
    '.o+.o+o.+o.',
    '..o+o+o+o..',
    '...ooooo...',
    '....o+o....',
    '....o+o....',
    '...oo+oo...',
    '..o+++++o..',
    '..ooooooo..',
  ] },
  singularite: { move: 'hover', body: [
    '.....oooooo.....',
    '...oo******oo...',
    '++o**oooooo**o++',
    '.+o*oo....oo*o+.',
    'o+oo..wwww..oo+o',
    'o+o..wooooww.o+o',
    'o+oo..wwww..oo+o',
    '.+o*oo....oo*o+.',
    '++o**oooooo**o++',
    '...oo******oo...',
    '.....oooooo.....',
  ] },
};

// ---------- Construction des images ----------

function pad(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(w, '.'));
}

function setChar(row, x, ch) {
  if (x < 0 || x >= row.length) return row;
  return row.slice(0, x) + ch + row.slice(x + 1);
}

// Ajoute sous le corps les lignes de locomotion pour la frame demandée (0 ou 1).
function withLocomotion(body, move, frame) {
  const w = body[0].length;
  const blank = '.'.repeat(w);
  const L = Math.round(w * 0.3);
  const R = Math.round(w * 0.68);
  if (move === 'legs') {
    // Pattes colorées (le contour noir disparaîtrait sur les fonds sombres).
    const step = frame === 0 ? 1 : -1; // pattes écartées puis rapprochées
    const r1 = setChar(setChar(blank, L, '*'), R, '*');
    const r2 = setChar(setChar(blank, L - step, '#'), R + step, '#');
    return [...body, r1, r2];
  }
  if (move === 'wheels') {
    const hub = frame === 0 ? 'w' : '+';
    let r1 = blank;
    let r2 = blank;
    for (const c of [L, R]) {
      r1 = setChar(setChar(setChar(r1, c - 1, '*'), c, hub), c + 1, '*');
      r2 = setChar(r2, c, '*');
    }
    return [...body, r1, r2];
  }
  if (move === 'crawl' && frame === 1) {
    const last = body[body.length - 1];
    return [...body.slice(0, -1), '.' + last.slice(0, -1)];
  }
  return body; // hover : animé par le rendu (lévitation)
}

const cache = new Map();

export function darken(hex, k = 0.45) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.round(v * (1 - k)).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

// Dessine une grille de caractères dans un canvas (couleurs ou teinte unique).
export function paintRows(rows, main, light, flip, tint = null) {
  rows = pad(rows);
  const h = rows.length;
  const w = rows[0].length;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const colors = tint
    ? { o: '#000000', '#': tint, '+': tint, '*': tint, w: '#ffffff', r: tint }
    : { o: '#000000', '#': main, '+': light, '*': darken(main), w: '#ffffff', r: '#ff3355' };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.' || ch === ' ') continue;
      ctx.fillStyle = colors[ch] ?? main;
      ctx.fillRect(flip ? w - 1 - x : x, y, 1, 1);
    }
  }
  return c;
}

export function hasUnitSprite(id) {
  return !!UNIT_SPRITES[id.replace(/__mini$/, '')];
}

export function unitMove(id) {
  return UNIT_SPRITES[id.replace(/__mini$/, '')]?.move ?? 'legs';
}

// Image d'une unité (mise en cache). tint : couleur unique (flash blanc, gel…).
export function buildUnitSprite(id, frame, main, light, flip, tint = null) {
  const key = `${id}|${frame}|${main}|${light}|${flip}|${tint}`;
  let c = cache.get(key);
  if (c) return c;
  const def = UNIT_SPRITES[id.replace(/__mini$/, '')];
  c = paintRows(withLocomotion(def.body, def.move, frame & 1), main, light, flip, tint);
  cache.set(key, c);
  return c;
}
