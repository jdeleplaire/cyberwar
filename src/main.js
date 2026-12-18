import { Game } from './core/game.js';
import { getEra } from './data/catalog.js';
import { createLoop } from './core/loop.js';
import { Bot, AI_LEVELS, AI_LEVEL_IDS } from './ai/bot.js';
import { loadSave, updateSave } from './core/storage.js';
import { Renderer } from './ui/renderer.js';
import { Hud } from './ui/hud.js';
import { bindKeyboard, onPress } from './ui/input.js';

const $ = (id) => document.getElementById(id);
const screens = { menu: $('screen-menu'), mode: $('screen-mode'), pause: $('screen-pause'), end: $('screen-end') };

const renderer = new Renderer($('game'));
let game = null;
let bot = null;
let pending = [];   // commandes locales en attente du prochain tick
let paused = true;
let demoBots = null; // bots de la démo du menu (null pendant une vraie partie)
let save = loadSave();
let difficulty = AI_LEVELS[save.difficulty] ? save.difficulty : 'normal';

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

function startGame(level = difficulty) {
  difficulty = level;
  save = updateSave({ difficulty });
  demoBots = null;
  const seed = (Date.now() ^ (performance.now() * 1000)) >>> 0;
  game = new Game({ seed, incomeBonus: [0, Bot.incomeBonus(level)] });
  bot = new Bot(1, seed ^ 0x9e3779b9, level);
  $('foe-label').textContent = `IA · ${AI_LEVELS[level].label}`;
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
  const stats = save.stats ?? { played: 0, won: 0, byLevel: {} };
  stats.played++;
  if (won) stats.won++;
  const lv = (stats.byLevel[difficulty] ??= { played: 0, won: 0 });
  lv.played++;
  if (won) lv.won++;
  save = updateSave({ stats });
  const rows = [
    ['Difficulté', AI_LEVELS[difficulty].label],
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
// Écran de choix du mode : un bouton par niveau d'IA (levels.json).
function buildModeScreen() {
  const list = $('difficulty-list');
  list.innerHTML = '';
  const byLevel = save.stats?.byLevel ?? {};
  for (const id of AI_LEVEL_IDS) {
    const lv = AI_LEVELS[id];
    const rec = byLevel[id];
    const b = document.createElement('button');
    b.className = `mode-btn${id === difficulty ? ' selected' : ''}`;
    b.innerHTML = `<b>${lv.label}</b><span>${lv.desc}</span>${rec ? `<span class="last">${rec.won} victoire(s) sur ${rec.played}</span>` : ''}`;
    onPress(b, () => startGame(id));
    list.appendChild(b);
  }
}

onPress($('btn-play'), () => { buildModeScreen(); showScreen('mode'); });
onPress($('btn-mode-back'), () => showScreen('menu'));
onPress($('btn-again'), () => startGame());
onPress($('btn-resume'), togglePause);
onPress($('btn-quit'), () => { startDemo(); showScreen('menu'); });
onPress($('btn-menu'), () => { startDemo(); showScreen('menu'); });
// Mode test : ?debug dans l'URL -> touche X = +XP, +bande passante, pouvoir rechargé ; T = +1 min (solo uniquement).
if (new URLSearchParams(location.search).has('debug')) {
  window.addEventListener('keydown', (e) => {
    if ((e.key === 'x' || e.key === 'X') && game && !demoBots && !game.over) {
      const p = game.players[0];
      p.xp += game.xpToNext(0) ?? 0;
      p.bandwidth += 500 * p.era;
      p.powerCooldown = 0;
    }
    if ((e.key === 't' || e.key === 'T') && game && !demoBots && !game.over) game.tick += 60 * 60; // +1 min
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
