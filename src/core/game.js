// Simulation pure et déterministe : aucune dépendance au DOM, au temps réel ou à Math.random.
// Toute action d'un joueur passe par une commande -> prêt pour le lockstep (étape 5).
import { rules, getEra, getUnitDef, getUnitsForEra, COUNTERS, COUNTER_BONUS, ERA_COUNT } from '../data/catalog.js';
import { createRng } from './rng.js';
import { Base } from '../entities/Base.js';
import { Unit } from '../entities/Unit.js';
import { Projectile } from '../entities/Projectile.js';

const T = rules.traits;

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
      backlog: [], // mini-unités d'un essaim en attente de sortie
      stats: { damageDealt: 0, damageTaken: 0, unitsSent: 0, kills: 0, bandwidthEarned: 0, evolveTicks: [] },
    };
  }

  // ---------- Requêtes (utilisées par le HUD et l'IA) ----------

  availableUnits(side) {
    return getUnitsForEra(this.players[side].era);
  }

  canTrain(side, unitId) {
    if (this.over) return false;
    const p = this.players[side];
    const def = this.availableUnits(side).find((d) => d.id === unitId);
    return !!def && p.bandwidth >= def.cost && p.queue.length < rules.queueMax;
  }

  xpToNext(side) {
    return getEra(this.players[side].era).xpToNext; // null à l'ère finale
  }

  canEvolve(side) {
    const p = this.players[side];
    const need = this.xpToNext(side);
    return !this.over && p.era < ERA_COUNT && need != null && p.xp >= need;
  }

  income(side) {
    return getEra(this.players[side].era).income;
  }

  // ---------- Commandes ----------

  applyCommand(cmd) {
    const p = this.players[cmd.player];
    if (!p) return;
    if (cmd.type === 'train' && this.canTrain(cmd.player, cmd.unitId)) {
      p.bandwidth -= getUnitDef(cmd.unitId).cost;
      p.queue.push(cmd.unitId);
    } else if (cmd.type === 'evolve' && this.canEvolve(cmd.player)) {
      this.#evolve(p);
    }
  }

  #evolve(p) {
    p.xp -= this.xpToNext(p.side);
    p.era++;
    const base = p.base;
    const ratio = base.hp / base.maxHp;
    base.maxHp = getEra(p.era).baseHp;
    base.hp = Math.min(base.maxHp, ratio * base.maxHp + rules.evolveHealRatio * base.maxHp);
    p.stats.evolveTicks.push(this.tick);
    this.events.push({ type: 'evolve', side: p.side, era: p.era });
  }

  // ---------- Pas de simulation ----------

  step(commands = []) {
    if (this.over) return;
    // Ordre déterministe : joueur 0 puis joueur 1, chacun dans l'ordre d'émission.
    const sorted = [...commands].sort((a, b) => a.player - b.player);
    for (const c of sorted) this.applyCommand(c);

    for (const p of this.players) {
      const income = this.income(p.side) / rules.tickRate;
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

  #exitClear(p, spacing) {
    const x = p.base.front;
    return !this.units.some((u) => u.side === p.side && Math.abs(u.x - x) < (u.def.spacing + spacing) / 2);
  }

  #spawn(p, def) {
    const u = new Unit(this.nextId++, p.side, def, p.base.front);
    this.units.push(u);
    this.events.push({ type: 'spawn', side: p.side, x: u.x, era: def.era });
  }

  #updateProduction(p) {
    // Les mini-unités d'un essaim sortent en priorité, dès que la place se libère.
    if (p.backlog.length) {
      const def = getUnitDef(p.backlog[0]);
      if (this.#exitClear(p, def.spacing)) { this.#spawn(p, def); p.backlog.shift(); }
      return;
    }
    if (!p.queue.length) return;
    const def = getUnitDef(p.queue[0]);
    if (p.prodTicks < def.prodTicks) p.prodTicks++;
    if (p.prodTicks < def.prodTicks) return;
    const first = def.trait === 'swarm' ? getUnitDef(`${def.id}__mini`) : def;
    if (!this.#exitClear(p, first.spacing)) return; // prête, attend que la sortie se libère
    this.#spawn(p, first);
    if (def.trait === 'swarm') for (let i = 1; i < T.swarm.count; i++) p.backlog.push(first.id);
    p.queue.shift();
    p.prodTicks = 0;
    p.stats.unitsSent++;
  }

  // ---------- Combat ----------

  attack(attacker, target) {
    const source = Game.sourceOf(attacker);
    if (attacker.def.melee) {
      this.dealDamage(source, target, attacker.def.damage);
    } else {
      this.projectiles.push(new Projectile(source, attacker.x, target, attacker.def.damage, rules.projectileSpeed));
      this.events.push({ type: 'shoot', side: attacker.side, x: attacker.x, era: attacker.def.era });
    }
  }

  // Ce qui caractérise l'auteur d'un coup (survit à sa mort pour les projectiles en vol).
  static sourceOf(unit) {
    const d = unit.def;
    return { side: unit.side, archetype: d.archetype, melee: d.melee, trait: d.trait, era: d.era };
  }

  dealDamage(source, target, amount, splash = true) {
    if (target.hp <= 0) return;
    let dmg = amount;
    if (target.kind === 'unit') {
      if (COUNTERS[source.archetype] === target.def.archetype) dmg *= COUNTER_BONUS;
      if (target.def.trait === 'armor' && !source.melee) dmg *= 1 - T.armor.rangedReduction;
    } else if (source.trait === 'antiDefense') {
      dmg *= T.antiDefense.multiplier;
    }
    const applied = Math.min(dmg, target.hp);
    target.hp -= applied;
    target.flash = 4;
    const atk = this.players[source.side];
    const def = this.players[target.side];
    atk.xp += applied * rules.xpPerDamageDealt;
    atk.stats.damageDealt += applied;
    def.xp += applied * rules.xpPerDamageTaken;
    def.stats.damageTaken += applied;
    this.events.push({ type: 'hit', side: target.side, x: target.x, kind: target.kind, amount: applied });

    if (splash && source.trait === 'zone') {
      const center = target.x;
      for (const u of this.units) {
        if (u === target || u.side === source.side || u.hp <= 0) continue;
        if (Math.abs(u.x - center) <= T.zone.radius) this.dealDamage(source, u, amount * T.zone.ratio, false);
      }
      this.events.push({ type: 'splash', side: source.side, x: center, era: source.era });
    }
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
      this.events.push({ type: 'death', side: u.side, x: u.x, bounty, archetype: u.def.archetype, era: u.def.era });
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
    for (const p of this.players) {
      mix(p.era); mix(p.bandwidth); mix(p.xp); mix(p.base.hp); mix(p.queue.length); mix(p.prodTicks); mix(p.backlog.length);
    }
    for (const u of this.units) { mix(u.id); mix(u.x); mix(u.hp); mix(u.cooldown); }
    for (const pr of this.projectiles) { mix(pr.x); mix(pr.damage); }
    return h >>> 0;
  }
}
