// Une fonction de dessin par ère ("baseSprite" dans eras.json).
// Chaque fonction dessine la base du joueur de GAUCHE, en coordonnées locales :
// x de 0 à 48 environ, y vers le haut depuis le sol (g = ordonnée du sol).
// La base de droite est obtenue par symétrie (voir Renderer#drawBase).
// Pour remplacer par des images : faire renvoyer un drawImage ici.

export const BASE_WIDTH = 48;

function px(ctx, color, x, y, w = 1, h = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function frame(ctx, d, x, y, w, h, fill = d.pal.bg) {
  px(ctx, '#000', x - 1, y - 1, w + 2, h + 2);
  px(ctx, d.flash ? '#fff' : d.c, x, y, w, h);
  px(ctx, fill, x + 2, y + 2, w - 4, h - 4);
}

export function pixelCircle(ctx, cx, cy, r, color) {
  ctx.fillStyle = color;
  for (let i = -r; i <= r; i++) {
    const h = Math.round(Math.sqrt(r * r - i * i));
    ctx.fillRect(cx - h, cy + i, 1, 1);
    ctx.fillRect(cx + h, cy + i, 1, 1);
    ctx.fillRect(cx + i, cy - h, 1, 1);
    ctx.fillRect(cx + i, cy + h, 1, 1);
  }
}

function leds(ctx, d, x, y, cols, rows, step, speed = 3, seed = 0) {
  for (let r = 0; r < rows; r++) {
    for (let i = 0; i < cols; i++) {
      const on = ((d.t >> speed) * 7 + i * 13 + r * 31 + seed + d.side * 5) % 5 < 2;
      px(ctx, on ? d.l : d.pal.accent, x + i * step, y + r * step, 2, 2);
    }
  }
}

// 1. ARPANET : armoire IMP à bandes magnétiques
function imp(ctx, d) {
  const g = d.g;
  const y0 = g - 72;
  frame(ctx, d, 4, y0, 40, 72);
  for (let i = 0; i < 2; i++) {
    const cx = 15 + i * 18;
    const cy = y0 + 13;
    pixelCircle(ctx, cx, cy, 7, d.c);
    pixelCircle(ctx, cx, cy, 2, d.l);
    const a = (d.t / 12) * (i ? -1 : 1);
    px(ctx, d.l, Math.round(cx + Math.cos(a) * 5), Math.round(cy + Math.sin(a) * 5));
    px(ctx, d.l, Math.round(cx - Math.cos(a) * 5), Math.round(cy - Math.sin(a) * 5));
  }
  leds(ctx, d, 10, y0 + 28, 6, 3, 5);
  for (let i = 0; i < 4; i++) px(ctx, d.pal.accent, 10, y0 + 48 + i * 3, 28, 1);
  d.label('IMP', 17, y0 + 62);
}

// 2. Minitel : central téléphonique + terminal Minitel
function minitel(ctx, d) {
  const g = d.g;
  frame(ctx, d, 2, g - 80, 20, 80);                 // central
  leds(ctx, d, 6, g - 74, 3, 8, 4, 4);
  for (let i = 0; i < 5; i++) px(ctx, d.pal.accent, 6, g - 38 + i * 6, 12, 2);
  px(ctx, d.pal.accent, 20, g - 14, 8, 14);        // table
  px(ctx, d.c, 18, g - 16, 30, 2);
  // Minitel : coque, écran, clavier rabattable
  px(ctx, '#000', 23, g - 45, 26, 30);
  px(ctx, d.flash ? '#fff' : d.c, 24, g - 44, 24, 28);
  px(ctx, '#111', 26, g - 42, 20, 15);
  const blink = (d.t >> 5) % 2;
  px(ctx, d.l, 28, g - 39, 10, 1);
  px(ctx, d.l, 28, g - 36, 6 + ((d.t >> 4) % 8), 1);
  if (blink) px(ctx, d.l, 28, g - 32, 3, 2);
  px(ctx, d.pal.accent, 26, g - 25, 20, 6);
  for (let i = 0; i < 5; i++) px(ctx, d.l, 27 + i * 4, g - 24, 2, 1);
  d.label('3615', 27, g - 10);
}

// 3. Modem 56k : PC tour, écran cathodique, modem externe qui clignote
function modem(ctx, d) {
  const g = d.g;
  frame(ctx, d, 2, g - 54, 18, 54);                // tour
  px(ctx, d.pal.accent, 5, g - 48, 12, 3);         // lecteur CD
  px(ctx, d.pal.accent, 5, g - 42, 12, 2);         // disquette
  px(ctx, (d.t >> 4) % 3 ? d.l : d.pal.accent, 6, g - 8, 2, 2);
  frame(ctx, d, 4, g - 64, 16, 8);                 // modem sur la tour
  for (let i = 0; i < 5; i++) px(ctx, ((d.t >> 1) + i * 3) % 7 < 3 ? d.l : '#222', 6 + i * 3, g - 61, 1, 2);
  px(ctx, d.c, 22, g - 22, 26, 2);                 // bureau
  px(ctx, d.pal.accent, 24, g - 20, 2, 20);
  px(ctx, d.pal.accent, 44, g - 20, 2, 20);
  frame(ctx, d, 24, g - 46, 24, 22, '#0a1a3a');    // écran
  px(ctx, '#3a6ea5', 27, g - 43, 18, 14);
  px(ctx, '#ddd', 28 + ((d.t >> 3) % 12), g - 38, 4, 3); // fenêtre qui pop
  px(ctx, d.c, 32, g - 24, 8, 2);
}

// 4. ADSL : DSLAM + box avec antenne
function adsl(ctx, d) {
  const g = d.g;
  frame(ctx, d, 2, g - 86, 22, 86);                // DSLAM
  for (let r = 0; r < 9; r++) {
    px(ctx, d.pal.accent, 5, g - 81 + r * 9, 16, 6);
    leds(ctx, d, 6, g - 80 + r * 9, 4, 1, 4, 2, r * 3);
  }
  frame(ctx, d, 26, g - 20, 22, 12);               // box
  px(ctx, d.c, 44, g - 32, 2, 12);                 // antenne
  pixelCircle(ctx, 45, g - 33, 1, d.l);
  leds(ctx, d, 29, g - 16, 4, 1, 4, 2);
  px(ctx, d.c, 24, g - 4, 24, 1);                  // câble vers le DSLAM
  if ((d.t >> 3) % 2) pixelCircle(ctx, 45, g - 33, 4, d.pal.accent);
}

// 5. Fibre : baie de brassage avec jarretières lumineuses
function fibre(ctx, d) {
  const g = d.g;
  frame(ctx, d, 2, g - 96, 44, 96);
  const cols = ['#00f0ff', '#ff00c8', '#ffe066', '#7dff5a'];
  for (let r = 0; r < 8; r++) {
    const y = g - 90 + r * 11;
    px(ctx, d.pal.accent, 6, y, 36, 4);
    for (let i = 0; i < 8; i++) px(ctx, (i + r + (d.t >> 4)) % 3 ? '#000' : d.l, 7 + i * 4, y + 1, 2, 2);
    // jarretières qui pendent
    const c = cols[(r + d.side) % 4];
    const pulse = ((d.t >> 1) + r * 5) % 24;
    for (let k = 0; k < 6; k++) px(ctx, k === pulse % 6 ? '#fff' : c, 9 + r * 4 + k, y + 5 + (k > 2 ? 5 - k : k), 1, 1);
  }
  d.label('NRO', 17, g - 8);
}

// 6. Laser : tour à liaison optique en espace libre
function laser(ctx, d) {
  const g = d.g;
  frame(ctx, d, 4, g - 16, 40, 16);                // local technique
  for (let y = g - 100; y < g - 16; y += 6) {      // pylône en treillis
    px(ctx, d.c, 16, y, 1, 6);
    px(ctx, d.c, 30, y, 1, 6);
    for (let k = 0; k < 6; k++) px(ctx, d.pal.accent, 17 + Math.round((k * 13) / 6), y + k, 1, 1);
    px(ctx, d.c, 16, y, 15, 1);
  }
  frame(ctx, d, 18, g - 110, 18, 10);              // tête émettrice
  pixelCircle(ctx, 34, g - 105, 3, d.l);
  const phase = d.t % 90;
  if (phase < 20) {                                // pulsation du faisceau
    const len = 10 + phase * 3;
    px(ctx, d.l, 38, g - 105, len, 1);
    px(ctx, d.c, 38, g - 106, Math.round(len * 0.6), 1);
  }
  leds(ctx, d, 9, g - 11, 7, 1, 5, 3);
}

// 7. Satellite : station sol + constellation en orbite basse
function satellite(ctx, d) {
  const g = d.g;
  frame(ctx, d, 2, g - 24, 44, 24);
  leds(ctx, d, 6, g - 19, 8, 2, 5, 3);
  // parabole
  for (let i = -10; i <= 10; i++) px(ctx, d.c, 24 + i, g - 34 + Math.round((i * i) / 12), 1, 2);
  px(ctx, d.c, 23, g - 34, 2, 10);
  px(ctx, d.l, 30, g - 46, 2, 2);
  px(ctx, d.pal.accent, 25, g - 44, 6, 1);
  // satellites qui défilent au-dessus de la base
  for (let s = 0; s < 3; s++) {
    const a = d.t / 120 + (s * Math.PI * 2) / 3;
    const sx = Math.round(24 + Math.cos(a) * 26);
    const sy = Math.round(g - 92 + Math.sin(a) * 8);
    px(ctx, d.pal.accent, sx - 5, sy, 4, 2);
    px(ctx, d.l, sx - 1, sy - 1, 3, 4);
    px(ctx, d.pal.accent, sx + 2, sy, 4, 2);
    if ((d.t >> 3) % 6 === s) {
      for (let k = 0; k < 40; k += 3) px(ctx, d.l, sx + Math.round(((30 - sx) * k) / 40), sy + Math.round(((g - 46 - sy) * k) / 40));
    }
  }
}

// 8. Quantique : cryostat "lustre" doré et cœur qui pulse
function quantum(ctx, d) {
  const g = d.g;
  const widths = [40, 34, 28, 22, 16];
  for (let i = 0; i < widths.length; i++) {
    const w = widths[i];
    const y = g - 104 + i * 16;
    px(ctx, '#000', 24 - w / 2 - 1, y - 1, w + 2, 6);
    px(ctx, d.flash ? '#fff' : d.c, 24 - w / 2, y, w, 4);
    px(ctx, d.l, 24 - w / 2 + 2, y + 1, w - 4, 1);
    if (i < widths.length - 1) {
      for (let k = -1; k <= 1; k++) px(ctx, d.pal.accent, 24 + k * (w / 4), y + 4, 1, 12);
    }
  }
  const r = 5 + Math.round(Math.sin(d.t / 10) * 2);
  pixelCircle(ctx, 24, g - 14, r, d.l);
  pixelCircle(ctx, 24, g - 14, Math.max(1, r - 3), d.c);
  for (let s = 0; s < 3; s++) {
    const a = d.t / 20 + (s * Math.PI * 2) / 3;
    px(ctx, '#fff', Math.round(24 + Math.cos(a) * 12), Math.round(g - 14 + Math.sin(a) * 4), 2, 2);
  }
  px(ctx, d.pal.accent, 8, g - 3, 32, 3);
}

export const BASE_DRAWERS = { imp, minitel, modem, adsl, fibre, laser, satellite, quantum };
