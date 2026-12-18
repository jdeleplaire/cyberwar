// IA de base (étapes 1-2) : contre-sélection + élite quand elle est riche + évolution dès que possible.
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
}
