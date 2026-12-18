import { Game } from './core/game.js';
import { getEra } from './data/catalog.js';
import { createLoop } from './core/loop.js';
import { Bot, AI_LEVELS, AI_LEVEL_IDS } from './ai/bot.js';
import { loadSave, updateSave } from './core/storage.js';
import { Renderer } from './ui/renderer.js';
import { Hud } from './ui/hud.js';
import { bindKeyboard, onPress } from './ui/input.js';
import { OnlineMatch, FORFEIT_SECONDS } from './net/online.js';
import { normalizeCode, isValidCode } from './net/code.js';
import { errorText } from './net/peer.js';

const $ = (id) => document.getElementById(id);
const screens = {
  menu: $('screen-menu'), mode: $('screen-mode'), lobby: $('screen-lobby'), pause: $('screen-pause'), end: $('screen-end'),
};

const renderer = new Renderer($('game'));
let game = null;
let mode = 'demo';   // 'demo' (fond du menu, IA contre IA) | 'solo' | 'online'
let me = 0;          // camp du joueur local
let bot = null;      // IA adverse en solo
let demoBots = null; // les deux IA de la démo
let match = null;    // partie en ligne (OnlineMatch)
let pending = [];    // commandes locales en attente du prochain tick
let paused = true;
let menuOpen = false; // menu ouvert en ligne (la partie continue)
let save = loadSave();
let difficulty = AI_LEVELS[save.difficulty] ? save.difficulty : 'normal';

function showScreen(name) {
  for (const [k, el] of Object.entries(screens)) el.classList.toggle('hidden', k !== name);
}

// Le joueur peut-il agir ? (pas en démo, pas en pause solo, pas une fois la partie finie)
function canAct() {
  if (!game || game.over || mode === 'demo') return false;
  if (mode === 'online') return !!match && !match.ended;
  return !paused;
}

function queue(cmd, ok, btn) {
  if (!canAct()) return;
  if (!ok) { hud.shake(btn); return; }
  pending.push({ ...cmd, player: me });
}

const requestTrain = (unitId, btn) => queue({ type: 'train', unitId }, canAct() && game.canTrain(me, unitId), btn);
const requestEvolve = (btn) => queue({ type: 'evolve' }, canAct() && game.canEvolve(me), btn);
const requestPower = (btn) => queue({ type: 'power' }, canAct() && game.canUsePower(me), btn);

// Commandes de défense : vérifiées localement pour un retour immédiat, revalidées par la simulation.
const DEFENSE_CHECKS = {
  build: (c) => game.canBuild(me, c.slot, c.turretId),
  upgrade: (c) => game.canUpgrade(me, c.slot),
  sell: (c) => game.canSell(me, c.slot),
  unlock: () => game.canUnlock(me),
};
const requestDefense = (cmd, btn) => queue(cmd, canAct() && DEFENSE_CHECKS[cmd.type](cmd), btn);

// En solo : vraie pause. En ligne : simple menu, la partie continue.
function togglePause() {
  if (!game || game.over || mode === 'demo') return;
  if (mode === 'online') {
    if (match?.ended) return;
    menuOpen = !menuOpen;
    showScreen(menuOpen ? 'pause' : null);
    return;
  }
  paused = !paused;
  showScreen(paused ? 'pause' : null);
}

function setupPauseScreen() {
  const online = mode === 'online';
  $('pause-title').textContent = online ? 'MENU' : 'PAUSE';
  $('pause-note').classList.toggle('hidden', !online);
}

const hud = new Hud({
  onTrain: requestTrain, onEvolve: requestEvolve, onPause: togglePause,
  onPower: requestPower, onDefense: requestDefense,
});

function setLocalSide(side) {
  me = side;
  hud.me = side;
  renderer.setLocalSide(side);
}

function beginMatch() {
  pending = [];
  menuOpen = false;
  hud.reset();
  setupPauseScreen();
  paused = false;
  showScreen(null);
}

function startGame(level = difficulty) {
  closeMatch();
  difficulty = level;
  save = updateSave({ difficulty });
  mode = 'solo';
  demoBots = null;
  const seed = (Date.now() ^ (performance.now() * 1000)) >>> 0;
  game = new Game({ seed, incomeBonus: [0, Bot.incomeBonus(level)] });
  bot = new Bot(1, seed ^ 0x9e3779b9, level);
  setLocalSide(0);
  $('foe-label').textContent = `IA · ${AI_LEVELS[level].label}`;
  $('net-badge').classList.add('hidden');
  beginMatch();
}

