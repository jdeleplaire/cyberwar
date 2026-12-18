// Simulation pure et déterministe : aucune dépendance au DOM, au temps réel ou à Math.random.
// Toute action d'un joueur passe par une commande -> prêt pour le lockstep (étape 5).
import {
  ECONOMY, boostCost,
  rules, getEra, getUnitDef, getUnitsForEra, COUNTERS, COUNTER_BONUS, ERA_COUNT,
  TURRETS, getTurretDef, turretCost, turretUpgradeCost, slotUnlockCost, turretStats,
  POWER_RULES, getPowerForEra,
} from '../data/catalog.js';
import { createRng } from './rng.js';
import { POWER_EFFECTS, runScheduled } from './powers.js';
import { Base } from '../entities/Base.js';
import { Unit } from '../entities/Unit.js';
import { Turret } from '../entities/Turret.js';
import { Projectile } from '../entities/Projectile.js';

const T = rules.traits;

export class Game {
  // incomeBonus : bonus de revenu passif par joueur (seul "avantage" autorisé : IA Difficile).
  constructor({ seed = 1, incomeBonus = [0, 0] } = {}) {
    this.rules = rules;
    this.seed = seed >>> 0;
    this.rng = createRng(this.seed);
    this.tick = 0;
    this.units = [];
    this.projectiles = [];
    this.scheduled = []; // effets différés (frappes orbitales)
    this.nextId = 1;
    this.over = false;
    this.winner = null; // 0, 1 ou null (égalité)
    this.events = [];   // effets visuels/sonores, vidés par le consommateur (drainEvents)
    this.caches = [];   // paquets de données posés sur la voie : { id, x, ttl }
    this.nextCache = ECONOMY.cache.firstAt * rules.tickRate;
    this.players = [0, 1].map((side) => this.#createPlayer(side, incomeBonus[side] ?? 0));
  }

  #createPlayer(side, incomeBonus) {
    const era = getEra(1);
    const front = side === 0 ? rules.baseFront : rules.laneLength - rules.baseFront;
    return {
      side,
      era: 1,
      incomeBonus,
      boost: 0, // niveau d'amélioration de débit
      bandwidth: rules.startBandwidth,
      xp: 0,
      base: new Base(side, era.baseHp, front),
      queue: [],
      prodTicks: 0,
      backlog: [], // mini-unités d'un essaim en attente de sortie
      slots: Array.from({ length: TURRETS.slots.max }, () => null), // Turret | null
      slotsUnlocked: TURRETS.slots.initial,
      powerCooldown: POWER_RULES.initialCooldown * rules.tickRate,
      haste: 0,
      hasteBonus: 0,
      stats: {
        damageDealt: 0, damageTaken: 0, unitsSent: 0, kills: 0, bandwidthEarned: 0,
        evolveTicks: [], powersUsed: 0, turretsBuilt: 0, cachesTaken: 0, bonusBandwidth: 0,
      },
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
    const p = this.players[side];
    let boost = 0;
    for (let i = 0; i < p.boost; i++) boost += ECONOMY.boosts[i].bonus;
    return getEra(p.era).income * (1 + p.incomeBonus + boost);
  }

  // Surcharge réseau (mort subite) : passé startMinutes, les défenses s'usent et les deux
  // bases perdent des PV de plus en plus vite (en % de leurs PV max). La base la plus
  // entamée tombe la première : une partie ne peut pas durer indéfiniment.
  overloadMinutes() {
    return Math.max(0, this.tick / (60 * rules.tickRate) - rules.overload.startMinutes);
  }

  turretEfficiency() {
    const o = rules.overload;
    return Math.max(o.turretMin, 1 - this.overloadMinutes() * o.turretDecayPerMinute);
  }

  // Défenses
  buildCost(side, turretId) { return turretCost(turretId, this.players[side].era); }
  upgradeCost(side, slot) {
    const t = this.players[side].slots[slot];
    return t ? turretUpgradeCost(t.id, this.players[side].era) : Infinity;
  }
  sellValue(side, slot) {
    const t = this.players[side].slots[slot];
    return t ? Math.floor(t.invested * TURRETS.sellRatio) : 0;
  }
  unlockCost(side) {
    const p = this.players[side];
    return p.slotsUnlocked < TURRETS.slots.max ? slotUnlockCost(p.slotsUnlocked, p.era) : Infinity;
  }
  canBuild(side, slot, turretId) {
    const p = this.players[side];
    return !this.over && slot >= 0 && slot < p.slotsUnlocked && !p.slots[slot]
      && p.bandwidth >= this.buildCost(side, turretId);
  }
  canUpgrade(side, slot) {
    const p = this.players[side];
    const t = p.slots[slot];
    return !this.over && !!t && t.level < TURRETS.upgrade.maxLevel && p.bandwidth >= this.upgradeCost(side, slot);
  }
  canSell(side, slot) {
    return !this.over && !!this.players[side].slots[slot];
  }
  canUnlock(side) {
    const p = this.players[side];
    return !this.over && p.slotsUnlocked < TURRETS.slots.max && p.bandwidth >= this.unlockCost(side);
  }

  // Pouvoir spécial
  power(side) { return getPowerForEra(this.players[side].era); }
  powerReady(side) { return this.players[side].powerCooldown <= 0; }
  canUsePower(side) {
    if (this.over || !this.powerReady(side)) return false;
    const pw = this.power(side);
    return POWER_EFFECTS[pw.effect].canUse(this, side);
  }

  // ---------- Commandes ----------

  applyCommand(cmd) {
    const side = cmd.player;
    const p = this.players[side];
    if (!p) return;
    switch (cmd.type) {
      case 'train':
        if (this.canTrain(side, cmd.unitId)) {
          p.bandwidth -= getUnitDef(cmd.unitId).cost;
          p.queue.push(cmd.unitId);
        }
        break;
      case 'evolve':
        if (this.canEvolve(side)) this.#evolve(p);
        break;
      case 'build':
        if (getTurretDef(cmd.turretId) && this.canBuild(side, cmd.slot, cmd.turretId)) {
          const cost = this.buildCost(side, cmd.turretId);
          const t = new Turret(cmd.turretId, cmd.slot, side);
          t.invested = cost;
          p.bandwidth -= cost;
          p.slots[cmd.slot] = t;
          p.stats.turretsBuilt++;
          this.events.push({ type: 'build', side, slot: cmd.slot, turretId: cmd.turretId });
        }
        break;
      case 'upgrade':
        if (this.canUpgrade(side, cmd.slot)) {
          const cost = this.upgradeCost(side, cmd.slot);
          const t = p.slots[cmd.slot];
          p.bandwidth -= cost;
          t.invested += cost;
          t.level++;
          if (t.id === 'honeypot' && t.downTicks === 0) t.decoyHp = t.maxDecoy(this);
          this.events.push({ type: 'upgrade', side, slot: cmd.slot });
        }
        break;
      case 'sell':
        if (this.canSell(side, cmd.slot)) {
          p.bandwidth += this.sellValue(side, cmd.slot);
          p.slots[cmd.slot] = null;
          this.events.push({ type: 'sell', side, slot: cmd.slot });
        }
        break;
      case 'boost':
        if (this.canBoost(side)) {
          p.bandwidth -= this.nextBoost(side).cost;
          p.boost++;
          this.events.push({ type: 'boost', side, level: p.boost });
        }
        break;
      case 'unlock':
        if (this.canUnlock(side)) {
          p.bandwidth -= this.unlockCost(side);
          p.slotsUnlocked++;
          this.events.push({ type: 'unlock', side });
        }
        break;
      case 'power':
        if (this.canUsePower(side)) {
          const pw = this.power(side);
          POWER_EFFECTS[pw.effect].cast(this, side, pw);
          p.powerCooldown = POWER_RULES.cooldown * rules.tickRate;
          p.stats.powersUsed++;
          this.events.push({ type: 'power', side, power: pw.id, name: pw.name, effect: pw.effect, era: p.era });
        }
        break;
      default:
        break;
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

  // Amélioration de débit suivante : { name, bonus, cost } ou null si tout est acheté.
  nextBoost(side) {
    const p = this.players[side];
    const b = ECONOMY.boosts[p.boost];
    return b ? { ...b, level: p.boost + 1, cost: boostCost(p.boost, p.era) } : null;
  }

  canBoost(side) {
    const b = this.nextBoost(side);
    return !this.over && !!b && this.players[side].bandwidth >= b.cost;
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
      if (p.powerCooldown > 0) p.powerCooldown--;
      if (p.haste > 0) p.haste--;
      this.#updateProduction(p);
    }

    // Les défenses posent le ralentissement avant que les unités bougent.
    for (const u of this.units) u.slow = 0;
    for (const p of this.players) for (const t of p.slots) if (t) t.update(this);

    for (const u of this.units) if (u.hp > 0) u.update(this);
    for (const pr of this.projectiles) pr.update(this);
    this.projectiles = this.projectiles.filter((pr) => !pr.dead);

    if (this.scheduled.length) {
      const due = this.scheduled.filter((j) => j.tick <= this.tick);
      this.scheduled = this.scheduled.filter((j) => j.tick > this.tick);
      for (const j of due) runScheduled(this, j);
    }

    this.#updateCaches();
    this.#removeDead();
    const over = this.overloadMinutes();
    if (over > 0) {
      const frac = (rules.overload.baseDrainPerMinute2 * over) / (60 * rules.tickRate);
      for (const p of this.players) p.base.hp = Math.max(0, p.base.hp - p.base.maxHp * frac);
    }
    for (const p of this.players) if (p.base.flash > 0) p.base.flash--;

    this.tick++;
    this.#checkEnd();
  }

  // Paquets de données : apparaissent au milieu de la voie ; la première unité qui passe dessus
  // rapporte à son camp quelques secondes de revenu. Position tirée avec l'aléa seedé.
  #updateCaches() {
    const cfg = ECONOMY.cache;
    if (this.tick >= this.nextCache) {
      this.nextCache = this.tick + cfg.interval * rules.tickRate;
      const x = rules.laneLength / 2 + this.rng.int(cfg.spread * 2 + 1) - cfg.spread;
      const c = { id: this.nextId++, x, ttl: cfg.lifetime * rules.tickRate };
      this.caches.push(c);
      this.events.push({ type: 'cacheSpawn', x });
    }
    for (const c of this.caches) {
      c.ttl--;
      const u = this.units.find((v) => v.hp > 0 && Math.abs(v.x - c.x) <= cfg.pickupRange);
      if (!u) continue;
      const p = this.players[u.side];
      const amount = Math.round(this.income(u.side) * cfg.incomeSeconds);
      p.bandwidth += amount;
      p.stats.bandwidthEarned += amount;
      p.stats.bonusBandwidth += amount;
      p.stats.cachesTaken++;
      c.ttl = 0;
      this.events.push({ type: 'cache', side: u.side, x: c.x, amount });
    }
    this.caches = this.caches.filter((c) => c.ttl > 0);
  }

  #exitClear(p, spacing) {
    const x = p.base.front;
    return !this.units.some((u) => u.side === p.side && Math.abs(u.x - x) < (u.def.spacing + spacing) / 2);
  }

