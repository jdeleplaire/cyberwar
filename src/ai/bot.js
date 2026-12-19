// IA à 3 niveaux (paramètres dans levels.json).
// Elle ne lit que ce qu'un joueur voit à l'écran (unités sur la voie, bases, défenses)
// et agit uniquement par commandes, comme un joueur : aucune triche, sauf le bonus
// de revenu du niveau Difficile, appliqué par la simulation (Game.incomeBonus).
import { createRng } from '../core/rng.js';
import { counterOf } from '../data/catalog.js';
import LEVELS from './levels.json' with { type: 'json' };

export const AI_LEVELS = LEVELS;
export const AI_LEVEL_IDS = ['facile', 'normal', 'difficile'];


export class Bot {
  constructor(side, seed, level = 'normal') {
    this.side = side;
    this.level = LEVELS[level] ? level : 'normal';
    this.cfg = LEVELS[this.level];
    this.rng = createRng(seed);
    this.nextThink = 30;
    this.reserve = 0;
    this.evolveReadySince = null;
    this.powerReadySince = null;
    this.saving = false; // mode "vague" : on économise pour envoyer un groupe
    this.savingSince = 0;
    this.goal = null;    // achat planifié : { cost, cmd, era, valid(game) }
    this.savings = 0;    // part de la bande passante réservée à l'objectif
    this.lastThink = 0;
    this.openingDone = !this.cfg.opening;
  }

  static incomeBonus(level) {
    return LEVELS[level]?.incomeBonus ?? 0;
  }

  think(game) {
    if (game.over) return [];
    const cmds = [];
    const evolve = this.#evolve(game);
    if (evolve) cmds.push(evolve);
    if (game.tick < this.nextThink) return cmds;
    this.nextThink = game.tick + this.cfg.thinkMin + this.rng.int(this.cfg.thinkVar + 1);

    const view = this.#observe(game);
    const power = this.#power(game, view);
    if (power) cmds.push(power);

    // Ouverture : une défense achetée tout de suite, comme le ferait un bon joueur
    // (une tourelle précoce tue les premières unités adverses et rapporte primes et XP).
    if (!this.openingDone) {
      this.openingDone = view.me.slots.some(Boolean) || game.tick > 60 * game.rules.tickRate;
      if (!this.openingDone && view.danger === 0 && game.canBuild(this.side, 0, this.cfg.opening)) {
        cmds.push({ player: this.side, type: 'build', slot: 0, turretId: this.cfg.opening });
        this.openingDone = true;
        return cmds;
      }
    }

    // Épargne : une part du revenu (savingsRate) est réservée aux achats planifiés
    // (défense, emplacement, amélioration, élite) ; le reste finance les unités.
    const elapsed = (game.tick - this.lastThink) / game.rules.tickRate;
    this.lastThink = game.tick;
    const cap = Math.min(view.me.bandwidth, this.goal ? this.goal.cost : Infinity);
    this.savings = Math.min(cap, this.savings + elapsed * game.income(this.side) * this.cfg.savingsRate);
    if (this.goal && (this.goal.era !== view.me.era || !this.goal.valid(game))) this.goal = null;
    this.goal ??= this.#pickGoal(game, view);
    if (this.goal && this.savings >= this.goal.cost && view.me.bandwidth >= this.goal.cost) {
      cmds.push(this.goal.cmd);
      this.savings -= this.goal.cost;
      this.goal = null;
      return cmds;
    }
    const train = this.#train(game, view, this.goal ? Math.min(this.savings, this.goal.cost) : 0);
    if (train) cmds.push(...train);
    return cmds;
  }

