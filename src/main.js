import { Game } from './core/game.js';
import { getEra } from './data/catalog.js';
import { createLoop } from './core/loop.js';
import { Bot } from './ai/bot.js';
import { Renderer } from './ui/renderer.js';
import { Hud } from './ui/hud.js';
import { bindKeyboard, onPress } from './ui/input.js';

const $ = (id) => document.getElementById(id);
const screens = { menu: $('screen-menu'), pause: $('screen-pause'), end: $('screen-end') };

const renderer = new Renderer($('game'));
let game = null;
let bot = null;
let pending = [];   // commandes locales en attente du prochain tick
let paused = true;
let demoBots = null; // bots de la démo du menu (null pendant une vraie partie)

function showScreen(name) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('hidden', k !== name);
}

function requestTrain(unitId, btn) {
  if (!game || paused || game.over || demoBots) return;
  if (!game.canTrain(0, unitId)) { hud.shake(btn); return; }
  pending.push({ player: 0, type: 'train', unitId });
}

function togglePause() {
  if (!game || game.over || demoBots) return;
  paused = !paused;
  showScreen(paused ? 'pause' : null);
}

function requestEvolve(btn) {
  if (!game || paused || game.over || demoBots) return;
  if (!game.canEvolve(0)) { hud.shake(btn); return; }
  pending.push({ player: 0, type: 'evolve' });
}

function requestPower(btn) {
  if (!game || paused || game.over || demoBots) return;
  if (!game.canUsePower(0)) { hud.shake(btn); return; }
  pending.push({ player: 0, type: 'power' });
}

// Commandes de défense : vérifiées localement pour un retour immédiat, revalidées par la simulation.
const DEFENSE_CHECKS = {
  build: (c) => game.canBuild(0, c.slot, c.turretId),
  upgrade: (c) => game.canUpgrade(0, c.slot),
  sell: (c) => game.canSell(0, c.slot),
  unlock: () => game.canUnlock(0),
};
function requestDefense(cmd, btn) {
  if (!game || paused || game.over || demoBots) return;
  if (!DEFENSE_CHECKS[cmd.type](cmd)) { hud.shake(btn); return; }
  pending.push({ player: 0, ...cmd });
}

const hud = new Hud({
  onTrain: requestTrain, onEvolve: requestEvolve, onPause: togglePause,
  onPower: requestPower, onDefense: requestDefense,
});

function startGame() {
  demoBots = null;
  const seed = (Date.now() ^ (performance.now() * 1000)) >>> 0;
  game = new Game({ seed });
  bot = new Bot(1, seed ^ 0x9e3779b9);
  pending = [];
  hud.reset();
  paused = false;
  showScreen(null);
}

function fmtTime(ticks) {
  const s = Math.floor(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function endGame() {
  paused = true;
  const won = game.winner === 0;
  const title = $('end-title');
  title.textContent = game.winner === null ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE';
  title.classList.toggle('defeat', !won);
  const s = game.players[0].stats;
  const rows = [
    ['Durée', fmtTime(game.tick)],
    ['Dégâts infligés', Math.round(s.damageDealt)],
    ['Dégâts subis', Math.round(s.damageTaken)],
    ['Unités envoyées', s.unitsSent],
    ['Unités détruites', s.kills],
    ['Défenses installées', s.turretsBuilt],
    ['Pouvoirs utilisés', s.powersUsed],
    ['Ère atteinte', `${game.players[0].era} · ${getEra(game.players[0].era).name}`],
    ['Bande passante gagnée', `${Math.round(s.bandwidthEarned)} Mo`],
  ];
  $('end-stats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  setTimeout(() => showScreen('end'), 900); // laisse voir l'explosion finale
}

function step() {
  if (!game || paused || game.over) return;
  const cmds = pending;
  pending = [];
  cmds.push(...bot.think(game));
  game.step(cmds);
  if (game.over) endGame();
}

function render(alpha) {
  if (!game) return;
  const events = game.drainEvents();
  renderer.render(game, paused ? 1 : alpha, events);
  if (!demoBots) hud.handleEvents(events);
  hud.update(game);
}

bindKeyboard({
  onUnit: (i) => { const id = hud.unitIdAt(i); if (id) requestTrain(id, hud.unitButtons[i]?.b); },
  onEvolve: () => requestEvolve($('btn-evolve')),
  onPower: () => requestPower($('btn-power')),
  onDefense: () => { if (game && !demoBots && !game.over) hud.toggleDefense(); },
  onPause: togglePause,
});
onPress($('btn-play'), startGame);
onPress($('btn-again'), startGame);
onPress($('btn-resume'), togglePause);
onPress($('btn-quit'), () => { startDemo(); showScreen('menu'); });
onPress($('btn-menu'), () => { startDemo(); showScreen('menu'); });
// Mode test : ?debug dans l'URL -> touche X = +XP, +bande passante, pouvoir rechargé (solo uniquement).
if (new URLSearchParams(location.search).has('debug')) {
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'x' || e.key === 'X') && game && !demoBots && !game.over) {
      const p = game.players[0];
      p.xp += game.xpToNext(0) ?? 0;
      p.bandwidth += 500 * p.era;
      p.powerCooldown = 0;
    }
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && !demoBots && game && !paused && !game.over) togglePause();
});

// Fond animé derrière le menu : une partie IA contre IA, relancée quand elle se termine.
function startDemo() {
  game = new Game({ seed: 2024 });
  demoBots = [new Bot(0, 11), new Bot(1, 22)];
  paused = false;
}

function tick() {
  if (demoBots) {
    if (game.over) startDemo();
    game.step([...demoBots[0].think(game), ...demoBots[1].think(game)]);
  } else {
    step();
  }
}

startDemo();
showScreen('menu');
createLoop({ tickRate: 60, step: tick, render }).start();