  #spawn(p, def) {
    const u = new Unit(this.nextId++, p.side, def, p.base.front);
    this.units.push(u);
    this.events.push({ type: 'spawn', side: p.side, x: u.x, era: def.era, archetype: def.archetype });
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

  // Ce qui caractérise l'auteur d'un coup (survit à sa mort pour les projectiles en vol).
  static sourceOf(unit) {
    const d = unit.def;
    return {
      side: unit.side, archetype: d.archetype, ranged: !d.melee, trait: d.trait, era: d.era,
      splash: d.trait === 'zone' ? T.zone : null,
    };
  }

  attack(attacker, target) {
    const source = Game.sourceOf(attacker);
    if (attacker.def.melee) {
      this.dealDamage(source, target, attacker.def.damage);
    } else {
      this.projectiles.push(new Projectile(source, attacker.x, target, attacker.def.damage, rules.projectileSpeed));
      this.events.push({ type: 'shoot', side: attacker.side, x: attacker.x, era: attacker.def.era });
    }
  }

  turretFire(turret, stats, target) {
    const source = {
      side: turret.side, archetype: 'turret', ranged: true, trait: null, era: stats.era,
      bonusVs: stats.bonusVs ?? null, bonus: stats.bonus ?? 1, splash: stats.splash ?? null,
      slot: turret.slot, turretId: turret.id,
    };
    const x = this.players[turret.side].base.front;
    this.projectiles.push(new Projectile(source, x, target, stats.damage * this.turretEfficiency(), rules.projectileSpeed * 1.5));
    this.events.push({ type: 'turretShot', side: turret.side, slot: turret.slot, turretId: turret.id });
  }

