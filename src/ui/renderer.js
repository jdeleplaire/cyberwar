import { getEra, turretStats } from '../data/catalog.js';
import { getSprite } from './sprites.js';
import { buildUnitSprite, unitMove } from './unitSprites.js';
import { BASE_DRAWERS, BASE_WIDTH } from './bases.js';

export const VIEW_W = 640;
export const VIEW_H = 230;
const GROUND_Y = 182;
const UNIT_SCALE = 2; // sprites dessinés en pixels doublés
const LANE_X0 = 40;
const LANE_SCALE = 0.56; // 1000 unités de voie -> 560 px
const LANE_LEN = 1000;
// Emplacements de défense : position locale (base de gauche) au-dessus du sol.
const SLOT_POS = [{ x: 50, y: 34 }, { x: 50, y: 52 }, { x: 50, y: 70 }, { x: 50, y: 88 }];
const ICE = '#bff4ff';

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
    this.fx = [];
    this.scanlines = this.#makeScanlines();
    this.shakeAmt = 0;
    this.shakeEnabled = true;
    this.flip = 0; // 1 : la vue est inversée pour que le joueur local soit toujours à gauche
  }

  // Le camp local est toujours dessiné à gauche, avec la palette « joueur ».
  setLocalSide(side) { this.flip = side; }
  screenSide(side) { return side ^ this.flip; }
  lanePx(x) { return Math.round(LANE_X0 + (this.flip ? LANE_LEN - x : x) * LANE_SCALE); }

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
    return this.screenSide(side) === 0 ? [pal.player, pal.playerLight] : [pal.enemy, pal.enemyLight];
  }

  sideColors(game, side) {
    return this.colorsFor(side, game.players[side].era);
  }

  render(game, alpha, events = game.drainEvents()) {
    this.frame++;
    const ctx = this.ctx;
    const pal = getEra(game.players[this.flip].era).palette;
    this.#consumeEvents(game, events);

    const shaking = this.shakeEnabled && this.shakeAmt > 0.3;
    if (shaking) {
      ctx.save();
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.translate(Math.round((fxRand() - 0.5) * 2 * this.shakeAmt), Math.round((fxRand() - 0.5) * 2 * this.shakeAmt));
    }
    this.shakeAmt *= 0.88;
    this.#drawBackground(ctx, pal, game.tick);
    for (const p of game.players) this.#drawBase(ctx, game, p);
    this.#drawCaches(ctx, game);
    for (const u of game.units) this.#drawUnit(ctx, game, u, alpha);
    for (const pr of game.projectiles) this.#drawProjectile(ctx, game, pr, alpha);
    this.#drawParticles(ctx);
    this.#drawFx(ctx);
    if (shaking) ctx.restore();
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
        if (e.kind === 'base' && e.side === this.flip) this.shake(Math.min(3, 1 + e.amount / 60));
        for (let i = 0; i < 3; i++) this.#spark(x, y, c, 14);
      } else if (e.type === 'splash') {
        const [c] = this.colorsFor(e.side, e.era);
        for (let i = 0; i < 10; i++) this.#spark(x + (fxRand() - 0.5) * 40, GROUND_Y - 8, c, 20);
      } else if (e.type === 'evolve') {
        const [c, l] = this.colorsFor(e.side, e.era);
        const bx = this.screenSide(e.side) === 0 ? 38 : VIEW_W - 38;
        for (let i = 0; i < 60; i++) this.#spark(bx + (fxRand() - 0.5) * 40, GROUND_Y - fxRand() * 90, i % 2 ? c : l, 50);
        if (e.side === this.flip) { this.screenFlash = 1; this.shake(4); }
      } else if (e.type === 'power') {
        this.#powerFx(game, e);
      } else if (e.type === 'beam' || e.type === 'orbital') {
        const [c, l] = this.colorsFor(e.side, game.players[e.side].era);
        this.fx.push({ kind: 'vbeam', x, life: 24, max: 24, c, l });
        this.shake(e.type === 'beam' ? 4 : 2);
        for (let i = 0; i < 16; i++) this.#spark(x, GROUND_Y - 4, i % 2 ? c : l, 30);
      } else if (e.type === 'convert') {
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          this.particles.push({ x: x + Math.cos(a) * 14, y: GROUND_Y - 12 + Math.sin(a) * 14, vx: -Math.cos(a) * 0.6, vy: -Math.sin(a) * 0.6, color: i % 2 ? '#b388ff' : '#fff', life: 30 });
        }
      } else if (e.type === 'decoyDown') {
        const bx = this.screenSide(e.side) === 0 ? 14 + SLOT_POS[e.slot].x : VIEW_W - 14 - SLOT_POS[e.slot].x;
        for (let i = 0; i < 12; i++) this.#spark(bx, GROUND_Y - SLOT_POS[e.slot].y, '#ffcc33', 30);
      } else if (e.type === 'cacheSpawn') {
        for (let i = 0; i < 16; i++) this.#spark(x, GROUND_Y - 16, i % 2 ? '#ffe066' : '#fff', 26);
      } else if (e.type === 'cache') {
        const [c, l] = this.sideColors(game, e.side);
        for (let i = 0; i < 24; i++) this.#spark(x, GROUND_Y - 16, i % 3 === 0 ? '#ffe066' : i % 2 ? c : l, 34);
        this.floaters.push({ x, y: GROUND_Y - 40, text: `+${e.amount}`, life: 70 });
      } else if (e.type === 'death') {
        const [c, l] = this.sideColors(game, e.side);
        for (let i = 0; i < 14; i++) this.#spark(x, GROUND_Y - 12, i % 2 ? c : l, 30);
        if (e.side !== this.flip) this.floaters.push({ x, y: GROUND_Y - 34, text: `+${Math.round(e.bounty)}`, life: 50 });
      }
    }
  }

  shake(amount) { this.shakeAmt = Math.max(this.shakeAmt, amount); }

  #powerFx(game, e) {
    const [c, l] = this.colorsFor(e.side, e.era);
    const from = e.side === 0 ? this.lanePx(30) : this.lanePx(970);
    switch (e.effect) {
      case 'freeze': this.fx.push({ kind: 'tint', color: '120,220,255', life: 30, max: 30 }); break;
      case 'damageAll':
        this.shake(3);
        if (e.power === 'faisceau') this.fx.push({ kind: 'hbeam', life: 30, max: 30, c, l, side: e.side });
        else {
          for (const u of game.units) {
            if (u.side === e.side) continue;
            for (let i = 0; i < 6; i++) this.particles.push({ x: this.lanePx(u.x) + (fxRand() - 0.5) * 16, y: 10 + fxRand() * 40, vx: 0, vy: 1.5 + fxRand(), color: i % 2 ? c : l, life: 70 });
          }
        }
        break;
      case 'pushBack': this.fx.push({ kind: 'wave', x: from, dir: this.screenSide(e.side) === 0 ? 1 : -1, life: 40, max: 40, c, l }); break;
      case 'haste':
        for (const u of game.units) if (u.side === e.side) for (let i = 0; i < 5; i++) this.#spark(this.lanePx(u.x), GROUND_Y - 12, l, 25);
        break;
      default: break;
    }
  }

  #drawFx(ctx) {
    this.fx = this.fx.filter((f) => f.life > 0);
    for (const f of this.fx) {
      const k = f.life / f.max;
      f.life--;
      if (f.kind === 'tint') {
        ctx.fillStyle = `rgba(${f.color},${0.35 * k})`;
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      } else if (f.kind === 'hbeam') {
        const h = Math.max(1, Math.round(8 * k));
        ctx.fillStyle = f.c;
        ctx.fillRect(LANE_X0, GROUND_Y - 12 - h, VIEW_W - 2 * LANE_X0, h * 2);
        ctx.fillStyle = '#fff';
        ctx.fillRect(LANE_X0, GROUND_Y - 12 - (h >> 1), VIEW_W - 2 * LANE_X0, Math.max(1, h));
      } else if (f.kind === 'vbeam') {
        const w = Math.max(1, Math.round(6 * k));
        ctx.fillStyle = f.c;
        ctx.fillRect(f.x - w, 0, w * 2, GROUND_Y);
        ctx.fillStyle = '#fff';
        ctx.fillRect(f.x - (w >> 1), 0, Math.max(1, w), GROUND_Y);
      } else if (f.kind === 'wave') {
        const x = f.x + f.dir * (1 - k) * (VIEW_W - 2 * LANE_X0);
        ctx.fillStyle = f.l;
        ctx.globalAlpha = k;
        for (let i = 0; i < 3; i++) ctx.fillRect(Math.round(x - f.dir * i * 6), GROUND_Y - 40 + i * 4, 2, 40 - i * 8);
        ctx.globalAlpha = 1;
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
    const mirrored = this.screenSide(p.side) === 1;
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
    this.#drawTurrets(ctx, game, p, d);
    ctx.restore();
    this.#drawShieldAndTrap(ctx, game, p, x0);
    for (const args of labels) realLabel(...args);

    // Base endommagée : fumée
    const ratio = p.base.hp / p.base.maxHp;
    if (ratio < 0.5 && this.frame % (ratio < 0.25 ? 3 : 7) === 0) {
      this.particles.push({ x: x0 + 8 + fxRand() * (BASE_WIDTH - 16), y: GROUND_Y - 60, vx: (fxRand() - 0.5) * 0.3, vy: -0.4, color: '#666', life: 60 });
    }
  }

  // Défenses : dessinées dans le repère local (déjà en miroir pour la base de droite).
  // Leur apparence change avec l'ère : socle rétro, puis antenne, halo néon, lévitation.
  #drawTurrets(ctx, game, p, d) {
    const tier = p.era <= 2 ? 0 : p.era <= 4 ? 1 : p.era <= 6 ? 2 : 3;
    const top = SLOT_POS[p.slotsUnlocked - 1].y + 6;
    ctx.fillStyle = d.pal.accent;
    ctx.fillRect(55, GROUND_Y - top, 2, top);                 // mât
    for (let i = 0; i < p.slotsUnlocked; i++) {
      const pos = SLOT_POS[i];
      const t = p.slots[i];
      const y = GROUND_Y - pos.y;
      ctx.fillStyle = d.pal.accent;
      ctx.fillRect(pos.x - 1, y + 8, 12, 1);                  // console
      if (!t) {
        ctx.fillStyle = d.c;
        ctx.globalAlpha = 0.35;
        ctx.fillRect(pos.x, y, 2, 1); ctx.fillRect(pos.x, y, 1, 2);
        ctx.fillRect(pos.x + 8, y + 7, 2, 1); ctx.fillRect(pos.x + 9, y + 6, 1, 2);
        ctx.globalAlpha = 1;
        continue;
      }
      const s = turretStats(t.id, p.era, t.level);
      const down = s.kind === 'honeypot' && t.downTicks > 0;
      const bob = tier === 3 ? Math.round(Math.sin((d.t + i * 20) / 15)) : 0;
      const ty = y + bob;
      if (tier === 0) { ctx.fillStyle = '#000'; ctx.fillRect(pos.x - 1, ty - 1, 12, 9); }
      if (tier === 1) { ctx.fillStyle = d.l; ctx.fillRect(pos.x + 2, ty - 3, 1, 3); }
      const spr = getSprite(`t_${t.id}`, 0, down ? '#555' : d.c, down ? '#888' : d.l, false);
      if (tier >= 2 && !down) {
        const glow = getSprite(`t_${t.id}`, 0, d.l, d.l, false);
        ctx.globalAlpha = 0.35 + 0.15 * Math.sin(d.t / 8);
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) ctx.drawImage(glow, pos.x + ox, ty + oy);
        ctx.globalAlpha = 1;
      }
      ctx.drawImage(spr, pos.x, ty);
      if (t.fired > 0) { ctx.fillStyle = '#fff'; ctx.fillRect(pos.x + 10, ty + 3, 2, 1); }
      for (let l = 0; l < t.level; l++) { ctx.fillStyle = '#ffe066'; ctx.fillRect(pos.x + l * 3, ty + 10, 2, 1); }
      if (s.kind === 'honeypot' && t.decoyHp !== null) {
        const ratio = down ? 1 - t.downTicks / s.recoverTicks : t.decoyHp / t.maxDecoy(game);
        ctx.fillStyle = '#333'; ctx.fillRect(pos.x - 3, ty, 1, 7);
        ctx.fillStyle = down ? '#888' : '#ffcc33';
        const h = Math.round(7 * Math.max(0, Math.min(1, ratio)));
        ctx.fillRect(pos.x - 3, ty + 7 - h, 1, h);
      }
    }
  }

  // Bulle du Proxy et zone du Honeypot (repère écran).
  #drawShieldAndTrap(ctx, game, p, x0) {
    const pal = getEra(p.era).palette;
    const light = this.screenSide(p.side) === 0 ? pal.playerLight : pal.enemyLight;
    const proxy = p.slots.find((t) => t && t.id === 'proxy');
    if (proxy) {
      const cx = x0 + 24;
      const r = 46;
      ctx.fillStyle = light;
      ctx.globalAlpha = p.base.flash > 0 ? 0.9 : 0.25 + 0.1 * Math.sin(game.tick / 12);
      for (let a = 0; a <= 180; a += 3) {
        const rad = (a * Math.PI) / 180;
        ctx.fillRect(Math.round(cx + Math.cos(rad) * r), Math.round(GROUND_Y - Math.sin(rad) * r * 1.6), 1, 1);
      }
      ctx.globalAlpha = 1;
    }
    for (const t of p.slots) {
      if (!t || t.id !== 'honeypot' || t.downTicks > 0) continue;
      const s = turretStats(t.id, p.era, t.level);
      const a = this.lanePx(p.base.front);
      const b = this.lanePx(p.base.front + (p.side === 0 ? s.range : -s.range));
      ctx.fillStyle = '#ffcc33';
      ctx.globalAlpha = 0.5;
      for (let x = Math.min(a, b); x < Math.max(a, b); x += 4) ctx.fillRect(x + ((game.tick >> 3) % 4), GROUND_Y + 2, 2, 1);
      ctx.globalAlpha = 1;
    }
  }

  // Paquets de données : flottent au-dessus de la voie et clignotent avant de disparaître.
  #drawCaches(ctx, game) {
    for (const c of game.caches) {
      if (c.ttl < 5 * 60 && (this.frame >> 3) % 2) continue;
      const x = this.lanePx(c.x);
      const y = GROUND_Y - 44 + Math.round(Math.sin((this.frame + c.id * 17) / 12) * 2);
      ctx.fillStyle = '#fff3a0';                                  // scintillements autour du paquet
      for (let k = 0; k < 4; k++) {
        const ang = this.frame / 20 + (k * Math.PI) / 2;
        ctx.fillRect(Math.round(x + Math.cos(ang) * 17), Math.round(y + 10 + Math.sin(ang) * 14), 1 + ((this.frame >> 3) + k) % 2, 1);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(x - 8, GROUND_Y - 2, 16, 2);                 // ombre au sol
      const spr = getSprite('cache', 0, '#ffcc33', '#fff3a0', false);
      ctx.drawImage(spr, x - spr.width, y, spr.width * 2, spr.height * 2);
    }
  }

  #drawUnit(ctx, game, u, alpha) {
    const [c, l] = this.colorsFor(u.side, u.def.era);
    const frame = u.state === 'walk' ? (u.animTick >> 3) & 1 : 0;
    const tint = u.flash > 0 ? '#ffffff' : u.stun > 0 ? ICE : null;
    const flip = this.screenSide(u.side) === 1;
    const spr = buildUnitSprite(u.def.id, u.stun > 0 ? 0 : frame, c, l, flip, tint);
    const hasted = game.players[u.side].haste > 0;
    let x = u.prevX + (u.x - u.prevX) * alpha;
    if (u.state === 'attack' && u.def.melee && u.cooldown > u.def.attackTicks - 6) x += u.dir * 3; // coup
    const scale = u.def.mini ? 1 : UNIT_SCALE;
    const w = spr.width * scale;
    const h = spr.height * scale;
    const dir = flip ? -1 : 1; // sens à l'écran
    // Le sprite est ancré "derrière" la position : son bord avant dépasse de 4 px,
    // ainsi deux unités au contact se touchent sans se superposer.
    const front = this.lanePx(x) + dir * (u.def.mini ? 2 : 4);
    const px = dir === 1 ? front - w : front;
    let py = GROUND_Y - h;
    if (unitMove(u.def.id) === 'hover') {
      const lift = (u.def.mini ? 3 : 5) + (u.stun > 0 ? 0 : Math.round(Math.sin((this.frame + u.id * 13) / 9) * (u.def.mini ? 1 : 2)));
      py -= lift;
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.fillRect(px + (w >> 2), GROUND_Y - 2, w >> 1, 2);
    }
    if (hasted && u.state === 'walk') {                       // traînée de vitesse
      ctx.globalAlpha = 0.3;
      ctx.drawImage(spr, px - dir * 6, py, w, h);
      ctx.globalAlpha = 1;
    }
    ctx.drawImage(spr, px, py, w, h);
    if (u.slow > 0 && (this.frame >> 4) % 2) { ctx.fillStyle = '#ffcc33'; ctx.fillRect(px + (w >> 1), py - 2, 2, 2); }
    if (u.hp < u.maxHp) {
      const bw = u.def.mini ? 8 : 14;
      const bx = px + ((w - bw) >> 1);
      ctx.fillStyle = '#300';
      ctx.fillRect(bx, py - 4, bw, 2);
      ctx.fillStyle = u.side === this.flip ? '#3f6' : '#f63';
      ctx.fillRect(bx, py - 4, Math.max(1, Math.round((bw * u.hp) / u.maxHp)), 2);
    }
  }

  #drawProjectile(ctx, game, pr, alpha) {
    const [c, l] = this.colorsFor(pr.side, pr.source.era);
    const x = pr.prevX + (pr.x - pr.prevX) * alpha;
    const span = Math.abs(pr.endX - pr.startX) || 1;
    const t = Math.min(1, Math.abs(x - pr.startX) / span);
    const slot = pr.source.slot;
    const alt = slot != null ? SLOT_POS[slot].y - 16 : 0;
    const y = GROUND_Y - 16 - alt * (1 - t) - Math.sin(Math.PI * t) * (slot != null ? 6 : 18);
    const px = this.lanePx(x);
    ctx.fillStyle = c;
    ctx.fillRect(px - (this.screenSide(pr.side) === 0 ? 4 : -2), Math.round(y), 2, 1);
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
