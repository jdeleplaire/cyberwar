// RNG seedé (mulberry32). Toute aléa de la SIMULATION passe par ici :
// jamais de Math.random() dans core/, entities/ ou ai/ (indispensable au lockstep).
export function createRng(seed) {
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (n) => Math.floor(next() * n),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    get state() { return s; },
    set state(v) { s = v >>> 0; },
  };
}
