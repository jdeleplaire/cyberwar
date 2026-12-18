import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/core/game.js';
import { Bot } from '../src/ai/bot.js';
import { createRng } from '../src/core/rng.js';
import { LockstepSession } from '../src/net/lockstep.js';

// Réseau simulé : messages ordonnés (comme un canal fiable), latence variable en "frames".
function makeLink(rng, maxLatency) {
  const queues = [[], []];
  let now = 0;
  const last = [0, 0];
  return {
    send(to, msg) {
      // ordre préservé : un message n'arrive jamais avant le précédent
      last[to] = Math.max(last[to], now + 1 + rng.int(maxLatency));
      queues[to].push({ at: last[to], msg: JSON.parse(JSON.stringify(msg)) });
    },
    deliver(to, fn) {
      while (queues[to].length && queues[to][0].at <= now) fn(queues[to].shift().msg);
    },
    advance() { now++; },
  };
}

// Deux pairs pilotés chacun par une IA locale ; les entrées ne passent que par le lien.
function runPair({ seed, frames, maxLatency, delay = 6, dropAt = null, stopAt = Infinity }) {
  const rng = createRng(seed);
  const link = makeLink(rng, maxLatency);
  const peers = [0, 1].map((side) => {
    const game = new Game({ seed: 4242 });
    const bot = new Bot(side, 100 + side, 'normal');
    const desyncs = [];
    const s = new LockstepSession({ send: (m) => link.send(1 - side, m), localSide: side, delay, onDesync: (k) => desyncs.push(k) });
    return { side, game, bot, s, desyncs, pending: [], stalls: 0 };
  });
  for (let f = 0; f < frames; f++) {
    link.advance();
    for (const p of peers) {
      link.deliver(p.side, (m) => p.s.receive(m));
      // Un pair peut faire jusqu'à 2 ticks par frame pour rattraper son retard.
      for (let n = 0; n < 2 && !p.game.over && p.game.tick < stopAt; n++) {
        if (n === 0) p.pending.push(...p.bot.think(p.game).filter((c) => c.player === p.side));
        if (!p.s.tryStep(p.game, p.pending)) { p.stalls++; break; }
        if (p.game.tick >= frames) break;
      }
    }
    if (dropAt !== null && f === dropAt) for (const p of peers) p.s.requestMissing();
  }
  return peers;
}

test('lockstep : deux simulations restent identiques malgré la latence', () => {
  const peers = runPair({ seed: 7, frames: 6000, maxLatency: 12 });
  const [a, b] = peers;
  assert.ok(a.game.tick > 3000, `la partie avance (${a.game.tick})`);
  const t = Math.min(a.game.tick, b.game.tick);
  assert.ok(Math.abs(a.game.tick - b.game.tick) <= 8, 'les pairs restent proches');
  // Les empreintes échangées toutes les secondes n'ont jamais divergé.
  assert.deepEqual(a.desyncs, []);
  assert.deepEqual(b.desyncs, []);
  assert.ok(t > 0);
  assert.ok(a.game.players[0].stats.unitsSent > 0 && a.game.players[1].stats.unitsSent > 0, 'les deux camps jouent');
});

test('lockstep : à tick égal, état strictement identique', () => {
  const [a, b] = runPair({ seed: 3, frames: 2600, maxLatency: 4, delay: 4, stopAt: 2400 });
  assert.equal(a.game.tick, 2400);
  assert.equal(b.game.tick, 2400);
  assert.equal(a.game.hash(), b.game.hash());
  assert.deepEqual(a.desyncs, []);
});

test('lockstep : une commande forgée ne peut pas jouer pour l\'autre camp', () => {
  const game = new Game({ seed: 1 });
  const s = new LockstepSession({ send: () => {}, localSide: 0, delay: 2 });
  s.receive({ t: 'in', k: 2, c: [{ player: 0, type: 'train', unitId: 'paquet_perdu' }, { type: 'hack' }] });
  s.receive({ t: 'in', k: 0, c: [{ type: 'train', unitId: 'ping' }] }); // tick réservé : ignoré
  assert.deepEqual(s.remote.get(2), [{ player: 1, type: 'train', unitId: 'paquet_perdu' }]);
  assert.equal(s.tryStep(game, []), true);
  assert.equal(s.tryStep(game, []), true);
  assert.equal(s.tryStep(game, []), true); // tick 2
  assert.equal(game.players[1].queue.length, 1, 'la commande adverse est jouée pour le camp 1');
  assert.equal(game.players[0].queue.length, 0);
  assert.equal(s.tryStep(game, []), false, 'tick 3 : on attend l\'adversaire');
});

test('lockstep : une empreinte différente signale une désynchronisation', () => {
  let flagged = null;
  const s = new LockstepSession({ send: () => {}, localSide: 1, delay: 1, onDesync: (k) => { flagged = k; } });
  const game = new Game({ seed: 1 });
  for (let i = 0; i < 60; i++) { s.receive({ t: 'in', k: i + 1, c: [] }); s.tryStep(game, []); }
  s.receive({ t: 'h', k: 60, h: 12345 });
  assert.equal(flagged, 60);
});

test('lockstep : renvoi des entrées après reconnexion', () => {
  const out = [];
  const s = new LockstepSession({ send: (m) => out.push(m), localSide: 0, delay: 3 });
  const game = new Game({ seed: 1 });
  s.tryStep(game, [{ type: 'evolve' }]);
  out.length = 0;
  s.receive({ t: 'need', k: 0 });
  assert.equal(out.length, 1);
  assert.equal(out[0].k, 3);
  assert.equal(out[0].c[0].player, 0);
});
