import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { Bot, AI_LEVEL_IDS } from '../src/ai/bot.js';
import { getUnitDef, getEra, isCounter, counterOf } from '../src/data/catalog.js';

function runMatch(seed, maxTicks = 60 * 60 * 25) {
  const g = new Game({ seed });
  const bots = [new Bot(0, seed ^ 0x1234, 'normal'), new Bot(1, seed ^ 0x9e3779b9, 'normal')];
  const hashes = [];
  while (!g.over && g.tick < maxTicks) {
    g.step([...bots[0].think(g), ...bots[1].think(g)]);
    g.drainEvents();
    if (g.tick % 600 === 0) hashes.push(g.hash());
  }
  return { g, hashes };
}

const mmss = (t) => `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}`;

test('les stats correspondent au tableau d\'équilibrage', () => {
  const p = getUnitDef('paquet_perdu');
  assert.deepEqual([p.cost, p.hp, p.damage, p.range, p.speed], [15, 40, 8, 20, 70]);
  const t = getUnitDef('boucle_routage');
  assert.deepEqual([t.cost, t.hp, t.damage], [35, 170, 14]);
  const e8 = getUnitDef('singularite');
  assert.deepEqual([e8.cost, e8.hp, e8.damage], [2050, 7500, 700]);
  const e1 = getUnitDef('ver_morris');
  assert.deepEqual([e1.cost, e1.prodTime, e1.hp, e1.damage], [120, 6, 280, 26]);
  const mini = getUnitDef('ddos__mini');
  assert.equal(mini.hp, 52);
});

test('distance contre tank et élite (bonus x1,5), pas les autres', () => {
  assert.ok(isCounter('distance', 'elite') && isCounter('distance', 'tank'));
  assert.ok(!isCounter('distance', 'rapide') && !isCounter('elite', 'tank'));
  assert.equal(counterOf('elite'), 'distance');
  assert.equal(counterOf('distance'), 'rapide');
});

test('simulation déterministe (même seed + mêmes commandes = même état)', () => {
  const a = runMatch(42);
  const b = runMatch(42);
  assert.deepEqual(a.hashes, b.hashes);
  assert.equal(a.g.hash(), b.g.hash());
});

test('une commande invalide est ignorée', () => {
  const g = new Game({ seed: 1 });
  for (let i = 0; i < 10; i++) g.step([{ player: 0, type: 'train', unitId: 'boucle_routage' }]);
  assert.ok(g.players[0].queue.length <= 5);
  assert.ok(g.players[0].bandwidth >= 0);
  g.step([{ player: 0, type: 'train', unitId: 'singularite' }]); // pas dispo à l'ère 1
  g.step([{ player: 0, type: 'evolve' }]);                       // pas assez d'XP
  assert.ok(!g.players[0].queue.includes('singularite'));
  assert.equal(g.players[0].era, 1);
});

test('évolution : XP consommée, PV max augmentés, soin de 25 %', () => {
  const g = new Game({ seed: 1 });
  const p = g.players[0];
  p.xp = 1050;
  p.base.hp = 250; // 50 %
  g.step([{ player: 0, type: 'evolve' }]);
  assert.equal(p.era, 2);
  assert.equal(p.xp, 200);
  assert.equal(p.base.maxHp, getEra(2).baseHp);
  assert.equal(p.base.hp, 0.5 * 800 + 0.25 * 800);
  assert.ok(g.availableUnits(0).every((d) => d.era === 2));
});

test('essaim : un DDoS acheté = 5 mini-unités', () => {
  const g = new Game({ seed: 1 });
  const p = g.players[0];
  p.era = 5;
  p.bandwidth = 1000;
  g.step([{ player: 0, type: 'train', unitId: 'ddos' }]);
  for (let i = 0; i < 400; i++) g.step();
  assert.equal(g.units.filter((u) => u.side === 0 && u.def.id === 'ddos__mini').length, 5);
});

test('l\'IA détruit la base d\'un joueur inactif', () => {
  const g = new Game({ seed: 3 });
  const bot = new Bot(1, 99);
  while (!g.over && g.tick < 60 * 60 * 10) { g.step(bot.think(g)); g.drainEvents(); }
  console.log(`  IA vs inactif : fin à ${mmss(g.tick)}`);
  assert.equal(g.winner, 1);
});

