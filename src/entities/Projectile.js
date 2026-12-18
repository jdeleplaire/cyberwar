export class Projectile {
  constructor(source, x, target, damage, speed) {
    this.source = source; // { side, archetype, melee, trait, era }
    this.side = source.side;
    this.damage = damage;
    this.target = target;
    this.x = x;
    this.prevX = x;
    this.startX = x;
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
      game.dealDamage(this.source, t, this.damage);
      this.dead = true;
    } else {
      this.x += Math.sign(dx) * v;
    }
  }
}
