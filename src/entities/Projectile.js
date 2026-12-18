export class Projectile {
  constructor(attacker, target, speed) {
    this.side = attacker.side;
    this.archetype = attacker.def.archetype;
    this.damage = attacker.def.damage;
    this.target = target;
    this.x = attacker.x;
    this.prevX = attacker.x;
    this.startX = attacker.x;
    this.endX = target.x;
    this.speed = speed;
    this.dead = false;
  }

  update(game) {
    this.prevX = this.x;
    const t = this.target;
    if (t.hp <= 0) { this.dead = true; return; }
    const dx = t.x - this.x;
    const v = this.speed / game.rules.tickRate;
    if (Math.abs(dx) <= v) {
      this.x = t.x;
      game.dealDamage(this.side, this.archetype, t, this.damage);
      this.dead = true;
    } else {
      this.x += Math.sign(dx) * v;
    }
  }
}