function duel(levelA, levelB, seed) {
  const g = new Game({ seed, incomeBonus: [Bot.incomeBonus(levelA), Bot.incomeBonus(levelB)] });
  const bots = [new Bot(0, seed * 31, levelA), new Bot(1, seed * 77, levelB)];
  while (!g.over && g.tick < 60 * 60 * 30) { g.step([...bots[0].think(g), ...bots[1].think(g)]); g.drainEvents(); }
  return g;
}

test('niveaux d\'IA : chaque niveau bat le niveau inférieur (majorité sur 5 parties)', () => {
  for (const [hi, lo] of [['normal', 'facile'], ['difficile', 'normal'], ['difficile', 'facile']]) {
    let wins = 0;
    const times = [];
    for (let seed = 1; seed <= 5; seed++) {
      const g = duel(hi, lo, seed);
      if (g.winner === 0) wins++;
      times.push(mmss(g.tick));
    }
    console.log(`  ${hi} contre ${lo} : ${wins}/5 victoires (${times.join(' ')})`);
    assert.ok(wins >= 3, `${hi} devrait battre ${lo}`);
  }
});

test('mort subite : toute partie se termine avant 20 min', () => {
  for (const lv of AI_LEVEL_IDS) {
    const g = duel(lv, lv, 4);
    assert.ok(g.over && g.tick < 60 * 60 * 20, `${lv} contre ${lv} : fin à ${mmss(g.tick)}`);
  }
});

test('bonus de revenu du Difficile appliqué par la simulation', () => {
  const g = new Game({ seed: 1, incomeBonus: [0, Bot.incomeBonus('difficile')] });
  assert.ok(Math.abs(g.income(0) - 3.3) < 1e-9);
  assert.ok(Math.abs(g.income(1) - 3.96) < 1e-9);
});

test('IA contre IA : rythme des ères (mesure)', () => {
  for (const seed of [7, 8, 9, 10, 11]) {
    const { g } = runMatch(seed);
    const evo = g.players.map((p) => p.stats.evolveTicks.map(mmss).join(' '));
    console.log(`  seed ${seed} : ${g.over ? `vainqueur ${g.winner}` : 'pas de vainqueur'} à ${mmss(g.tick)} | ères J0 ${g.players[0].era} [${evo[0]}] | J1 ${g.players[1].era} [${evo[1]}]`);
  }
});

test('défenses : achat, amélioration, revente à 50 %', () => {
  const g = new Game({ seed: 1 });
  const p = g.players[0];
  p.bandwidth = 1000;
  g.step([{ player: 0, type: 'build', slot: 0, turretId: 'pare_feu' }]);
  assert.equal(p.slots[0].id, 'pare_feu');
  g.step([{ player: 0, type: 'build', slot: 2, turretId: 'proxy' }]); // emplacement verrouillé
  assert.equal(p.slots[2], null);
  g.step([{ player: 0, type: 'unlock' }]);
  assert.equal(p.slotsUnlocked, 3);
  g.step([{ player: 0, type: 'upgrade', slot: 0 }]);
  assert.equal(p.slots[0].level, 2);
  const invested = p.slots[0].invested;
  const before = p.bandwidth;
  g.step([{ player: 0, type: 'sell', slot: 0 }]);
  assert.equal(p.slots[0], null);
  assert.ok(Math.abs(p.bandwidth - before - Math.floor(invested * 0.5)) < 0.2);
});

test('défenses : le pare-feu tire et le proxy protège la base', () => {
  const g = new Game({ seed: 1 });
  g.players[0].bandwidth = 1000;
  g.players[1].bandwidth = 1000;
  g.step([{ player: 0, type: 'build', slot: 0, turretId: 'pare_feu' }, { player: 1, type: 'train', unitId: 'boucle_routage' }]);
  for (let i = 0; i < 60 * 30; i++) g.step();
  assert.ok(g.players[0].stats.damageDealt > 0, 'le pare-feu a infligé des dégâts');
  const g2 = new Game({ seed: 1 });
  g2.players[0].bandwidth = 1000;
  g2.step([{ player: 0, type: 'build', slot: 0, turretId: 'proxy' }]);
  g2.dealDamage({ side: 1, archetype: 'rapide', ranged: false, trait: null }, g2.players[0].base, 100);
  assert.equal(g2.players[0].base.hp, 500 - 70);
});