  dealDamage(source, target, amount, splash = true) {
    if (target.hp <= 0) return;
    let dmg = amount;
    let absorbed = 0;
    if (target.kind === 'unit') {
      if (COUNTERS[source.archetype] === target.def.archetype) dmg *= COUNTER_BONUS;
      if (source.bonusVs && source.bonusVs === target.def.archetype) dmg *= source.bonus;
      if (target.def.trait === 'armor' && source.ranged) dmg *= 1 - T.armor.rangedReduction;
    } else {
      if (source.trait === 'antiDefense') dmg *= T.antiDefense.multiplier;
      const r = this.#baseMitigation(target.side, dmg);
      dmg = r.dmg;
      absorbed = r.absorbed;
    }
    const applied = Math.min(dmg, target.hp);
    target.hp -= applied;
    target.flash = 4;
    const counted = applied + absorbed;
    const atk = this.players[source.side];
    const def = this.players[target.side];
    atk.xp += counted * rules.xpPerDamageDealt;
    atk.stats.damageDealt += counted;
    def.xp += counted * rules.xpPerDamageTaken;
    def.stats.damageTaken += counted;
    this.events.push({ type: 'hit', side: target.side, x: target.x, kind: target.kind, amount: applied, absorbed });

    if (splash && source.splash) {
      const center = target.x;
      for (const u of this.units) {
        if (u === target || u.side === source.side || u.hp <= 0) continue;
        if (Math.abs(u.x - center) <= source.splash.radius) this.dealDamage(source, u, amount * source.splash.ratio, false);
      }
      this.events.push({ type: 'splash', side: source.side, x: center, era: source.era });
    }
  }

