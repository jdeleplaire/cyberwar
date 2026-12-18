// Codes de partie : 6 caractères sans ambiguïté (pas de 0/O, 1/I/L).
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const PROTOCOL = 1; // à incrémenter si le format des messages ou la simulation change

// Math.random est acceptable ici : le code ne touche jamais la simulation.
export function makeCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length)];
  return s;
}

// Majuscules, sans espaces ni tirets.
export function normalizeCode(input) {
  return String(input).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
}

export function isValidCode(code) {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

export const peerIdFor = (code) => `age-of-network-v${PROTOCOL}-${code}`;