  // Ce que l'IA "voit" : composition ennemie pondérée par la proximité, danger, forces en présence.
  #observe(game) {
    const me = game.players[this.side];
    const L = game.rules.laneLength;
    const threat = {};
    let danger = 0;
    let enemyCount = 0;
    let allyCount = 0;
    let alliesForward = 0;
    let enemyHp = 0;
    let allyHp = 0;
    let allyTank = false;
    const dangerRadius = this.cfg.dangerRadius ?? 250;
    for (const u of game.units) {
      const dist = Math.abs(u.x - me.base.front);
      if (u.side === this.side) {
        allyCount++;
        allyHp += u.hp;
        if (u.def.archetype === 'tank') allyTank = true;
        if (dist > L * 0.55) alliesForward++;
        continue;
      }
      enemyCount++;
      enemyHp += u.hp;
      const w = 1 + (L - dist) / L;
      threat[u.def.archetype] = (threat[u.def.archetype] ?? 0) + u.hp * w;
      if (dist < dangerRadius) danger++;
    }
    const main = Object.keys(threat).sort((a, b) => threat[b] - threat[a])[0] ?? null;
    const baseHpRatio = me.base.hp / me.base.maxHp;
    return { me, threat, main, danger, enemyCount, allyCount, alliesForward, enemyHp, allyHp, allyTank, baseHpRatio };
  }

  #evolve(game) {
    if (!game.canEvolve(this.side)) { this.evolveReadySince = null; return null; }
    this.evolveReadySince ??= game.tick;
    if (game.tick - this.evolveReadySince < this.cfg.evolveDelay * game.rules.tickRate) return null;
    return { player: this.side, type: 'evolve' };
  }

  // ---------- Production ----------
  #train(game, v, reserved) {
    const { me } = v;
    const cfg = this.cfg;
    if (me.queue.length >= cfg.maxQueue) return null;
    const options = game.availableUnits(this.side);
    const byArch = Object.fromEntries(options.map((d) => [d.archetype, d]));
    const basic = options.filter((d) => d.archetype !== 'elite');
    const cheapest = [...options].sort((a, b) => a.cost - b.cost)[0];

    // Danger : défendre tout de suite, quitte à puiser dans l'épargne.
    if (v.danger > 0) {
      let counter = v.main && byArch[counterOf(v.main)];
      // Face à une élite : un tank pour encaisser devant, des unités à distance derrière.
      if (v.main === 'elite' && !v.allyTank && byArch.tank) counter = byArch.tank;
      const smart = counter && this.rng.next() < cfg.counterChance;
      let pick = smart && me.bandwidth >= counter.cost ? counter : cheapest;
      // Jeter des unités rapides une à une dans une élite ne sert à rien : mieux vaut attendre le bon contre.
      if (smart && pick !== counter && v.main === 'elite' && v.baseHpRatio > 0.35) return null;
      if (me.bandwidth < pick.cost) return null;
      this.savings = Math.min(this.savings, me.bandwidth - pick.cost);
      return [this.#cmd(pick)];
    }
    const spendable = me.bandwidth - reserved;

    // Mode vague (Difficile) : économiser puis envoyer un groupe d'un coup.
    if (cfg.waveSize > 0) {
      const avg = basic.reduce((s, d) => s + d.cost, 0) / basic.length;
      const target = avg * cfg.waveSize;
      const calm = v.enemyCount === 0 || v.allyHp > v.enemyHp * 1.2;
      if (!this.saving && calm && me.queue.length === 0 && v.allyCount < 2 && spendable < target) {
        this.saving = true;
        this.savingSince = game.tick;
      }
      if (this.saving) {
        // On n'attend jamais longtemps la voie vide : au-delà de waveMaxWait, on envoie ce qu'on a.
        const waited = (game.tick - this.savingSince) / game.rules.tickRate;
        if (spendable < target && calm && waited < (cfg.waveMaxWait ?? 8)) return null;
        this.saving = false;
      }
    }

    let choice;
    if (v.main && this.rng.next() < cfg.counterChance) choice = byArch[counterOf(v.main)];
    if (!choice) choice = this.rng.pick(basic);

    if (spendable < choice.cost + this.reserve) return null;
    this.reserve = this.rng.int(Math.max(1, Math.round(choice.cost * 0.25)));
    const cmds = [this.#cmd(choice)];
    // En vague, ou si l'argent dort (fillQueue), on remplit la file tant que le budget suit.
    if (cfg.waveSize > 0 || cfg.fillQueue) {
      let budget = spendable - choice.cost;
      for (let i = me.queue.length + 1; i < cfg.maxQueue; i++) {
        const next = v.main && this.rng.next() < cfg.counterChance ? byArch[counterOf(v.main)] : this.rng.pick(basic);
        if (!next || budget < next.cost) break;
        budget -= next.cost;
        cmds.push(this.#cmd(next));
      }
    }
    return cmds;
  }

  #cmd(def) {
    return { player: this.side, type: 'train', unitId: def.id };
  }

  // ---------- Pouvoir spécial ----------
  #power(game, v) {
    if (!game.canUsePower(this.side)) { this.powerReadySince = null; return null; }
    this.powerReadySince ??= game.tick;
    if (game.tick - this.powerReadySince < this.cfg.powerDelay * game.rules.tickRate) return null;
    const pw = game.power(this.side);
    const min = this.cfg.powerMinTargets;
    const enemies = game.units.filter((u) => u.side !== this.side);
    const valuable = enemies.some((u) => u.def.archetype === 'elite' || (u.def.archetype === 'tank' && u.def.era >= game.players[this.side].era));
    let use;
    switch (pw.effect) {
      case 'haste': use = v.allyCount >= min && (this.level !== 'difficile' || v.alliesForward >= 2); break;
      case 'strike':
      case 'convert': use = valuable || enemies.length >= min + 2; break;
      case 'freeze':
      case 'pushBack': use = v.danger >= Math.max(1, min - 2) || enemies.length >= min + 1; break;
      default: use = enemies.length >= min;
    }
    return use ? { player: this.side, type: 'power' } : null;
  }

  // ---------- Objectifs d'épargne ----------
  #pickGoal(game, v) {
    const side = this.side;
    const { me } = v;
    const cfg = this.cfg;
    const era = me.era;
    const built = me.slots.filter(Boolean).length;
    const free = me.slots.findIndex((t, i) => i < me.slotsUnlocked && !t);
    const candidates = [];

    if (free >= 0 && built < cfg.maxSlots) {
      const turretId = this.#chooseTurret(game, v);
      candidates.push({
        weight: 3, cost: game.buildCost(side, turretId), era,
        cmd: { player: side, type: 'build', slot: free, turretId },
        valid: (g) => !g.players[side].slots[free],
      });
    } else if (cfg.unlock && free < 0 && me.slotsUnlocked < cfg.maxSlots && me.slotsUnlocked < me.slots.length) {
      candidates.push({
        weight: 1, cost: game.unlockCost(side), era,
        cmd: { player: side, type: 'unlock' },
        valid: (g) => g.players[side].slotsUnlocked === me.slotsUnlocked,
      });
    }
    if (cfg.upgrades) {
      const up = me.slots.findIndex((t) => t && t.level < 3);
      if (up >= 0) {
        candidates.push({
          weight: 1, cost: game.upgradeCost(side, up), era,
          cmd: { player: side, type: 'upgrade', slot: up },
          valid: (g) => !!g.players[side].slots[up] && g.players[side].slots[up].level < 3,
        });
      }
    }
    // Améliorations de débit : surtout rentables tôt (le bonus s'applique à toutes les ères suivantes).
    const nb = game.nextBoost(side);
    if (nb && me.boost < (cfg.maxBoost ?? 0)) {
      const level = me.boost;
      candidates.push({
        weight: era <= 3 ? (cfg.boostWeight ?? 3) : 1, cost: nb.cost, era,
        cmd: { player: side, type: 'boost' },
        valid: (g) => g.players[side].boost === level,
      });
    }
    const elite = game.availableUnits(side).find((d) => d.archetype === 'elite');
    if (elite && this.rng.next() < cfg.eliteChance) {
      candidates.push({
        weight: 2, cost: elite.cost, era,
        cmd: { player: side, type: 'train', unitId: elite.id },
        valid: (g) => g.players[side].queue.length < g.rules.queueMax,
      });
    }
    if (!candidates.length) return null;
    const total = candidates.reduce((s, c) => s + c.weight, 0);
    let r = this.rng.next() * total;
    for (const c of candidates) { r -= c.weight; if (r <= 0) return c; }
    return candidates[candidates.length - 1];
  }

  #chooseTurret(game, v) {
    const owned = new Set(v.me.slots.filter(Boolean).map((t) => t.id));
    const hpRatio = v.me.base.hp / v.me.base.maxHp;
    const tanks = v.threat.tank ?? 0;
    const total = Object.values(v.threat).reduce((s, x) => s + x, 0) || 1;
    if (!owned.has('pare_feu')) return 'pare_feu';
    if (this.cfg.opening && !owned.has('honeypot')) return 'honeypot';
    if (hpRatio < 0.6 && !owned.has('proxy')) return 'proxy';
    if (this.level === 'facile') return this.rng.pick(['antivirus', 'ids_ips']);
    if (tanks / total > 0.4 && !owned.has('antivirus')) return 'antivirus';
    if (v.enemyCount >= 6 && !owned.has('ids_ips')) return 'ids_ips';
    if (hpRatio < 0.85 && !owned.has('honeypot')) return 'honeypot';
    for (const id of ['antivirus', 'ids_ips', 'proxy', 'honeypot']) if (!owned.has(id)) return id;
    return 'pare_feu';
  }
}
