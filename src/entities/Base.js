export class Base {
  constructor(side, maxHp, front) {
    this.kind = 'base';
    this.side = side;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.front = front; // position sur la voie où les ennemis la frappent
    this.flash = 0;
  }
  get x() { return this.front; }
}
