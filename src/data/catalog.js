// Construit les définitions d'unités à partir des archétypes + multiplicateurs d'ère.
// Pour rééquilibrer : modifier units.json / eras.json. Un champ "overrides" sur une
// unité (ex. { "hp": 50 }) remplace la valeur calculée.
import rules from './rules.json' with { type: 'json' };
import erasData from './eras.json' with { type: 'json' };
import unitsData from './units.json' with { type: 'json' };
import turretsData from './turrets.json' with { type: 'json' };
import powersData from './powers.json' with { type: 'json' };

// Archétype attaquant -> archétypes contre lesquels il fait des dégâts bonus.
export const COUNTERS = unitsData.counters;
export const isCounter = (attacker, target) => !!COUNTERS[attacker]?.includes(target);
// Archétype de base qui contre la cible (le premier listé).
export const counterOf = (target) => Object.keys(COUNTERS).find((a) => COUNTERS[a].includes(target));
export const COUNTER_BONUS = unitsData.counterBonus;
export const ERA_COUNT = erasData.eras.length;
export const ARCHETYPES = Object.keys(unitsData.archetypes);

// Arrondi "lisible" identique au tableau d'équilibrage.
function roundStat(v) {
  if (v < 100) return Math.round(v);
  if (v < 1000) return Math.round(v / 5) * 5;
  return Math.round(v / 50) * 50;
}

// Multiplications successives (pas de Math.pow) : résultat identique sur tous les moteurs JS.
function mult(base, factor, times) {
  let v = base;
  for (let i = 0; i < times; i++) v *= factor;
  return v;
}

function buildUnit(u) {
  const a = unitsData.archetypes[u.archetype];
  const m = erasData.multipliers;
  const k = u.era - 1;
  const def = {
    id: u.id,
    name: u.name,
    era: u.era,
    archetype: u.archetype,
    trait: u.trait ?? null,
    cost: roundStat(mult(a.cost, m.cost, k)),
    hp: roundStat(mult(a.hp, m.hp, k)),
    damage: roundStat(mult(a.damage, m.damage, k)),
    range: a.range,
    speed: a.speed,
    prodTime: a.prodTime,
    rate: a.rate,
    ...(u.overrides ?? {}),
  };
  return finalize(def);
}

function finalize(def) {
  def.spacing ??= rules.unitSpacing;
  def.prodTicks = Math.round(def.prodTime * rules.tickRate);
  def.attackTicks = Math.round(rules.tickRate / def.rate);
  def.melee = def.range <= rules.meleeRangeMax;
  return Object.freeze(def);
}

// Trait "essaim" : l'unité achetée apparaît sous forme de N mini-unités
// qui se partagent ses PV, ses dégâts et son coût (pour la prime de kill).
function buildSwarmling(def) {
  const { count, spacing } = rules.traits.swarm;
  return finalize({
    ...def,
    id: `${def.id}__mini`,
    trait: null,
    mini: true,
    cost: def.cost / count,
    hp: Math.round(def.hp / count),
    damage: Math.round(def.damage / count),
    spacing,
  });
}

const UNIT_DEFS = new Map();
for (const u of unitsData.units) {
  const def = buildUnit(u);
  UNIT_DEFS.set(def.id, def);
  if (def.trait === 'swarm') UNIT_DEFS.set(`${def.id}__mini`, buildSwarmling(def));
}

export function getUnitDef(id) {
  const d = UNIT_DEFS.get(id);
  if (!d) throw new Error(`Unité inconnue : ${id}`);
  return d;
}

export function getUnitsForEra(era) {
  return [...UNIT_DEFS.values()].filter((d) => d.era === era && !d.mini);
}

export function getEra(n) {
  return erasData.eras[n - 1];
}

export { rules };

// ---------- Défenses ----------

export const TURRETS = turretsData;
const TURRET_DEFS = new Map(turretsData.turrets.map((t) => [t.id, t]));

export function getTurretDef(id) {
  const t = TURRET_DEFS.get(id);
  if (!t) throw new Error(`Défense inconnue : ${id}`);
  return t;
}

export function listTurrets() {
  return turretsData.turrets;
}

const eraMult = (factorKey, era) => mult(1, erasData.multipliers[factorKey], era - 1);

// Prix d'achat d'une défense à l'ère courante du joueur.
export function turretCost(id, era) {
  return roundStat(getTurretDef(id).cost * eraMult('cost', era));
}

export function turretUpgradeCost(id, era) {
  return Math.round(turretCost(id, era) * turretsData.upgrade.costRatio);
}

export function slotUnlockCost(slot, era) {
  return roundStat(turretsData.slots.unlockCost[slot] * eraMult('cost', era));
}

// Statistiques effectives : elles suivent l'ère COURANTE du propriétaire
// (une défense "se modernise" quand la base évolue) et son niveau (1 à 3).
const statsCache = new Map();
export function turretStats(id, era, level) {
  const key = `${id}|${era}|${level}`;
  let s = statsCache.get(key);
  if (s) return s;
  const t = getTurretDef(id);
  const effect = 1 + turretsData.upgrade.effectPerLevel * (level - 1);
  s = { ...t, era, level };
  if (t.kind === 'gun') {
    s.damage = Math.round(t.damage * eraMult('damage', era) * effect);
    s.attackTicks = Math.round(rules.tickRate / t.rate);
  } else if (t.kind === 'honeypot') {
    s.slow = Math.min(t.slowMax, t.slow * (1 + (effect - 1) * 0.5));
    s.decoyRatio = t.decoyHp * effect;
    s.recoverTicks = t.recover * rules.tickRate;
  } else if (t.kind === 'shield') {
    s.reduction = t.reduction * effect;
  }
  statsCache.set(key, Object.freeze(s));
  return s;
}

// ---------- Pouvoirs spéciaux ----------
export const POWER_RULES = { cooldown: powersData.cooldown, initialCooldown: powersData.initialCooldown };

export function getPowerForEra(era) {
  const id = getEra(era).power;
  return { id, ...powersData.powers[id] };
}

// PV du tank de l'ère : unité de mesure des dégâts des pouvoirs.
// Bonus de bande passante : améliorations de débit (prix selon l'ère) et paquets de données.
export const ECONOMY = rules.economy;
export function boostCost(level, era) {
  const b = rules.economy.boosts[level];
  return b ? roundStat(b.cost * eraMult('cost', era)) : null;
}

export function tankHp(era) {
  return getUnitsForEra(era).find((d) => d.archetype === 'tank').hp;
}