function fmtTime(ticks) {
  const s = Math.floor(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const END_TEXT = {
  forfeit: ['VICTOIRE', 'Ton adversaire a abandonné.'],
  quit: ['DÉFAITE', 'Tu as abandonné la partie.'],
  timeoutWon: ['VICTOIRE', `Adversaire déconnecté depuis ${FORFEIT_SECONDS} s : victoire par forfait.`],
  timeoutLost: ['DÉFAITE', 'Connexion perdue : ton adversaire l\'emporte par forfait.'],
  desync: ['PARTIE ANNULÉE', 'Les deux simulations ont divergé (désynchronisation).'],
  error: ['PARTIE ANNULÉE', 'Erreur réseau.'],
};

// result : { winner, reason } pour une fin réseau (abandon, déconnexion…), sinon issue normale.
function endGame(result = null) {
  if (mode === 'demo' || !game) return;
  paused = true;
  menuOpen = false;
  $('net-trouble').classList.add('hidden');
  const winner = result ? result.winner : game.winner;
  const won = winner === me;
  const cancelled = result && (result.reason === 'desync' || result.reason === 'error');
  let [title, note] = [winner === null ? 'ÉGALITÉ' : won ? 'VICTOIRE' : 'DÉFAITE', ''];
  if (result) {
    const key = result.reason === 'timeout' ? (won ? 'timeoutWon' : 'timeoutLost') : result.reason;
    [title, note] = END_TEXT[key] ?? [title, ''];
  }
  const el = $('end-title');
  el.textContent = title;
  el.classList.toggle('defeat', !won);
  $('end-note').textContent = note;
  $('end-note').classList.toggle('hidden', !note);

  const s = game.players[me].stats;
  const stats = save.stats ?? { played: 0, won: 0, byLevel: {} };
  if (mode === 'solo') {
    stats.played++;
    if (won) stats.won++;
    const lv = (stats.byLevel[difficulty] ??= { played: 0, won: 0 });
    lv.played++;
    if (won) lv.won++;
  } else if (!cancelled) {
    const on = (stats.online ??= { played: 0, won: 0 });
    on.played++;
    if (won) on.won++;
  }
  save = updateSave({ stats });
  const rows = [
    mode === 'solo' ? ['Difficulté', AI_LEVELS[difficulty].label] : ['Mode', 'JcJ en ligne'],
    ['Durée', fmtTime(game.tick)],
    ['Dégâts infligés', Math.round(s.damageDealt)],
    ['Dégâts subis', Math.round(s.damageTaken)],
    ['Unités envoyées', s.unitsSent],
    ['Unités détruites', s.kills],
    ['Défenses installées', s.turretsBuilt],
    ['Pouvoirs utilisés', s.powersUsed],
    ['Ère atteinte', `${game.players[me].era} · ${getEra(game.players[me].era).name}`],
    ['Bande passante gagnée', `${Math.round(s.bandwidthEarned)} Mo`],
  ];
  $('end-stats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
  $('btn-again').textContent = mode === 'online' ? 'Nouvelle partie en ligne' : 'Rejouer';
  setTimeout(() => showScreen('end'), result ? 300 : 900); // laisse voir l'explosion finale
}

// ---------- JcJ en ligne ----------

function lobbyStatus(text, error = false) {
  const el = $('lobby-status');
  el.textContent = text;
  el.classList.toggle('error', error);
}

function closeMatch() {
  if (match && !match.ended) match.forfeit();
  match?.close();
  match = null;
}

function openLobby(prefill = '') {
  closeMatch();
  $('lobby-choice').classList.remove('hidden');
  $('lobby-wait').classList.add('hidden');
  $('btn-host').disabled = false;
  $('btn-join').disabled = false;
  $('join-code').value = prefill;
  lobbyStatus('');
  showScreen('lobby');
}

function newMatch() {
  closeMatch();
  const m = new OnlineMatch({
    onStatus: (text, error) => {
      if (match !== m) return;
      if (mode === 'online') hud.toast(text, error);
      else lobbyStatus(text, error);
    },
    onStart: (g, side, delay) => {
      if (match !== m) return;
      mode = 'online';
      demoBots = null;
      bot = null;
      game = g;
      setLocalSide(side);
      $('foe-label').textContent = 'ADVERSAIRE';
      const badge = $('net-badge');
      badge.textContent = `en ligne · délai ${Math.round((delay * 1000) / 60)} ms`;
      badge.classList.remove('hidden');
      beginMatch();
      hud.toast(side === 0 ? 'Adversaire connecté : à toi de jouer !' : 'Connecté : bonne partie !');
    },
    onEnd: (result) => { if (match === m && mode === 'online') endGame(result); },
    onTrouble: (sec) => {
      const box = $('net-trouble');
      box.classList.toggle('hidden', sec === null);
      if (sec !== null) $('net-trouble-txt').textContent = `Victoire par forfait dans ${sec} s`;
    },
    onRtt: (rtt) => { if (mode === 'online') $('net-badge').textContent = `en ligne · ping ${rtt} ms`; },
  });
  match = m;
  return m;
}

async function hostOnline() {
  $('btn-host').disabled = true;
  $('btn-join').disabled = true;
  lobbyStatus('Connexion au serveur de mise en relation…');
  const m = newMatch();
  try {
    const code = await m.host();
    if (match !== m) return;
    $('lobby-choice').classList.add('hidden');
    $('lobby-wait').classList.remove('hidden');
    $('lobby-code').textContent = code;
    lobbyStatus('En attente de l\'adversaire…');
  } catch (err) {
    if (match !== m) return;
    lobbyStatus(errorText(err), true);
    $('btn-host').disabled = false;
    $('btn-join').disabled = false;
  }
}

async function joinOnline() {
  const code = normalizeCode($('join-code').value);
  $('join-code').value = code;
  if (!isValidCode(code)) { lobbyStatus('Le code fait 6 caractères (lettres et chiffres).', true); return; }
  $('btn-host').disabled = true;
  $('btn-join').disabled = true;
  lobbyStatus('Connexion à la partie…');
  const m = newMatch();
  try {
    await m.join(code);
  } catch (err) {
    if (match !== m) return;
    lobbyStatus(errorText(err), true);
    closeMatch();
    $('btn-host').disabled = false;
    $('btn-join').disabled = false;
  }
}

async function copyCode() {
  const code = $('lobby-code').textContent;
  try {
    await navigator.clipboard.writeText(code);
    lobbyStatus('Code copié ! En attente de l\'adversaire…');
  } catch {
    const r = document.createRange();
    r.selectNodeContents($('lobby-code'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
    lobbyStatus('Sélectionne le code et copie-le. En attente de l\'adversaire…');
  }
}

// ---------- Boucle ----------

function tick() {
  if (!game) return true;
  if (mode === 'demo') {
    if (game.over) startDemo();
    game.step([...demoBots[0].think(game), ...demoBots[1].think(game)]);
    return true;
  }
  if (mode === 'online') {
    if (!match || match.ended || game.over) return true;
    const ok = match.step(pending);
    if (ok && game.over) endGame();
    return ok;
  }
  if (paused || game.over) return true;
  const cmds = pending;
  pending = [];
  cmds.push(...bot.think(game));
  game.step(cmds);
  if (game.over) endGame();
  return true;
}

function render(alpha) {
  if (!game) return;
  const events = game.drainEvents();
  renderer.render(game, paused ? 1 : alpha, events);
  if (mode !== 'demo') hud.handleEvents(events);
  hud.update(game);
}

bindKeyboard({
  onUnit: (i) => { const id = hud.unitIdAt(i); if (id) requestTrain(id, hud.unitButtons[i]?.b); },
  onEvolve: () => requestEvolve($('btn-evolve')),
  onPower: () => requestPower($('btn-power')),
  onDefense: () => { if (canAct()) hud.toggleDefense(); },
  onPause: togglePause,
});

// Écran de choix du mode : un bouton par niveau d'IA (levels.json) + le JcJ en ligne.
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
  const on = save.stats?.online;
  $('online-record').textContent = on ? `${on.won} victoire(s) sur ${on.played}` : '';
}

function toMenu() {
  closeMatch();
  startDemo();
  showScreen('menu');
}

onPress($('btn-play'), () => { buildModeScreen(); showScreen('mode'); });
onPress($('btn-mode-back'), () => showScreen('menu'));
onPress($('btn-online'), () => openLobby());
onPress($('btn-host'), hostOnline);
onPress($('btn-join'), joinOnline);
onPress($('btn-copy'), copyCode);
onPress($('btn-lobby-back'), () => { closeMatch(); buildModeScreen(); showScreen('mode'); });
$('join-code').addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') joinOnline(); });
onPress($('btn-again'), () => (mode === 'online' ? openLobby() : startGame()));
onPress($('btn-resume'), togglePause);
onPress($('btn-quit'), () => { if (mode === 'online' && match && !match.ended) match.forfeit(); else toMenu(); });
onPress($('btn-menu'), toMenu);

// Mode test : ?debug dans l'URL -> touche X = +XP, +bande passante, pouvoir rechargé ; T = +1 min (solo uniquement).
if (new URLSearchParams(location.search).has('debug')) {
  window.__aon = { get game() { return game; }, get me() { return me; }, get mode() { return mode; }, get match() { return match; } };
  window.addEventListener('keydown', (e) => {
    if (mode !== 'solo' || !game || game.over) return;
    if (e.key === 'x' || e.key === 'X') {
      const p = game.players[0];
      p.xp += game.xpToNext(0) ?? 0;
      p.bandwidth += 500 * p.era;
      p.powerCooldown = 0;
    }
    if (e.key === 't' || e.key === 'T') game.tick += 60 * 60; // +1 min
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'solo' && game && !paused && !game.over) togglePause();
});
window.addEventListener('beforeunload', () => { if (match && !match.ended) match.forfeit(); });

// Fond animé derrière le menu : une partie IA contre IA, relancée quand elle se termine.
function startDemo() {
  mode = 'demo';
  game = new Game({ seed: 2024 });
  demoBots = [new Bot(0, 11), new Bot(1, 22)];
  setLocalSide(0);
  $('net-badge').classList.add('hidden');
  $('net-trouble').classList.add('hidden');
  paused = false;
}

startDemo();
// Lien d'invitation : ?join=CODE ouvre directement l'écran JcJ avec le code pré-rempli.
const invite = normalizeCode(new URLSearchParams(location.search).get('join') ?? '');
if (isValidCode(invite)) openLobby(invite);
else showScreen('menu');
createLoop({ tickRate: 60, step: tick, render }).start();
