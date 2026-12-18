// IA de base (étapes 1-3) : contre-sélection, élite quand elle est riche, évolution dès que possible,
// défenses et pouvoir spécial utilisés quand ils valent le coup.
// Elle ne lit que l'état visible et passe par les mêmes commandes que le joueur.
// Les 3 niveaux de difficulté arrivent à l'étape 4.
import { createRng } from '../core/rng.js';
import { COUNTERS } from '../data/catalog.js';

const counterOf = (arch) => Object.keys(COUNTERS).find((a) => COUNTERS[a] === arch);

export class Bot {
  constructor(side, seed) {
    this.side = side;
    this.rng = createRng(seed);
    this.nextThink = 30;
    this.reserve = 0;
  }

  think(game) {
    if (game.over) return [];
    const cmds = [];
    if (game.canEvolve(this.side)) cmds.push({ player: this.side, type: 'evolve' });
    if (game.tick < this.nextThink) return cmds;
    this.nextThink = game.tick + 20 + this.rng.int(20);

    const me = game.players[this.side];
    const power = this.#power(game);
    if (power) cmds.push(power);
    const defense = this.#defense(game);
    if (defense) { cmds.push(defense); return cmds; }
    if (me.queue.length >= 2) return cmds;

    const options = game.availableUnits(this.side);
    const byArch = Object.fromEntries(options.map((d) => [d.archetype, d]));

    // Menace : PV ennemis par archétype, pondérés par la proximité de ma base.
    const threat = {};
    let danger = false;
    for (const u of game.units) {
      if (u.side === this.side) continue;
      const distToMe = Math.abs(u.x - me.base.front);
      const w = 1 + (game.rules.laneLength - distToMe) / game.rules.laneLength;
      threat[u.def.archetype] = (threat[u.def.archetype] ?? 0) + u.hp * w;
      if (distToMe < 250) danger = true;
    }
    const main = Object.keys(threat).sort((a, b) => threat[b] - threat[a])[0];

    let choice;
    const elite = byArch.elite;
    if (elite && me.bandwidth >= elite.cost * 1.3 && this.rng.next() < 0.6) choice = elite;
    else if (main && this.rng.next() < 0.75) choice = byArch[counterOf(main)];
    if (!choice) choice = this.rng.pick(options.filter((d) => d.archetype !== 'elite'));

    if (me.bandwidth >= choice.cost + this.reserve) {
      this.reserve = this.rng.int(Math.max(1, Math.round(choice.cost)));
      cmds.push({ player: this.side, type: 'train', unitId: choice.id });
    } else if (danger) {
      const cheapest = [...options].sort((a, b) => a.cost - b.cost)[0];
      if (me.bandwidth >= cheapest.cost) cmds.push({ player: this.side, type: 'train', unitId: cheapest.id });
    }
    return cmds;
  }

  // Pouvoir : lancé quand il touche assez de monde (ou une cible de valeur).
  #power(game) {
    if (!game.canUsePower(this.side)) return null;
    const pw = game.power(this.side);
    const me = game.players[this.side];
    const enemies = game.units.filter((u) => u.side !== this.side);
    const allies = game.units.filter((u) => u.side === this.side);
    const near = enemies.filter((u) => Math.abs(u.x - me.base.front) < 400).length;
    let use;
    switch (pw.effect) {
      case 'haste': use = allies.length >= 4; break;
      case 'strike':
      case 'convert': use = enemies.some((u) => u.def.archetype === 'elite' || u.def.archetype === 'tank'); break;
      default: use = enemies.length >= 4 || near >= 3;
    }
    return use ? { player: this.side, type: 'power' } : null;
  }

  // Défenses : remplit les emplacements quand il y a de la marge, puis améliore.
  #defense(game) {
    const side = this.side;
    const me = game.players[side];
    const elite = game.availableUnits(side).find((d) => d.archetype === 'elite');
    const margin = elite ? elite.cost * 0.6 : 50;
    const free = me.slots.findIndex((t, i) => i < me.slotsUnlocked && !t);
    if (free >= 0) {
      const enemyTanks = game.units.filter((u) => u.side !== side && u.def.archetype === 'tank').length;
      const hpRatio = me.base.hp / me.base.maxHp;
      const owned = new Set(me.slots.filter(Boolean).map((t) => t.id));
      let pick = 'pare_feu';
      if (owned.has('pare_feu')) pick = enemyTanks >= 2 ? 'antivirus' : 'ids_ips';
      if (hpRatio < 0.6 && !owned.has('proxy')) pick = 'proxy';
      else if (hpRatio < 0.8 && !owned.has('honeypot') && owned.size >= 2) pick = 'honeypot';
      if (me.bandwidth >= game.buildCost(side, pick) + margin) return { player: side, type: 'build', slot: free, turretId: pick };
      return null;
    }
    if (game.canUnlock(side) && me.bandwidth >= game.unlockCost(side) + margin * 2) return { player: side, type: 'unlock' };
    const up = me.slots.findIndex((t, i) => t && game.canUpgrade(side, i));
    if (up >= 0 && me.bandwidth >= game.upgradeCost(side, up) + margin * 2 && this.rng.next() < 0.3) {
      return { player: side, type: 'upgrade', slot: up };
    }
    return null;
  }
}
