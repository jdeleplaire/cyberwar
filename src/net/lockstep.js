// Lockstep déterministe : chaque pair n'échange que ses commandes, la simulation tourne
// des deux côtés à l'identique. Une commande saisie au tick T est jouée au tick T + delay
// chez les deux joueurs ; si les commandes adverses d'un tick manquent, on attend (stall).
//
// Transport abstrait : { send(obj) } ; les messages reçus sont passés à receive(msg).
// Messages : { t:'in', k:tick, c:[commandes] }   commandes du camp émetteur pour le tick k
//            { t:'h',  k:tick, h:hash }          empreinte de l'état (détection de désynchro)
//            { t:'need', k:tick }                 après reconnexion : renvoyer à partir de k

export const HASH_EVERY = 60;
const HISTORY = 900; // ticks d'entrées gardés pour un renvoi après reconnexion (15 s)
const ALLOWED = new Set(['train', 'evolve', 'build', 'upgrade', 'sell', 'unlock', 'power', 'boost']);

// Nettoie une commande reçue : seuls des champs simples connus passent, et le joueur est imposé.
function sanitize(cmd, side) {
  if (!cmd || typeof cmd !== 'object' || !ALLOWED.has(cmd.type)) return null;
  const out = { player: side, type: cmd.type };
  if (typeof cmd.unitId === 'string') out.unitId = cmd.unitId.slice(0, 40);
  if (typeof cmd.turretId === 'string') out.turretId = cmd.turretId.slice(0, 40);
  if (Number.isInteger(cmd.slot)) out.slot = cmd.slot;
  return out;
}

export class LockstepSession {
  constructor({ send, localSide, delay = 6, onDesync = () => {} }) {
    this.send = send;
    this.localSide = localSide;
    this.remoteSide = 1 - localSide;
    this.delay = delay;
    this.onDesync = onDesync;
    this.local = new Map();   // tick -> commandes locales (déjà envoyées)
    this.remote = new Map();  // tick -> commandes adverses reçues
    this.hashes = new Map();  // tick -> { mine, theirs }
    this.sent = new Map();    // historique pour renvoi
    this.desynced = false;
    this.lastRemoteTick = -1; // plus grand tick adverse reçu
    this.stalledFor = 0;      // ticks d'affichage passés à attendre l'adversaire
    this.nextTick = 0;        // prochain tick à simuler
    // Les premiers ticks n'ont aucune commande : rien à attendre.
    for (let k = 0; k < delay; k++) { this.local.set(k, []); this.remote.set(k, []); }
  }

  // Tente d'avancer la simulation d'un tick. pending : commandes locales saisies depuis le
  // dernier appel (vidé si elles sont programmées). Renvoie false si l'adversaire est en retard.
  tryStep(game, pending) {
    const T = game.tick;
    const k = T + this.delay;
    if (!this.local.has(k)) {
      const cmds = pending.splice(0).map((c) => ({ ...c, player: this.localSide }));
      this.local.set(k, cmds);
      this.#sendInputs(k, cmds);
    }
    const theirs = this.remote.get(T);
    if (!theirs) { this.stalledFor++; return false; }
    this.stalledFor = 0;
    const mine = this.local.get(T);
    this.local.delete(T);
    this.remote.delete(T);
    const all = this.localSide === 0 ? [...mine, ...theirs] : [...theirs, ...mine];
    game.step(all);
    this.nextTick = game.tick;
    if (game.tick % HASH_EVERY === 0) {
      const h = game.hash();
      this.send({ t: 'h', k: game.tick, h });
      this.#recordHash(game.tick, 'mine', h);
    }
    return true;
  }

  #sendInputs(k, cmds) {
    const msg = { t: 'in', k, c: cmds };
    this.sent.set(k, msg);
    this.sent.delete(k - HISTORY);
    this.send(msg);
  }

  #recordHash(k, who, h) {
    const e = this.hashes.get(k) ?? {};
    e[who] = h;
    if (e.mine !== undefined && e.theirs !== undefined) {
      this.hashes.delete(k);
      if (e.mine !== e.theirs && !this.desynced) { this.desynced = true; this.onDesync(k); }
    } else this.hashes.set(k, e);
  }

  // Message réseau reçu de l'adversaire. Renvoie true s'il a été reconnu.
  receive(msg) {
    if (!msg || typeof msg !== 'object') return false;
    if (msg.t === 'in' && Number.isInteger(msg.k) && Array.isArray(msg.c)) {
      if (msg.k < this.delay || this.remote.has(msg.k) || msg.k < this.nextTick) return true;
      this.remote.set(msg.k, msg.c.slice(0, 16).map((c) => sanitize(c, this.remoteSide)).filter(Boolean));
      this.lastRemoteTick = Math.max(this.lastRemoteTick, msg.k);
      return true;
    }
    if (msg.t === 'h' && Number.isInteger(msg.k)) { this.#recordHash(msg.k, 'theirs', msg.h); return true; }
    if (msg.t === 'need' && Number.isInteger(msg.k)) { this.resendFrom(msg.k); return true; }
    return false;
  }

  // Après une reconnexion : on demande à l'adversaire ce qui nous manque…
  requestMissing() {
    let k = this.nextTick;
    while (this.remote.has(k)) k++;
    this.send({ t: 'need', k });
  }

  // … et on renvoie ce qu'il n'a peut-être pas reçu.
  resendFrom(k) {
    const keys = [...this.sent.keys()].filter((t) => t >= k).sort((a, b) => a - b);
    for (const t of keys) this.send(this.sent.get(t));
  }
}
