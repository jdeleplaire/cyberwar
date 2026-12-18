// Partie en ligne : mise en relation, poignée de main, lockstep, déconnexions.
// L'hôte joue à gauche (camp 0), l'invité à droite (camp 1) ; chacun se voit à gauche à l'écran.
import { Game } from '../core/game.js';
import { LockstepSession } from './lockstep.js';
import { NetLink, errorText } from './peer.js';
import { PROTOCOL } from './code.js';

export const FORFEIT_SECONDS = 15;
const SILENCE_MS = 2500;   // plus aucun message : on considère le pair injoignable
const STALL_MS = 3000;     // le pair n'envoie plus ses commandes (onglet en arrière-plan…)
const TICK_MS = 1000 / 60;

export class OnlineMatch {
  constructor({ onStatus, onStart, onEnd, onTrouble, onRtt = () => {} }) {
    Object.assign(this, { onStatus, onStart, onEnd, onTrouble, onRtt });
    this.game = null;
    this.session = null;
    this.localSide = 0;
    this.ended = false;
    this.rtt = 0;
    this.lastHeard = 0;
    this.troubleSince = 0;
    this.stallSince = 0;
    this.link = new NetLink({
      onOpen: (again) => this.#opened(again),
      onClose: () => this.onStatus?.('Connexion perdue, tentative de reconnexion…'),
      onMessage: (m) => this.#message(m),
      onError: (err) => this.onStatus?.(errorText(err)),
    });
    this.pinger = setInterval(() => this.link.send({ t: 'ping', ts: performance.now() }), 1000);
  }

  async host() {
    const code = await this.link.host();
    this.localSide = 0;
    return code;
  }

  async join(code) {
    this.localSide = 1;
    await this.link.join(code);
  }

  #opened(again) {
    this.lastHeard = performance.now();
    if (again && this.session) {
      // Reconnexion en cours de partie : chacun réclame les commandes qui lui manquent.
      this.onStatus?.('Reconnecté !');
      this.session.requestMissing();
      return;
    }
    if (this.link.role === 'host') this.link.send({ t: 'hello', v: PROTOCOL, ts: performance.now() });
    else this.onStatus?.('Connecté, synchronisation…');
  }

  #message(m) {
    if (!m || typeof m !== 'object') return;
    this.lastHeard = performance.now();
    if (this.session?.receive(m)) return;
    switch (m.t) {
      case 'ping': this.link.send({ t: 'pong', ts: m.ts }); break;
      case 'pong':
        if (typeof m.ts === 'number') {
          const r = performance.now() - m.ts;
          this.rtt = this.rtt ? this.rtt * 0.8 + r * 0.2 : r;
          this.onRtt(Math.round(this.rtt));
        }
        break;
      case 'hello': // reçu par l'invité
        if (m.v !== PROTOCOL) { this.link.send({ t: 'version' }); this.#fail('Versions du jeu différentes : rechargez la page des deux côtés.'); break; }
        this.link.send({ t: 'hello-ack', v: PROTOCOL, ts: m.ts });
        break;
      case 'hello-ack': { // reçu par l'hôte : on mesure le ping et on lance la partie
        if (this.session) break;
        const rtt = performance.now() - m.ts;
        // Délai d'entrée : un demi aller-retour + marge, en ticks (4 à 15, soit 67 à 250 ms).
        const delay = Math.max(4, Math.min(15, Math.ceil(rtt / 2 / TICK_MS) + 3));
        const seed = (Math.floor(Math.random() * 0xffffffff) ^ Date.now()) >>> 0; // hors simulation
        this.link.send({ t: 'start', seed, delay });
        this.#begin(seed, delay);
        break;
      }
      case 'start':
        if (!this.session && Number.isInteger(m.seed) && Number.isInteger(m.delay)) this.#begin(m.seed, m.delay);
        break;
      case 'version': this.#fail('Versions du jeu différentes : rechargez la page des deux côtés.'); break;
      case 'busy': this.#fail('Cette partie a déjà deux joueurs.'); break;
      case 'bye': this.#finish(this.localSide, 'forfeit'); break;           // l'adversaire abandonne
      case 'timeout': this.#finish(1 - this.localSide, 'timeout'); break;   // il nous a déclarés absents
      default: break;
    }
  }

  #begin(seed, delay) {
    this.game = new Game({ seed });
    this.session = new LockstepSession({
      send: (msg) => this.link.send(msg),
      localSide: this.localSide,
      delay,
      onDesync: () => this.#finish(null, 'desync'),
    });
    this.lastHeard = performance.now();
    this.onStart(this.game, this.localSide, delay);
  }

  // Appelé à chaque tick de la boucle. Renvoie false si la simulation attend l'adversaire.
  step(pending) {
    if (!this.session || this.ended) return false;
    const now = performance.now();
    const ok = this.session.tryStep(this.game, pending);
    if (ok && this.game.over) { this.ended = true; this.onTrouble(null); setTimeout(() => this.close(), 500); return true; }
    if (ok) this.stallSince = 0;
    else if (!this.stallSince) this.stallSince = now;
    const trouble = !this.link.connected || now - this.lastHeard > SILENCE_MS || (this.stallSince && now - this.stallSince > STALL_MS);
    if (trouble && !this.troubleSince) this.troubleSince = this.stallSince || now;
    if (!trouble) this.troubleSince = 0;
    const left = this.troubleSince ? FORFEIT_SECONDS - (now - this.troubleSince) / 1000 : null;
    this.onTrouble(left !== null && now - this.troubleSince > 1000 ? Math.max(0, Math.ceil(left)) : null);
    if (left !== null && left <= 0) {
      this.link.send({ t: 'timeout' });
      this.#finish(this.localSide, 'timeout');
    }
    return ok;
  }

  forfeit() {
    if (this.ended) return;
    this.link.send({ t: 'bye' });
    this.#finish(1 - this.localSide, 'quit');
  }

  #fail(text) {
    this.onStatus?.(text, true);
    if (this.session) this.#finish(null, 'error');
  }

  #finish(winner, reason) {
    if (this.ended) return;
    this.ended = true;
    this.onTrouble(null);
    this.onEnd({ winner, reason });
    setTimeout(() => this.close(), 500); // laisse partir le dernier message
  }

  close() {
    clearInterval(this.pinger);
    this.link.close();
  }
}