  // Proxy (meilleur bouclier, non cumulable) puis Honeypot (leurre qui encaisse).
  #baseMitigation(side, dmg) {
    const p = this.players[side];
    let reduction = 0;
    for (const t of p.slots) {
      if (t && t.id === 'proxy') reduction = Math.max(reduction, turretStats(t.id, p.era, t.level).reduction);
    }
    dmg *= 1 - reduction;
    let absorbed = 0;
    for (const t of p.slots) {
      if (!t || t.id !== 'honeypot' || t.downTicks > 0 || dmg <= 0) continue;
      if (t.decoyHp === null) t.decoyHp = t.maxDecoy(this);
      const a = Math.min(t.decoyHp, dmg);
      t.decoyHp -= a;
      dmg -= a;
      absorbed += a;
      if (t.decoyHp <= 0) {
        t.downTicks = turretStats(t.id, p.era, t.level).recoverTicks;
        this.events.push({ type: 'decoyDown', side, slot: t.slot });
      }
    }
    return { dmg, absorbed };
  }

  #removeDead() {
    const alive = [];
    for (const u of this.units) {
      if (u.hp > 0) { alive.push(u); continue; }
      const killer = this.players[1 - u.side];
      // Pendant la surcharge réseau, plus de prime : défendre ne rapporte plus.
      const bounty = this.overloadMinutes() > 0 ? 0 : u.def.cost * rules.bountyRatio;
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
    if (l && r) {
      // Chute simultanée (mort subite) : départage aux dégâts infligés.
      const [d0, d1] = this.players.map((p) => p.stats.damageDealt);
      this.winner = d0 === d1 ? null : d0 > d1 ? 0 : 1;
    } else {
      this.winner = l ? 1 : 0;
    }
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
    mix(this.rng.state);
    for (const p of this.players) {
      mix(p.era); mix(p.bandwidth); mix(p.xp); mix(p.base.hp); mix(p.queue.length); mix(p.prodTicks);
      mix(p.backlog.length); mix(p.powerCooldown); mix(p.haste); mix(p.slotsUnlocked);
      for (const t of p.slots) { if (t) { mix(t.slot); mix(t.level); mix(t.cooldown); mix(t.decoyHp ?? -1); mix(t.downTicks); } }
    }
    for (const u of this.units) { mix(u.id); mix(u.side); mix(u.x); mix(u.hp); mix(u.cooldown); mix(u.stun); }
    for (const pr of this.projectiles) { mix(pr.x); mix(pr.damage); }
    mix(this.scheduled.length);
    for (const p of this.players) mix(p.boost);
    for (const c of this.caches) { mix(c.x); mix(c.ttl); }
    return h >>> 0;
  }
}
