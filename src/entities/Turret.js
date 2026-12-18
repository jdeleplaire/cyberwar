import { turretStats } from '../data/catalog.js';

// Défense installée sur un emplacement de base. Elle ne peut pas être détruite ;
// seul le Honeypot a une réserve de PV (leurre) qui se recharge.
export class Turret {
  constructor(id, slot, side) {
    this.kind = 'turret';
    this.id = id;
    this.slot = slot;
    this.side = side;
    this.level = 1;
    this.invested = 0;
    this.cooldown = 0;
    this.decoyHp = null; // initialisé au premier tick (dépend des PV max de la base)
    this.downTicks = 0;
    this.fired = 0;      // pour l'animation de tir
  }

  stats(game) {
    return turretStats(this.id, game.players[this.side].era, this.level);
  }

  update(game) {
    const s = this.stats(game);
    const p = game.players[this.side];
    const front = p.base.front;
    const dir = this.side === 0 ? 1 : -1;
    if (this.fired > 0) this.fired--;

    if (s.kind === 'honeypot') {
      const maxDecoy = s.decoyRatio * p.base.maxHp;
      if (this.decoyHp === null) this.decoyHp = maxDecoy;
      if (this.downTicks > 0 && --this.downTicks === 0) this.decoyHp = maxDecoy;
      if (this.downTicks === 0) {
        this.decoyHp = Math.min(this.decoyHp, maxDecoy);
        for (const u of game.units) {
          if (u.side === this.side || u.hp <= 0) continue;
          const d = (u.x - front) * dir;
          if (d >= -10 && d <= s.range) u.slow = Math.max(u.slow, s.slow);
        }
      }
      return;
    }
    if (s.kind !== 'gun') return;

    if (this.cooldown > 0) { this.cooldown--; return; }
    let target = null;
    let best = Infinity;
    for (const u of game.units) {
      if (u.side === this.side || u.hp <= 0) continue;
      const d = (u.x - front) * dir;
      if (d >= -10 && d <= s.range && d < best) { best = d; target = u; }
    }
    if (!target) return;
    game.turretFire(this, s, target);
    this.cooldown = s.attackTicks;
    this.fired = 6;
  }

  // Réserve du leurre, à jour même avant le premier tick.
  maxDecoy(game) {
    const s = this.stats(game);
    return s.kind === 'honeypot' ? s.decoyRatio * game.players[this.side].base.maxHp : 0;
  }
}
