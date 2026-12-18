import { getEra, getUnitDef, COUNTERS, ERA_COUNT } from '../data/catalog.js';
import { getSprite } from './sprites.js';
import { onPress } from './input.js';

const $ = (id) => document.getElementById(id);
const ARCH_LABEL = { rapide: 'Rapide', tank: 'Tank', distance: 'Distance', elite: 'Élite' };
const TRAIT_LABEL = {
  zone: 'dégâts de zone',
  armor: 'blindé vs distance',
  antiDefense: '×2 vs base',
  swarm: 'essaim ×5',
};

export class Hud {
  constructor({ onTrain, onEvolve, onPause }) {
    this.onTrain = onTrain;
    this.el = {
      hpL: $('hp-left'), hpLTxt: $('hp-left-txt'), hpR: $('hp-right'), hpRTxt: $('hp-right-txt'),
      eraL: $('era-left'), eraR: $('era-right'),
      era: $('era-name'), xp: $('xp-fill'), xpTxt: $('xp-txt'),
      bw: $('bw-value'), income: $('bw-income'), buttons: $('unit-buttons'), queue: $('queue'),
      evolve: $('btn-evolve'), evolveFill: $('evolve-fill'), evolveLabel: $('evolve-label'),
      toast: $('toast'),
    };
    onPress($('btn-pause'), onPause);
    onPress(this.el.evolve, () => onEvolve(this.el.evolve));
    this.unitButtons = [];
    this.builtForEra = 0;
    this.queueSlots = [];
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('div');
      s.className = 'q-slot';
      s.innerHTML = '<canvas width="16" height="12"></canvas><div class="q-prog"></div>';
      this.el.queue.appendChild(s);
      this.queueSlots.push({ root: s, canvas: s.firstChild, prog: s.lastChild, unitId: null });
    }
    this.cache = {};
    this.toastTimer = 0;
  }

  #set(key, el, prop, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    if (prop === 'text') el.textContent = value;
    else if (prop === 'width') el.style.width = value;
    else if (prop === 'class') el.className = value;
    else el[prop] = value;
  }

  #buildButtons(game) {
    const p = game.players[0];
    const pal = getEra(p.era).palette;
    this.el.buttons.innerHTML = '';
    this.unitButtons = game.availableUnits(0).map((def, i) => {
      const b = document.createElement('button');
      b.className = `unit-btn arch-${def.archetype}`;
      const hint = def.trait
        ? TRAIT_LABEL[def.trait]
        : COUNTERS[def.archetype] ? `fort vs ${ARCH_LABEL[COUNTERS[def.archetype]].toLowerCase()}` : 'puissante';
      b.innerHTML = `
        <span class="key">${i + 1}</span>
        <canvas class="icon"></canvas>
        <span class="u-name">${def.name}</span>
        <span class="u-meta"><b>${def.cost}</b> Mo · ${ARCH_LABEL[def.archetype]}</span>
        <span class="u-counter">${hint}</span>`;
      const spr = getSprite(def.archetype, 0, pal.player, pal.playerLight, false);
      const icon = b.querySelector('.icon');
      icon.width = spr.width;
      icon.height = spr.height;
      icon.getContext('2d').drawImage(spr, 0, 0);
      onPress(b, () => this.onTrain(def.id, b));
      this.el.buttons.appendChild(b);
      return { b, def };
    });
    const root = document.documentElement.style;
    root.setProperty('--accent', pal.player);
    root.setProperty('--accent-light', pal.playerLight);
    root.setProperty('--panel-bg', pal.bg);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', pal.bg);
    this.builtForEra = p.era;
    for (const s of this.queueSlots) s.unitId = undefined; // force le redessin des icônes
  }

  unitIdAt(index) {
    return this.unitButtons[index]?.def.id;
  }

  shake(btn) {
    if (!btn) return;
    btn.classList.remove('denied');
    void btn.offsetWidth;
    btn.classList.add('denied');
  }

  toast(text, enemy = false) {
    const t = this.el.toast;
    t.textContent = text;
    t.className = enemy ? 'show enemy' : 'show';
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { t.className = ''; }, 2600);
  }

  handleEvents(events) {
    for (const e of events) {
      if (e.type !== 'evolve') continue;
      const name = getEra(e.era).name;
      if (e.side === 0) this.toast(`Ère ${e.era} : ${name} !`);
      else this.toast(`L'adversaire passe à l'ère ${e.era} : ${name}`, true);
    }
  }

  reset() {
    this.builtForEra = 0;
    this.cache = {};
    for (const s of this.queueSlots) s.unitId = undefined;
    this.el.toast.className = '';
  }

  update(game) {
    const me = game.players[0];
    const foe = game.players[1];
    if (this.builtForEra !== me.era) this.#buildButtons(game);

    this.#set('hpL', this.el.hpL, 'width', `${(100 * me.base.hp) / me.base.maxHp}%`);
    this.#set('hpR', this.el.hpR, 'width', `${(100 * foe.base.hp) / foe.base.maxHp}%`);
    this.#set('hpLT', this.el.hpLTxt, 'text', `${Math.ceil(me.base.hp)} / ${me.base.maxHp}`);
    this.#set('hpRT', this.el.hpRTxt, 'text', `${Math.ceil(foe.base.hp)} / ${foe.base.maxHp}`);
    this.#set('eraL', this.el.eraL, 'text', `ère ${me.era}`);
    this.#set('eraR', this.el.eraR, 'text', `ère ${foe.era} · ${getEra(foe.era).name}`);
    document.documentElement.style.setProperty('--enemy', getEra(foe.era).palette.enemy);

    const era = getEra(me.era);
    const need = era.xpToNext;
    this.#set('era', this.el.era, 'text', `Ère ${me.era}/${ERA_COUNT} · ${era.name}`);
    const xpRatio = need ? Math.min(1, me.xp / need) : 1;
    this.#set('xp', this.el.xp, 'width', `${xpRatio * 100}%`);
    this.#set('xpT', this.el.xpTxt, 'text', need ? `Données ${Math.floor(me.xp)} / ${need}` : 'Ère finale');

    const ready = game.canEvolve(0);
    this.#set('evoF', this.el.evolveFill, 'width', `${xpRatio * 100}%`);
    this.#set('evoC', this.el.evolve, 'class', need ? (ready ? 'ready' : '') : 'final');
    this.#set('evoL', this.el.evolveLabel, 'text', need ? (ready ? 'ÉVOLUER !' : `Évoluer ${Math.floor(xpRatio * 100)} %`) : 'Ère finale');

    this.#set('bw', this.el.bw, 'text', `${Math.floor(me.bandwidth)} Mo`);
    this.#set('inc', this.el.income, 'text', `+${game.income(0)} Mo/s`);

    for (const { b, def } of this.unitButtons) b.classList.toggle('off', !game.canTrain(0, def.id));

    this.queueSlots.forEach((s, i) => {
      const id = me.queue[i] ?? null;
      if (s.unitId !== id) {
        s.unitId = id;
        const ctx = s.canvas.getContext('2d');
        ctx.clearRect(0, 0, 16, 12);
        if (id) {
          const d = getUnitDef(id);
          const ep = getEra(d.era).palette;
          ctx.drawImage(getSprite(d.archetype, 0, ep.player, ep.playerLight, false), 0, 0);
        }
        s.root.classList.toggle('filled', !!id);
      }
      const prog = i === 0 && id ? Math.min(1, me.prodTicks / getUnitDef(id).prodTicks) : 0;
      this.#set(`q${i}`, s.prog, 'width', `${Math.round(prog * 100)}%`);
    });
  }
}
