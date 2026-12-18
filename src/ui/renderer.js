import { getEra } from '../data/catalog.js';
import { getSprite } from './sprites.js';
import { BASE_DRAWERS, BASE_WIDTH } from './bases.js';

export const VIEW_W = 640;
export const VIEW_H = 230;
const GROUND_Y = 182;
const UNIT_SCALE = 2; // sprites dessinés en pixels doublés
const LANE_X0 = 40;
const LANE_SCALE = 0.56; // 1000 unités de voie -> 560 px

// Aléa purement visuel (particules) : n'influence jamais la simulation.
let fxSeed = 1234567;
const fxRand = () => ((fxSeed = (fxSeed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;
    this.particles = [];
    this.floaters = [];
    this.frame = 0;
    this.screenFlash = 0;
    this.scanlines = this.#makeScanlines();
  }

  lanePx(x) { return Math.round(LANE_X0 + x * LANE_SCALE); }

  #makeScanlines() {
    const c = document.createElement('canvas');
    c.width = VIEW_W;
    c.height = VIEW_H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    for (let y = 0; y < VIEW_H; y += 2) ctx.fillRect(0, y, VIEW_W, 1);
    return c;
  }

  // Couleurs d'un camp pour une ère donnée (une unité garde la couleur de son ère).
  colorsFor(side, era) {
    const pal = getEra(era).palette;
    return side === 0 ? [pal.player, pal.playerLight] : [pal.enemy, pal.enemyLight];
  }

  sideColors(game, side) {
    return this.colorsFor(side, game.players[side].era);
  }

  render(game, alpha, events = game.drainEvents()) {
    this.frame++;
    const ctx = this.ctx;
    const pal = getEra(game.players[0].era).palette;
    this.#consumeEvents(game, events);

    this.#drawBackground(ctx, pal, game.tick);
    for (const p of game.players) this.#drawBase(ctx, game, p);
    for (const u of game.units) this.#drawUnit(ctx, game, u, alpha);
    for (const pr of game.projectiles) this.#drawProjectile(ctx, game, pr, alpha);
    this.#drawParticles(ctx);
    if (this.screenFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.screenFlash * 0.8})`;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.screenFlash = Math.max(0, this.screenFlash - 0.04);
    }
    ctx.drawImage(this.scanlines, 0, 0);
  }

  #consumeEvents(game, events) {
    for (const e of events) {
      const x = this.lanePx(e.x);
      if (e.type === 'hit') {
        const [c] = this.sideColors(game, 1 - e.side);
        const y = e.kind === 'base' ? GROUND_Y - 20 - fxRand() * 30 : GROUND_Y - 12;
        for (let i = 0; i < 3; i++) this.#spark(x, y, c, 14);
      } else if (e.type === 'splash') {
        const [c] = this.colorsFor(e.side, e.era);
        for (let i = 0; i < 10; i++) this.#spark(x + (fxRand() - 0.5) * 40, GROUND_Y - 8, c, 20);
      } else if (e.type === 'evolve') {
        const [c, l] = this.colorsFor(e.side, e.era);
        const bx = e.side === 0 ? 38 : VIEW_W - 38;
        for (let i = 0; i < 60; i++) this.#spark(bx + (fxRand() - 0.5) * 40, GROUND_Y - fxRand() * 90, i % 2 ? c : l, 50);
        if (e.side === 0) this.screenFlash = 1;
      } else if (e.type === 'death') {
        const [c, l] = this.sideColors(game, e.side);
        for (let i = 0; i < 14; i++) this.#spark(x, GROUND_Y - 12, i % 2 ? c : l, 30);
        if (e.side === 1) this.floaters.push({ x, y: GROUND_Y - 34, text: `+${Math.round(e.bounty)}`, life: 50 });
      }
    }
  }

  #spark(x, y, color, life) {
    this.particles.push({
      x, y, vx: (fxRand() - 0.5) * 2.4, vy: -fxRand() * 2.2, color, life: life * (0.6 + fxRand() * 0.6),
    });
  }

  #drawBackground(ctx, pal, tick) {
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Grille de "données" en fond
    ctx.fillStyle = pal.accent;
    ctx.globalAlpha = 0.35;
    for (let y = 12; y < GROUND_Y - 10; y += 16) {
      for (let x = (y / 16) % 2 ? 8 : 0; x < VIEW_W; x += 16) ctx.fillRect(x, y, 1, 1);
    }
    ctx.globalAlpha = 1;
    // Sol + câble réseau qui sert de voie
    ctx.fillStyle = pal.ground;
    ctx.fillRect(0, GROUND_Y, VIEW_W, VIEW_H - GROUND_Y);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(0, GROUND_Y, VIEW_W, 1);
    ctx.fillRect(LANE_X0, GROUND_Y + 6, VIEW_W - 2 * LANE_X0, 3);
    // Paquets qui circulent dans le câble
    ctx.fillStyle = pal.player;
    for (let i = 0; i < 6; i++) {
      const x = LANE_X0 + ((tick * 1.5 + i * 97) % (VIEW_W - 2 * LANE_X0));
      ctx.fillRect(Math.round(x), GROUND_Y + 7, 3, 1);
    }
    ctx.fillStyle = pal.enemy;
    for (let i = 0; i < 6; i++) {
      const x = VIEW_W - LANE_X0 - ((tick * 1.5 + i * 97) % (VIEW_W - 2 * LANE_X0));
      ctx.fillRect(Math.round(x), GROUND_Y + 7, 3, 1);
    }
  }

  #drawBase(ctx, game, p) {
    const era = getEra(p.era);
    const [c, l] = this.colorsFor(p.side, p.era);
    const mirrored = p.side === 1;
    const x0 = mirrored ? VIEW_W - 14 - BASE_WIDTH : 14;
    const d = {
      g: GROUND_Y, c, l, pal: era.palette, t: game.tick, side: p.side, flash: p.base.flash > 0,
      // Le texte n'est pas mis en miroir : on recalcule sa position.
      label: (text, lx, ly) => {
        ctx.fillStyle = c;
        const x = mirrored ? x0 + BASE_WIDTH - lx - text.length * 4 + 1 : x0 + lx;
        this.#tinyText(ctx, text, x, ly);
      },
    };
    ctx.save();
    if (mirrored) { ctx.translate(x0 + BASE_WIDTH, 0); ctx.scale(-1, 1); } else ctx.translate(x0, 0);
    const labels = [];
    const realLabel = d.label;
    d.label = (...args) => labels.push(args);
    (BASE_DRAWERS[era.baseSprite] ?? BASE_DRAWERS.imp)(ctx, d);
    ctx.restore();
    for (const args of labels) realLabel(...args);

    // Base endommagée : fumée
    const ratio = p.base.hp / p.base.maxHp;
    if (ratio < 0.5 && this.frame % (ratio < 0.25 ? 3 : 7) === 0) {
      this.particles.push({ x: x0 + 8 + fxRand() * (BASE_WIDTH - 16), y: GROUND_Y - 60, vx: (fxRand() - 0.5) * 0.3, vy: -0.4, color: '#666', life: 60 });
    }
  }

  #drawUnit(ctx, game, u, alpha) {
    const [c, l] = this.colorsFor(u.side, u.def.era);
    const frame = u.state === 'walk' ? (u.animTick >> 3) & 1 : 0;
    const flash = u.flash > 0;
    const spr = getSprite(u.def.archetype, frame, flash ? '#ffffff' : c, flash ? '#ffffff' : l, u.side === 1);
    let x = u.prevX + (u.x - u.prevX) * alpha;
    if (u.state === 'attack' && u.def.melee && u.cooldown > u.def.attackTicks - 6) x += u.dir * 3; // coup
    const scale = u.def.mini ? 1 : UNIT_SCALE;
    const w = spr.width * scale;
    const h = spr.height * scale;
    // Le sprite est ancré "derrière" la position : son bord avant dépasse de 4 px,
    // ainsi deux unités au contact se touchent sans se superposer.
    const front = this.lanePx(x) + u.dir * (u.def.mini ? 2 : 4);
    const px = u.dir === 1 ? front - w : front;
    const py = GROUND_Y - h;
    ctx.drawImage(spr, px, py, w, h);
    if (u.hp < u.maxHp) {
      const bw = u.def.mini ? 8 : 14;
      const bx = px + ((w - bw) >> 1);
      ctx.fillStyle = '#300';
      ctx.fillRect(bx, py - 4, bw, 2);
      ctx.fillStyle = u.side === 0 ? '#3f6' : '#f63';
      ctx.fillRect(bx, py - 4, Math.max(1, Math.round((bw * u.hp) / u.maxHp)), 2);
    }
  }

  #drawProjectile(ctx, game, pr, alpha) {
    const [c, l] = this.colorsFor(pr.side, pr.source.era);
    const x = pr.prevX + (pr.x - pr.prevX) * alpha;
    const span = Math.abs(pr.endX - pr.startX) || 1;
    const t = Math.min(1, Math.abs(x - pr.startX) / span);
    const y = GROUND_Y - 16 - Math.sin(Math.PI * t) * 18;
    const px = this.lanePx(x);
    ctx.fillStyle = c;
    ctx.fillRect(px - (pr.side === 0 ? 4 : -2), Math.round(y), 2, 1);
    ctx.fillStyle = l;
    ctx.fillRect(px - 1, Math.round(y) - 1, 3, 3);
  }

  #drawParticles(ctx) {
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08;
      if (p.y > GROUND_Y) { p.y = GROUND_Y; p.vy *= -0.3; p.vx *= 0.6; }
      p.life--;
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), 1, 1);
    }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    ctx.fillStyle = '#ffe066';
    for (const f of this.floaters) {
      f.y -= 0.4;
      f.life--;
      this.#tinyText(ctx, f.text, f.x - 6, Math.round(f.y));
    }
  }

  // Mini police bitmap 3x5 (chiffres, quelques lettres, + et -).
  #tinyText(ctx, text, x, y) {
    for (const ch of text.toUpperCase()) {
      const g = FONT[ch];
      if (g) {
        for (let r = 0; r < 5; r++) {
          for (let col = 0; col < 3; col++) if (g[r] & (4 >> col)) ctx.fillRect(x + col, y + r, 1, 1);
        }
      }
      x += 4;
    }
  }
}

const FONT = {
  0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 3, 1, 7], 4: [5, 5, 7, 1, 1],
  5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 2, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7],
  '+': [0, 2, 7, 2, 0], '-': [0, 0, 7, 0, 0], I: [7, 2, 2, 2, 7], M: [5, 7, 7, 5, 5], P: [7, 5, 7, 4, 4],
  N: [7, 5, 5, 5, 5], R: [6, 5, 6, 5, 5], O: [7, 5, 5, 5, 7],
};