test('pouvoirs : recharge, gel, intrication', () => {
  const g = new Game({ seed: 1 });
  g.players[1].bandwidth = 1000;
  g.step([{ player: 1, type: 'train', unitId: 'paquet_perdu' }]);
  for (let i = 0; i < 120; i++) g.step();
  g.step([{ player: 0, type: 'power' }]);
  assert.equal(g.players[0].stats.powersUsed, 0, 'pas prêt avant 30 s');
  g.players[0].powerCooldown = 0;
  g.step([{ player: 0, type: 'power' }]);
  assert.ok(g.units[0].stun > 0, 'unité gelée');
  g.players[0].era = 8;
  g.players[0].powerCooldown = 0;
  g.step([{ player: 0, type: 'power' }]);
  assert.equal(g.units[0].side, 0, 'unité convertie');
});

test('IA Difficile : une défense achetée dès l\'ouverture', () => {
  const g = new Game({ seed: 5 });
  const bot = new Bot(1, 9, 'difficile');
  while (g.tick < 60 * 10) g.step(bot.think(g));
  assert.equal(g.players[1].slots[0]?.id, 'honeypot');
});

test('Honeypot : ralentit la marche mais pas la cadence d\'attaque', () => {
  const g = new Game({ seed: 1 });
  g.applyCommand({ player: 1, type: 'build', slot: 0, turretId: 'honeypot' });
  g.applyCommand({ player: 0, type: 'train', unitId: 'paquet_perdu' });
  let unit = null;
  for (let i = 0; i < 60 * 60 && !unit?.slow; i++) { g.step([]); unit = g.units.find((u) => u.side === 0); }
  assert.ok(unit && unit.slow > 0, 'l\'unité entre dans la zone du Honeypot');
  unit.cooldown = 30;
  const x = unit.x;
  g.step([]);
  if (unit.slow > 0) assert.equal(unit.cooldown, 29, 'la recharge avance normalement');
  assert.ok(unit.x - x < unit.def.speed / 60, 'la marche est ralentie');
});

test('débit : 4 améliorations de +25 %, prix selon l\'ère', () => {
  const g = new Game({ seed: 1 });
  const base = g.income(0);
  g.players[0].bandwidth = 10000;
  const costs = [];
  for (let i = 0; i < 5; i++) { costs.push(g.nextBoost(0)?.cost ?? null); g.step([{ player: 0, type: 'boost' }]); }
  assert.deepEqual(costs, [60, 120, 200, 320, null]);
  assert.equal(g.players[0].boost, 4);
  assert.ok(Math.abs(g.income(0) - base * 2) < 1e-9, 'revenu doublé au niveau 4');
  const g2 = new Game({ seed: 1 });
  g2.players[0].era = 3;
  assert.equal(g2.nextBoost(0).cost, 135); // 60 × 1,5²
  assert.equal(g2.canBoost(0), false, 'pas assez de bande passante');
});

test('paquets de données : apparition seedée, ramassés par la première unité', () => {
  const run = () => {
    const g = new Game({ seed: 3 });
    const seen = [];
    while (g.tick < 60 * 60 && !g.players[0].stats.cachesTaken) {
      g.step(g.tick === 28 * 60 ? [{ player: 0, type: 'train', unitId: 'paquet_perdu' }] : []);
      for (const e of g.drainEvents()) if (e.type === 'cacheSpawn' || e.type === 'cache') seen.push([e.type, g.tick, Math.round(e.x)]);
    }
    return { g, seen };
  };
  const a = run();
  const b = run();
  assert.deepEqual(a.seen, b.seen, 'déterministe');
  assert.equal(a.seen[0][0], 'cacheSpawn');
  assert.equal(a.seen[0][1], 30 * 60 + 1);
  const taken = a.seen.find((s) => s[0] === 'cache');
  assert.ok(taken, 'paquet ramassé');
  assert.equal(a.g.players[0].stats.bonusBandwidth, Math.round(a.g.income(0) * 15));
});
