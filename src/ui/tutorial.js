// Tutoriel guidé : une vraie partie contre l'IA Facile, découpée en étapes courtes.
// Chaque étape surligne le bouton concerné et passe à la suite quand l'action est faite.
// Le tutoriel peut aider le joueur (XP, pouvoir rechargé) : c'est du solo, hors réseau.
import { getUnitsForEra } from '../data/catalog.js';

const STEPS = [
  {
    text: 'Bienvenue ! Ta base est à gauche, celle de l\'adversaire à droite. Envoie ta première attaque : touche <b>1</b> ou le premier bouton.',
    focus: () => '#unit-buttons .unit-btn:nth-child(1)',
    done: (g, me) => g.players[me].stats.unitsSent > 0 || g.players[me].queue.length > 0,
  },
  {
    text: 'Tes unités avancent seules et frappent tout ce qu\'elles croisent. Chaque type en bat un autre : <b>Rapide</b> bat <b>Distance</b>, <b>Distance</b> bat <b>Tank</b> et <b>Élite</b>, <b>Tank</b> bat <b>Rapide</b>. L\'adversaire arrive : envoie un <b>Tank</b> (touche <b>2</b>).',
    focus: () => '#unit-buttons .unit-btn:nth-child(2)',
    enter: (g, me) => { const p = g.players[me]; p.bandwidth = Math.max(p.bandwidth, 60); },
    done: (g, me, t) => t.trained.has(getUnitsForEra(1).find((u) => u.archetype === 'tank').id),
    botActive: true,
  },
  {
    text: 'Détruire une unité rapporte de la <b>bande passante</b> (en jaune, en bas à gauche) : c\'est ton argent. Installe une défense : bouton <b>Défenses</b> (touche <b>D</b>) puis un <b>Pare-feu</b>.',
    focus: () => (document.getElementById('defense-panel').classList.contains('hidden') ? '#btn-defense' : '#defense-panel .build-list .act'),
    enter: (g, me) => { const p = g.players[me]; p.bandwidth = Math.max(p.bandwidth, 80); },
    done: (g, me) => g.players[me].slots.some(Boolean),
    low: true,
  },
  {
    text: 'Investis dans ton réseau : clique sur ta <b>bande passante</b> (touche <b>B</b>) pour améliorer ton <b>débit</b>, +25 % de revenu pour toute la partie. Les <b>paquets dorés</b> qui apparaissent sur la ligne rapportent aussi de la bande passante à la première unité qui les touche.',
    focus: () => '#bandwidth',
    enter: (g, me) => { const p = g.players[me]; const nb = g.nextBoost(me); if (nb) p.bandwidth = Math.max(p.bandwidth, nb.cost); },
    done: (g, me) => g.players[me].boost >= 1,
  },
  {
    text: 'Chaque ère a un <b>pouvoir spécial</b> qui se recharge en 60 s. Le tien est prêt : bouton <b>Pouvoir</b> (touche <b>Q</b>) dès qu\'un ennemi est sur la ligne.',
    focus: () => '#btn-power',
    enter: (g, me) => { g.players[me].powerCooldown = 0; },
    done: (g, me) => g.players[me].stats.powersUsed > 0,
  },
  {
    text: 'Infliger et encaisser des dégâts donne des <b>Données</b> (barre du haut). Barre pleine : <b>Évoluer</b> (touche <b>E</b>) ! Nouvelle ère, nouvelles unités, base plus solide… et le bruit du modem 56k.',
    focus: () => '#btn-evolve',
    enter: (g, me) => { const p = g.players[me]; p.xp = Math.max(p.xp, g.xpToNext(me) ?? 0); },
    done: (g, me) => g.players[me].era >= 2,
  },
  {
    text: 'Tu sais tout ! Huit ères t\'attendent, de l\'ARPANET au quantique. Après 12 min, la <b>surcharge réseau</b> use les deux bases. Détruis celle d\'en face !',
    focus: () => null,
    manual: 'Terminer',
  },
];

export class Tutorial {
  constructor({ onFinish }) {
    this.onFinish = onFinish;
    this.box = document.getElementById('tuto');
    this.textEl = document.getElementById('tuto-text');
    this.countEl = document.getElementById('tuto-count');
    this.nextBtn = document.getElementById('tuto-next');
    this.active = false;
    this.focused = null;
  }

  get botActive() { return this.active ? this.index >= 1 : true; }

  start(game, me) {
    this.game = game;
    this.me = me;
    this.active = true;
    this.trained = new Set();
    this.box.classList.remove('hidden');
    this.#go(0);
  }

  // Commandes envoyées par le joueur (pour savoir quelle unité il a produite).
  noteCommand(cmd) {
    if (this.active && cmd.type === 'train') this.trained.add(cmd.unitId);
  }

  #go(i) {
    this.index = i;
    const s = STEPS[i];
    s.enter?.(this.game, this.me);
    this.textEl.innerHTML = s.text;
    this.countEl.textContent = `Tutoriel ${i + 1}/${STEPS.length}`;
    this.nextBtn.classList.toggle('hidden', !s.manual);
    if (s.manual) this.nextBtn.textContent = s.manual;
    this.box.classList.toggle('low', !!s.low);
  }

  next() {
    if (!this.active) return;
    if (this.index + 1 >= STEPS.length) this.finish(true);
    else this.#go(this.index + 1);
  }

  // Appelé à chaque image : avance d'une étape si l'action demandée est faite, met à jour le surlignage.
  update() {
    if (!this.active) return;
    const s = STEPS[this.index];
    if (s.done?.(this.game, this.me, this)) { this.next(); return; }
    const sel = s.focus();
    const el = sel ? document.querySelector(sel) : null;
    if (el !== this.focused) {
      this.focused?.classList.remove('tuto-focus');
      el?.classList.add('tuto-focus');
      this.focused = el;
    }
    this.box.classList.toggle('low', !!s.low && !document.getElementById('defense-panel').classList.contains('hidden'));
  }

  finish(completed) {
    if (!this.active) return;
    this.active = false;
    this.focused?.classList.remove('tuto-focus');
    this.focused = null;
    this.box.classList.add('hidden');
    this.onFinish(completed);
  }
}
