import { getEra, getUnitDef, COUNTERS, ERA_COUNT, TURRETS, listTurrets, turretStats, POWER_RULES } from '../data/catalog.js';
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
  constructor({ onTrain, onEvolve, onPause, onPower, onDefense }) {
    this.onTrain = onTrain;
    this.onDefense = onDefense; // (cmd, btn) => void
    this.defenseOpen = false;
    this.el = {
      hpL: $('hp-left'), hpLTxt: $('hp-left-txt'), hpR: $('hp-right'), hpRTxt: $('hp-right-txt'),
      eraL: $('era-left'), eraR: $('era-right'),
      era: $('era-name'), xp: $('xp-fill'), xpTxt: $('xp-txt'),
      bw: $('bw-value'), income: $('bw-income'), buttons: $('unit-buttons'), queue: $('queue'),
      evolve: $('btn-evolve'), evolveFill: $('evolve-fill'), evolveLabel: $('evolve-label'),
      toast: $('toast'),
      power: $('btn-power'), powerFill: $('power-fill'), powerName: $('power-name'), powerTime: $('power-time'),
      defBtn: $('btn-defense'), defPanel: $('defense-panel'), overload: $('overload'),
    };
    onPress(this.el.power, () => onPower(this.el.power));
    onPress(this.el.defBtn, () => this.toggleDefense());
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
      if (e.type === 'evolve') {
        const name = getEra(e.era).name;
        if (e.side === 0) this.toast(`Ère ${e.era} : ${name} !`);
        else this.toast(`L'adversaire passe à l'ère ${e.era} : ${name}`, true);
      } else if (e.type === 'power') {
        this.toast(e.side === 0 ? `${e.name} !` : `Adversaire : ${e.name} !`, e.side !== 0);
      }
    }
  }

  toggleDefense(force) {
    this.defenseOpen = force ?? !this.defenseOpen;
    this.el.defPanel.classList.toggle('hidden', !this.defenseOpen);
    this.el.defBtn.classList.toggle('active', this.defenseOpen);
    this.cache.defSig = null;
  }

  // Panneau des défenses : reconstruit seulement quand son contenu change.
  #updateDefense(game) {
    const me = game.players[0];
    const turrets = listTurrets();
    const sigParts = [me.era, me.slotsUnlocked, game.canUnlock(0)];
    for (let i = 0; i < TURRETS.slots.max; i++) {
      const t = me.slots[i];
      if (t) sigParts.push(t.id, t.level, game.canUpgrade(0, i), t.downTicks > 0);
      else sigParts.push(turrets.map((d) => game.canBuild(0, i, d.id)).join(''));
    }
    const sig = sigParts.join('|');
    if (this.cache.defSig === sig) return;
    this.cache.defSig = sig;

    const panel = this.el.defPanel;
    panel.innerHTML = '';
    for (let i = 0; i < TURRETS.slots.max; i++) {
      const card = document.createElement('div');
      card.className = 'slot-card';
      const t = me.slots[i];
      if (i >= me.slotsUnlocked) {
        card.classList.add('locked');
        if (i === me.slotsUnlocked) {
          card.innerHTML = `<div class="slot-title">Emplacement ${i + 1}</div>`;
          card.appendChild(this.#actionBtn(`Débloquer · ${game.unlockCost(0)} Mo`, game.canUnlock(0), { type: 'unlock' }));
        } else {
          card.innerHTML = `<div class="slot-title">Emplacement ${i + 1}</div><div class="slot-desc">verrouillé</div>`;
        }
      } else if (!t) {
        card.innerHTML = `<div class="slot-title">Emplacement ${i + 1} · libre</div>`;
        const list = document.createElement('div');
        list.className = 'build-list';
        for (const d of turrets) {
          const b = this.#actionBtn('', game.canBuild(0, i, d.id), { type: 'build', slot: i, turretId: d.id });
          b.innerHTML = `<canvas width="10" height="7"></canvas><span>${d.name}</span><b>${game.buildCost(0, d.id)}</b>`;
          b.title = d.desc;
          this.#drawIcon(b.querySelector('canvas'), `t_${d.id}`, me.era);
          list.appendChild(b);
        }
        card.appendChild(list);
      } else {
        const st = turretStats(t.id, me.era, t.level);
        const maxed = t.level >= TURRETS.upgrade.maxLevel;
        card.innerHTML = `
          <div class="slot-title"><canvas width="10" height="7"></canvas> ${st.name} · niv. ${t.level}/${TURRETS.upgrade.maxLevel}</div>
          <div class="slot-desc">${t.downTicks > 0 ? 'Leurre compromis, recharge…' : st.desc}</div>`;
        this.#drawIcon(card.querySelector('canvas'), `t_${t.id}`, me.era);
        const row = document.createElement('div');
        row.className = 'slot-actions';
        row.appendChild(this.#actionBtn(maxed ? 'Niveau max' : `Améliorer · ${game.upgradeCost(0, i)}`, !maxed && game.canUpgrade(0, i), { type: 'upgrade', slot: i }));
        row.appendChild(this.#actionBtn(`Vendre · +${game.sellValue(0, i)}`, true, { type: 'sell', slot: i }, 'sell'));
        card.appendChild(row);
      }
      panel.appendChild(card);
    }
  }

  #actionBtn(label, enabled, cmd, extra = '') {
    const b = document.createElement('button');
    b.className = `act ${extra} ${enabled ? '' : 'off'}`;
    b.textContent = label;
    onPress(b, () => this.onDefense(cmd, b));
    return b;
  }

  #drawIcon(canvas, sprite, era) {
    const pal = getEra(era).palette;
    canvas.getContext('2d').drawImage(getSprite(sprite, 0, pal.player, pal.playerLight, false), 0, 0);
  }

  reset() {
    this.builtForEra = 0;
    this.cache = {};
    for (const s of this.queueSlots) s.unitId = undefined;
    this.el.toast.className = '';
    this.toggleDefense(false);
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

    // Pouvoir spécial
    const pw = game.power(0);
    const cdMax = POWER_RULES.cooldown * game.rules.tickRate;
    const cdRatio = me.powerCooldown > 0 ? 1 - me.powerCooldown / cdMax : 1;
    const usable = game.canUsePower(0);
    this.#set('pwN', this.el.powerName, 'text', pw.name);
    this.#set('pwT', this.el.powerTime, 'text', me.powerCooldown > 0 ? `${Math.ceil(me.powerCooldown / 60)} s` : usable ? 'prêt' : 'aucune cible');
    this.#set('pwF', this.el.powerFill, 'width', `${Math.max(0, Math.min(1, cdRatio)) * 100}%`);
    this.#set('pwC', this.el.power, 'class', usable ? 'ready' : me.powerCooldown > 0 ? '' : 'idle');
    this.el.power.title = pw.desc;
    if (this.defenseOpen) this.#updateDefense(game);

    // Surcharge réseau : préavis d'une minute, puis alerte clignotante.
    const left = game.rules.overload.startMinutes * 60 - game.tick / 60;
    const over = game.overloadMinutes() > 0;
    const showOver = over || left < 60;
    this.#set('ovH', this.el.overload, 'class', showOver ? (over ? 'active' : '') : 'hidden');
    if (showOver) {
      this.#set('ovT', this.el.overload, 'text', over
        ? `SURCHARGE RÉSEAU · défenses ${Math.round(game.turretEfficiency() * 100)} %`
        : `Surcharge réseau dans ${Math.ceil(left)} s`);
    }

    this.#set('bw', this.el.bw, 'text', `${Math.floor(me.bandwidth)} Mo`);
    this.#set('inc', this.el.income, 'text', `+${Math.round(game.income(0) * 10) / 10} Mo/s`);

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
