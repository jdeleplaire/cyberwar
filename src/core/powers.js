// Effets des pouvoirs spéciaux. Les paramètres viennent de data/powers.json ;
// chaque "effect" correspond à une fonction ci-dessous. Tout est déterministe
// (l'aléa de la Pluie orbitale passe par game.rng).
import { tankHp } from '../data/catalog.js';

const enemiesOf = (game, side) => game.units.filter((u) => u.side !== side && u.hp > 0);

// Ennemi le plus avancé = le plus proche de la base du lanceur.
function frontmost(game, side) {
  const front = game.players[side].base.front;
  let best = null;
  for (const u of enemiesOf(game, side)) {
    if (!best || Math.abs(u.x - front) < Math.abs(best.x - front)) best = u;
  }
  return best;
}

function powerSource(game, side, power) {
  return { side, archetype: 'power', ranged: false, trait: null, era: game.players[side].era, power: power.id };
}

export const POWER_EFFECTS = {
  freeze: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side, power) {
      const ticks = power.duration * game.rules.tickRate;
      for (const u of enemiesOf(game, side)) { u.stun = Math.max(u.stun, ticks); u.cooldown = Math.max(u.cooldown, 1); }
    },
  },
  damageAll: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side, power) {
      const dmg = power.damage * tankHp(game.players[side].era);
      const src = powerSource(game, side, power);
      for (const u of enemiesOf(game, side)) game.dealDamage(src, u, dmg, false);
    },
  },
  pushBack: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side, power) {
      const dmg = power.damage * tankHp(game.players[side].era);
      const src = powerSource(game, side, power);
      for (const u of enemiesOf(game, side)) {
        const home = game.players[u.side].base.front;
        u.x -= u.dir * power.distance;
        if ((u.x - home) * u.dir < 0) u.x = home;
        u.prevX = u.x;
        game.dealDamage(src, u, dmg, false);
      }
    },
  },
  haste: {
    canUse: (game, side) => game.units.some((u) => u.side === side && u.hp > 0),
    cast(game, side, power) {
      const p = game.players[side];
      p.haste = power.duration * game.rules.tickRate;
      p.hasteBonus = power.bonus;
    },
  },
  strike: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side, power) {
      const target = enemiesOf(game, side).reduce((a, b) => (b.hp > a.hp ? b : a));
      game.dealDamage(powerSource(game, side, power), target, power.damage * tankHp(game.players[side].era), false);
      game.events.push({ type: 'beam', side, x: target.x });
    },
  },
  barrage: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side, power) {
      const step = Math.round(power.interval * game.rules.tickRate);
      const dmg = power.damage * tankHp(game.players[side].era);
      for (let i = 0; i < power.strikes; i++) {
        game.scheduled.push({ tick: game.tick + 1 + i * step, type: 'orbitalStrike', side, damage: dmg, radius: power.radius, power: power.id });
      }
    },
  },
  convert: {
    canUse: (game, side) => enemiesOf(game, side).length > 0,
    cast(game, side) {
      const u = frontmost(game, side);
      u.side = side;
      u.dir = side === 0 ? 1 : -1;
      u.cooldown = u.def.attackTicks;
      u.stun = 0;
      game.events.push({ type: 'convert', side, x: u.x });
    },
  },
};

// Frappe orbitale programmée : vise un ennemi au hasard (RNG seedé).
export function runScheduled(game, job) {
  if (job.type !== 'orbitalStrike') return;
  const enemies = enemiesOf(game, job.side);
  if (!enemies.length) return;
  const target = enemies[game.rng.int(enemies.length)];
  const x = target.x + (game.rng.next() - 0.5) * 60;
  const src = { side: job.side, archetype: 'power', ranged: false, trait: null, era: game.players[job.side].era, power: job.power };
  for (const u of enemies) if (Math.abs(u.x - x) <= job.radius) game.dealDamage(src, u, job.damage, false);
  game.events.push({ type: 'orbital', side: job.side, x });
}
