// Sprites pixel art définis en texte : facile à retoucher ou à remplacer par des PNG.
// '#' = couleur principale, '+' = couleur claire, 'o' = contour sombre, '.' = transparent.
export const SPRITES = {
  rapide: [ // Paquet perdu : une enveloppe sur pattes
    [
      '..ooooooo..',
      '.o#######o.',
      'o#+#####+#o',
      'o##+###+##o',
      'o###+#+###o',
      'o####+####o',
      '.ooooooooo.',
      '..o.....o..',
      '.o.......o.',
    ],
    [
      '..ooooooo..',
      '.o#######o.',
      'o#+#####+#o',
      'o##+###+##o',
      'o###+#+###o',
      'o####+####o',
      '.ooooooooo.',
      '...o...o...',
      '...o...o...',
    ],
  ],
  tank: [ // Boucle de routage : flèche circulaire blindée
    [
      '....oooooo....',
      '..oo######oo..',
      '.o##++++++##o.',
      'o#+#oooooo#+#o',
      'o#+o......o#+o',
      'o#+o......o#+o',
      'o#+o...o..o#+o',
      'o#+#o..oo.o#+o',
      '.o#+#oo#+o#+o.',
      '..o##++++##o..',
      '...oooooooo...',
      '..oo......oo..',
    ],
    [
      '....oooooo....',
      '..oo######oo..',
      '.o##++++++##o.',
      'o#+#oooooo#+#o',
      'o#+o......o#+o',
      'o#+o......o#+o',
      'o#+o...o..o#+o',
      'o#+#o..oo.o#+o',
      '.o#+#oo#+o#+o.',
      '..o##++++##o..',
      '...oooooooo...',
      '...oo....oo...',
    ],
  ],
  distance: [ // Ping : antenne qui émet des ondes
    [
      '.+.......+.',
      '+..+...+..+',
      '+.+..o..+.+',
      '.+...#...+.',
      '....o#o....',
      '...o###o...',
      '..o#+++#o..',
      '..o#+#+#o..',
      '..o#+++#o..',
      '...ooooo...',
      '...o...o...',
      '..o.....o..',
    ],
    [
      '...........',
      '...+...+...',
      '..+..o..+..',
      '.....#.....',
      '....o#o....',
      '...o###o...',
      '..o#+++#o..',
      '..o#+#+#o..',
      '..o#+++#o..',
      '...ooooo...',
      '...o...o...',
      '...o...o...',
    ],
  ],
  // ---------- Défenses (orientées vers la droite) ----------
  t_pare_feu: [[ // mur de briques + canon
    'oooooooo..',
    'o#+#o#+o..',
    'oooooooooo',
    'o+#o#+#o+o',
    'oooooooooo',
    'o#+#o#+o..',
    'oooooooo..',
  ]],
  t_antivirus: [[ // bouclier à croix + canon
    'ooooooo...',
    'o#####o...',
    'o##+##ooooo',
    'o#+++#o+++o',
    'o##+##ooooo',
    '.o###o....',
    '..ooo.....',
  ]],
  t_ids_ips: [[ // œil / radar
    '..ooooo...',
    '.o#####o..',
    'o##ooo##o.',
    'o#o+++o#oo',
    'o##ooo##o.',
    '.o#####o..',
    '..ooooo...',
  ]],
  t_honeypot: [[ // pot de miel
    '.oooooo...',
    'o++++++o..',
    '.o####o...',
    'o##+###o..',
    'o#+####o..',
    'o######o..',
    '.oooooo...',
  ]],
  t_proxy: [[ // relais / dôme
    '...ooo....',
    '..o+++o...',
    '.o+###+o..',
    'o+#####+o.',
    'o#######o.',
    'ooooooooo.',
    '.o.....o..',
  ]],
  elite: [ // Ver de Morris (étape 2)
    [
      '......oooo..',
      '.....o#++#o.',
      '....o#+o+#o.',
      '...o##+++#o.',
      '..o###oooo..',
      '.o##+#o.....',
      'o##+##o.....',
      'o#+###oooo..',
      '.o#####++#o.',
      '..oooooooo..',
    ],
  ],
};

const cache = new Map();

// Rend un sprite dans un canvas hors-écran mis en cache (couleur + miroir + flash).
export function getSprite(name, frame, color, light, flip) {
  const frames = SPRITES[name] ?? SPRITES.rapide;
  const rows = frames[frame % frames.length];
  const key = `${name}|${frame % frames.length}|${color}|${light}|${flip}`;
  let c = cache.get(key);
  if (c) return c;
  const h = rows.length;
  const w = rows[0].length;
  c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const colors = { '#': color, '+': light, o: '#000000' };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch === '.') continue;
      ctx.fillStyle = colors[ch] ?? color;
      ctx.fillRect(flip ? w - 1 - x : x, y, 1, 1);
    }
  }
  cache.set(key, c);
  return c;
}
