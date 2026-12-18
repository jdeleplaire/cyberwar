import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { Bot } from '../src/ai/bot.js';
import { getUnitDef } from '../src/data/catalog.js';

function runMatch(seed, maxTicks = 60 * 60 * 20) {
  const g = new Game({ seed });
  const bots = [new Bot(0, seed ^ 0x1234), new Bot(1, seed ^ 0x9e3779b9)];
  const hashes = [];
  while (!g.over && g.tick < maxTicks) {
    g.step([...bots[0].think(g), ...bots[1].think(g)]);
    g.drainEvents();
    if (g.tick % 600 === 0) hashes.push(g.hash());
  }
  return { g, hashes };
}

test('les stats de l\'ère 1 correspondent au tableau', () => {
  const p = getUnitDef('paquet_perdu');
  assert.deepEqual([p.cost, p.hp, p.damage, p.range, p.speed], [15, 40, 8, 20, 70]);
  const t = getUnitDef('boucle_routage');
  assert.deepEqual([t.cost, t.hp, t.damage], [35, 170, 14]);
  const e8 = getUnitDef('singularite');
  assert.deepEqual([e8.cost, e8.hp, e8.damage], [1700, 8600, 860]);
});

test('simulation déterministe (même seed + mêmes commandes = même état)', () => {
  const a = runMatch(42);
  const b = runMatch(42);
  assert.deepEqual(a.hashes, b.hashes);
  assert.equal(a.g.hash(), b.g.hash());
});

test('une commande invalide est ignorée (budget / file pleine)', () => {
  const g = new Game({ seed: 1 });
  for (let i = 0; i < 10; i++) g.step([{ player: 0, type: 'train', unitId: 'boucle_routage' }]);
  assert.ok(g.players[0].queue.length <= 5);
  assert.ok(g.players[0].bandwidth >= 0);
  g.step([{ player: 0, type: 'train', unitId: 'singularite' }]); // pas dispo à l'ère 1
  assert.ok(!g.players[0].queue.includes('singularite'));
});

test('l\'IA détruit la base d\'un joueur inactif', () => {
  const g = new Game({ seed: 3 });
  const bot = new Bot(1, 99);
  while (!g.over && g.tick < 60 * 60 * 10) { g.step(bot.think(g)); g.drainEvents(); }
  console.log(`  IA vs inactif : fin à ${(g.tick / 60).toFixed(0)} s`);
  assert.equal(g.winner, 1);
});

test('IA contre IA (mesure, pas d\'assertion de fin)', () => {
  for (const seed of [7, 8, 9]) {
    const { g } = runMatch(seed);
    console.log(`  seed ${seed} : ${g.over ? `vainqueur ${g.winner}` : 'pas de vainqueur'} à ${(g.tick / 60).toFixed(0)} s`);
  }
});
