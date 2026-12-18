// Sprites des défenses + sprites génériques par archétype (repli si une unité n'a pas de dessin).
// Codes : 'o' contour, '#' couleur de l'ère, '+' reflet, '*' ombre, 'w' blanc, 'r' rouge, '.' vide.
import { paintRows } from './unitSprites.js';

export const SPRITES = {
  // ---------- Défenses (orientées vers la droite) ----------
  t_pare_feu: [[ // mur de briques en feu + canon
    '....r......',
    '...rwr.....',
    'ooooooo....',
    'o#+#o#+oooo',
    'ooooooooo+o',
    'o+#o#+#oooo',
    'ooooooo....',
    'o*#*o*#o...',
    'ooooooo....',
  ]],
  t_antivirus: [[ // bouclier à croix + canon
    '.ooooooo....',
    'o+++++++o...',
    'o++owo++oooo',
    'o+owwwo+o++o',
    'o++owo++oooo',
    '.o+++++o....',
    '..o***o.....',
    '...ooo......',
  ]],
  t_ids_ips: [[ // œil-radar sur pied
    '..ooooo....',
    '.o+++++o...',
    'o++ooo++o..',
    'o+owwro+ooo',
    'o++ooo++o+o',
    '.o+++++oooo',
    '..ooooo....',
    '...o*o.....',
    '..ooooo....',
  ]],
  t_honeypot: [[ // pot de miel
    '.oooooo...',
    'o++++++o..',
    '.o####o...',
    'o##ww##o..',
    'o#+#####o.',
    'o#######o.',
    'o*******o.',
    '.oooooo...',
  ]],
  t_proxy: [[ // relais à dôme
    '...o+o....',
    '....o.....',
    '...ooo....',
    '..o+++o...',
    '.o+#w#+o..',
    'o+#####+o.',
    'o*******o.',
    'ooooooooo.',
    '.o.....o..',
  ]],

  // ---------- Paquet de données (bonus sur la voie) ----------
  cache: [[
    '..oooooooo..',
    '.o++++++++o.',
    'o++oooooo++o',
    'o+o#w##w#o+o',
    'o+o######o+o',
    'o+o#w##w#o+o',
    'o++oooooo++o',
    'o*########*o',
    '.o********o.',
    '..oooooooo..',
  ]],

  // ---------- Repli par archétype ----------
  rapide: [[
    '..ooooooo..',
    '.o#######o.',
    'o#+#####+#o',
    'o##+###+##o',
    'o###+#+###o',
    'o####+####o',
    '.ooooooooo.',
  ]],
  tank: [[
    '..oooooooooo..',
    '.o##########o.',
    'o#++++++++++#o',
    'o#+********+#o',
    'o#+*wo**wo*+#o',
    'o#+********+#o',
    'o#++++++++++#o',
    '.oooooooooooo.',
  ]],
  distance: [[
    '.+.......+.',
    '+..+...+..+',
    '+.+..o..+.+',
    '.+...#...+.',
    '....o#o....',
    '...o###o...',
    '..o#+++#o..',
    '...ooooo...',
  ]],
  elite: [[
    '......oooo..',
    '.....o#++#o.',
    '....o#+w+#o.',
    '...o##+++#o.',
    '..o###oooo..',
    '.o##+#o.....',
    'o#+###oooo..',
    '.o#####++#o.',
    '..oooooooo..',
  ]],
};

const cache = new Map();

// Rend un sprite dans un canvas hors-écran mis en cache (couleur + miroir).
export function getSprite(name, frame, color, light, flip) {
  const frames = SPRITES[name] ?? SPRITES.rapide;
  const f = frame % frames.length;
  const key = `${name}|${f}|${color}|${light}|${flip}`;
  let c = cache.get(key);
  if (!c) {
    c = paintRows(frames[f], color, light, flip);
    cache.set(key, c);
  }
  return c;
}
