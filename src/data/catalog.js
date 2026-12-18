// Construit les définitions d'unités à partir des archétypes + multiplicateurs d'ère.
// Pour rééquilibrer : modifier units.json / eras.json. Un champ "overrides" sur une
// unité (ex. { "hp": 50 }) remplace la valeur calculée.
import rules from './rules.json' with { type: 'json' };
import erasData from './eras.json' with { type: 'json' };
import unitsData from './units.json' with { type: 'json' };

export const COUNTERS = unitsData.counters;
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
