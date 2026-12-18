import { getEra, getUnitDef, COUNTERS } from '../data/catalog.js';
import { getSprite } from './sprites.js';
import { onPress } from './input.js';

const $ = (id) => document.getElementById(id);
const ARCH_LABEL = { rapide: 'Rapide', tank: 'Tank', distance: 'Distance', elite: 'Élite' };

export class Hud {
  constructor({ onTrain, onPause }) {
    this.onTrain = onTrain;
    this.el = {
      hpL: $('hp-left'), hpLTxt: $('hp-left-txt'), hpR: $('hp-right'), hpRTxt: $('hp-right-txt'),
      era: $('era-name'), xp: $('xp-fill'), xpTxt: $('xp-txt'),
      bw: $('bandwidth'), buttons: $('unit-buttons'), queue: $('queue'),
    };
    onPress($('btn-pause'), onPause);
    this.unitButtons = [];
    this.builtForEra = 0;
    this.queueSlots = [];
    for (let i = 0; i < 5; i++) {
      const s = document.createElement('div');
      s.className = 'q-slot';
      s.innerHTML = '<canvas width="14" height="12"></canvas><div class="q-prog"></div>';
      this.el.queue.appendChild(s);
      this.queueSlots.push({ root: s, canvas: s.firstChild, prog: s.lastChild, unitId: null });
    }
    this.cache = {};
  }

  #set(key, el, prop, value) {
    if (this.cache[key] === value) return;
    this.cache[key] = value;
    if (prop === 'text') el.textContent = value;
    else if (prop === 'width') el.style.width = value;
    else el[prop] = value;
  }

  #buildButtons(game) {
    const p = game.players[0];
    const pal = getEra(p.era).palette;
    this.el.buttons.innerHTML = '';
    this.unitButtons = game.availableUnits(0).map((def, i) => {
      const b = document.createElement('button');
      b.className = 'unit-btn';
      b.innerHTML = `
        <span class="key">${i + 1}</span>
        <canvas class="icon"></canvas>
        <span class="u-name">${def.name}</span>
        <span class="u-meta"><b>${def.cost}</b> Mo · ${ARCH_LABEL[def.archetype]}</span>
        ${COUNTERS[def.archetype] ? `<span class="u-counter">fort vs ${ARCH_LABEL[COUNTERS[def.archetype]].toLowerCase()}</span>` : ''}`;
      const spr = getSprite(def.archetype, 0, pal.player, pal.playerLight, false);
      const icon = b.querySelector('.icon');
      icon.width = spr.width;
      icon.height = spr.height;
      icon.getContext('2d').drawImage(spr, 0, 0);
      onPress(b, () => this.onTrain(def.id, b));
      this.el.buttons.appendChild(b);
      return { b, def };
    });
    document.documentElement.style.setProperty('--accent', pal.player);
    document.documentElement.style.setProperty('--enemy', pal.enemy);
    this.builtForEra = p.era;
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

  reset() {
    this.builtForEra = 0;
    this.cache = {};
    for (const s of this.queueSlots) s.unitId = null;
  }

  update(game) {
    const me = game.players[0];
    const foe = game.players[1];
    if (this.builtForEra !== me.era) this.#buildButtons(game);

    this.#set('hpL', this.el.hpL, 'width', `${(100 * me.base.hp) / me.base.maxHp}%`);
    this.#set('hpR', this.el.hpR, 'width', `${(100 * foe.base.hp) / foe.base.maxHp}%`);
    this.#set('hpLT', this.el.hpLTxt, 'text', `${Math.ceil(me.base.hp)} / ${me.base.maxHp}`);
    this.#set('hpRT', this.el.hpRTxt, 'text', `${Math.ceil(foe.base.hp)} / ${foe.base.maxHp}`);

    const era = getEra(me.era);
    this.#set('era', this.el.era, 'text', `Ère ${me.era} · ${era.name}`);
    if (era.xpToNext) {
      this.#set('xp', this.el.xp, 'width', `${Math.min(100, (100 * me.xp) / era.xpToNext)}%`);
      this.#set('xpT', this.el.xpTxt, 'text', `Données ${Math.floor(me.xp)} / ${era.xpToNext}`);
    }
    this.#set('bw', this.el.bw, 'text', `${Math.floor(me.bandwidth)} Mo`);

    for (const { b, def } of this.unitButtons) {
      const ok = game.canTrain(0, def.id);
      b.classList.toggle('off', !ok);
    }

    const pal = era.palette;
    this.queueSlots.forEach((s, i) => {
      const id = me.queue[i] ?? null;
      if (s.unitId !== id) {
        s.unitId = id;
        const ctx = s.canvas.getContext('2d');
        ctx.clearRect(0, 0, 14, 12);
        if (id) ctx.drawImage(getSprite(getUnitDef(id).archetype, 0, pal.player, pal.playerLight, false), 0, 0);
        s.root.classList.toggle('filled', !!id);
      }
      const prog = i === 0 && id ? Math.min(1, me.prodTicks / getUnitDef(id).prodTicks) : 0;
      this.#set(`q${i}`, s.prog, 'width', `${Math.round(prog * 100)}%`);
    });
  }
}
