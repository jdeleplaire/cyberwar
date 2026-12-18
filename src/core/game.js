// Simulation pure et déterministe : aucune dépendance au DOM, au temps réel ou à Math.random.
// Toute action d'un joueur passe par une commande -> prêt pour le lockstep (étape 5).
import { rules, getEra, getUnitDef, getUnitsForEra, COUNTERS, COUNTER_BONUS } from '../data/catalog.js';
import { createRng } from './rng.js';
import { Base } from '../entities/Base.js';
import { Unit } from '../entities/Unit.js';
import { Projectile } from '../entities/Projectile.js';

export class Game {
  constructor({ seed = 1 } = {}) {
    this.rules = rules;
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);
    this.tick = 0;
    this.units = [];
    this.projectiles = [];
    this.nextId = 1;
    this.over = false;
    this.winner = null; // 0, 1 ou null (égalité)
    this.events = [];   // effets visuels/sonores, vidés par le consommateur (drainEvents)
    this.players = [0, 1].map((side) => this.#createPlayer(side));
  }

  #createPlayer(side) {
    const era = getEra(1);
    const front = side === 0 ? rules.baseFront : rules.laneLength - rules.baseFront;
    return {
      side,
      era: 1,
      bandwidth: rules.startBandwidth,
      xp: 0,
      base: new Base(side, era.baseHp, front),
      queue: [],
      prodTicks: 0,
      stats: { damageDealt: 0, damageTaken: 0, unitsSent: 0, kills: 0, bandwidthEarned: 0 },
    };
  }

  // Étape 1 : 3 unités (rapide / tank / distance). L'élite arrive à l'étape 2.
  availableUnits(side) {
    return getUnitsForEra(this.players[side].era).filter((d) => d.archetype !== 'elite');
  }

  canTrain(side, unitId) {
    if (this.over) return false;
    const p = this.players[side];
    const def = this.availableUnits(side).find((d) => d.id === unitId);
    return !!def && p.bandwidth >= def.cost && p.queue.length < rules.queueMax;
  }

  applyCommand(cmd) {
    const p = this.players[cmd.player];
    if (!p) return;
    if (cmd.type === 'train' && this.canTrain(cmd.player, cmd.unitId)) {
      p.bandwidth -= getUnitDef(cmd.unitId).cost;
      p.queue.push(cmd.unitId);
    }
  }

  step(commands = []) {
    if (this.over) return;
    // Ordre déterministe : joueur 0 puis joueur 1, chacun dans l'ordre d'émission.
    const sorted = [...commands].sort((a, b) => a.player - b.player);
    for (const c of sorted) this.applyCommand(c);

    for (const p of this.players) {
      const income = getEra(p.era).income / rules.tickRate;
      p.bandwidth += income;
      p.stats.bandwidthEarned += income;
      this.#updateProduction(p);
    }

    for (const u of this.units) if (u.hp > 0) u.update(this);
    for (const pr of this.projectiles) pr.update(this);
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);
    this.#removeDead();
    for (const p of this.players) if (p.base.flash > 0) p.base.flash--;

    this.tick++;
    this.#checkEnd();
  }

  #updateProduction(p) {
    if (!p.queue.length) return;
    const def = getUnitDef(p.queue[0]);
    p.prodTicks++;
    if (p.prodTicks < def.prodTicks) return;
    const x = p.base.front;
    const blocked = this.units.some((u) => u.side === p.side && Math.abs(u.x - x) < rules.unitSpacing);
    if (blocked) { p.prodTicks = def.prodTicks; return; } // prête, attend que la sortie se libère
    this.units.push(new Unit(this.nextId++, p.side, def, x));
    p.queue.shift();
    p.prodTicks = 0;
    p.stats.unitsSent++;
    this.events.push({ type: 'spawn', side: p.side, x });
  }

  attack(attacker, target) {
    if (attacker.def.melee) {
      this.dealDamage(attacker.side, attacker.def.archetype, target, attacker.def.damage);
    } else {
      this.projectiles.push(new Projectile(attacker, target, rules.projectileSpeed));
      this.events.push({ type: 'shoot', side: attacker.side, x: attacker.x });
    }
  }

  dealDamage(side, archetype, target, amount) {
    if (target.hp <= 0) return;
    let dmg = amount;
    if (target.kind === 'unit' && COUNTERS[archetype] === target.def.archetype) dmg *= COUNTER_BONUS;
    const applied = Math.min(dmg, target.hp);
    target.hp -= applied;
    target.flash = 4;
    const atk = this.players[side];
    const def = this.players[target.side];
    atk.xp += applied * rules.xpPerDamageDealt;
    atk.stats.damageDealt += applied;
    def.xp += applied * rules.xpPerDamageTaken;
    def.stats.damageTaken += applied;
    this.events.push({ type: 'hit', side: target.side, x: target.x, kind: target.kind, amount: applied });
  }

  #removeDead() {
    const alive = [];
    for (const u of this.units) {
      if (u.hp > 0) { alive.push(u); continue; }
      const killer = this.players[1 - u.side];
      const bounty = u.def.cost * rules.bountyRatio;
      killer.bandwidth += bounty;
      killer.stats.bandwidthEarned += bounty;
      killer.stats.kills++;
      this.events.push({ type: 'death', side: u.side, x: u.x, bounty, archetype: u.def.archetype });
    }
    this.units = alive;
  }

  #checkEnd() {
    const l = this.players[0].base.hp <= 0;
    const r = this.players[1].base.hp <= 0;
    if (!l && !r) return;
    this.over = true;
    this.winner = l && r ? null : l ? 1 : 0;
    this.events.push({ type: 'end', winner: this.winner });
  }

  drainEvents() {
    const e = this.events;
    this.events = [];
    return e;
  }

  // Empreinte de l'état : sert à détecter une désynchronisation en lockstep.
  hash() {
    let h = 0x811c9dc5;
    const mix = (n) => {
      const v = Math.round(n * 1000) | 0;
      h = Math.imul(h ^ v, 0x01000193) >>> 0;
    };
    mix(this.tick);
    for (const p of this.players) { mix(p.bandwidth); mix(p.xp); mix(p.base.hp); mix(p.queue.length); mix(p.prodTicks); }
    for (const u of this.units) { mix(u.id); mix(u.x); mix(u.hp); mix(u.cooldown); }
    for (const pr of this.projectiles) { mix(pr.x); mix(pr.damage); }
    return h >>> 0;
  }
}
