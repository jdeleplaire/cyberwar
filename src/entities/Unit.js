export class Unit {
  constructor(id, side, def, x) {
    this.kind = 'unit';
    this.id = id;
    this.side = side;
    this.def = def;
    this.dir = side === 0 ? 1 : -1;
    this.x = x;
    this.prevX = x;
    this.hp = def.hp;
    this.maxHp = def.hp;
    this.cooldown = 0;
    this.state = 'walk'; // walk | idle | attack
    this.animTick = 0;
    this.flash = 0;
    this.stun = 0; // gel (Coupure de ligne)
    this.slow = 0; // ralentissement du Honeypot, recalculé à chaque tick
  }

  update(game) {
    const { def, dir } = this;
    const { tickRate } = game.rules;
    this.prevX = this.x;
    if (this.flash > 0) this.flash--;
    if (this.stun > 0) { this.stun--; this.state = 'idle'; return; }
    const owner = game.players[this.side];
    const haste = owner.haste > 0 ? 1 + owner.hasteBonus : 1;
    const slowMult = 1 - this.slow; // le Honeypot ralentit la marche, pas la cadence de tir
    if (this.cooldown > 0) this.cooldown -= haste;

    // Ennemi le plus proche devant (ou au contact).
    let target = null;
    let best = Infinity;
    for (const e of game.units) {
      if (e.side === this.side || e.hp <= 0) continue;
      const d = (e.x - this.x) * dir;
      if (d < -4) continue;
      const ad = Math.abs(d);
      if (ad < best) { best = ad; target = e; }
    }
    const enemyBase = game.players[1 - this.side].base;
    const baseDist = (enemyBase.front - this.x) * dir;

    let attackTarget = null;
    if (target && best <= def.range) attackTarget = target;
    else if (baseDist <= def.range) attackTarget = enemyBase;

    if (attackTarget) {
      this.state = 'attack';
      if (this.cooldown <= 0) {
        game.attack(this, attackTarget);
        this.cooldown = def.attackTicks;
      }
      return;
    }

    // Déplacement : on s'arrête à portée de la cible, et derrière l'allié de devant.
    let limit = baseDist - def.range;
    if (target) limit = Math.min(limit, best - def.range);
    for (const f of game.units) {
      if (f === this || f.side !== this.side || f.hp <= 0) continue;
      const d = (f.x - this.x) * dir;
      if (d > 0 || (d === 0 && f.id < this.id)) limit = Math.min(limit, d - (def.spacing + f.def.spacing) / 2);
    }
    const stepLen = Math.max(0, Math.min((def.speed * haste * slowMult) / tickRate, limit));
    if (stepLen > 0) {
      this.x += dir * stepLen;
      this.state = 'walk';
      this.animTick++;
    } else {
      this.state = 'idle';
    }
  }
}
