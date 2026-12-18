// Connexion pair-à-pair via PeerJS (WebRTC). Le serveur PeerJS public ne sert qu'à se trouver
// (signalisation) ; ensuite les commandes passent directement d'un navigateur à l'autre.
// Pour tester en local : ?peerHost=localhost&peerPort=9000 (serveur `npx peerjs --port 9000`).
import { makeCode, peerIdFor } from './code.js';

const RECONNECT_EVERY = 2000;

// PeerJS n'est chargé qu'au premier passage dans le salon (le solo n'en a pas besoin).
let PeerClass = null;
async function loadPeer() {
  PeerClass ??= (await import('peerjs')).default;
  return PeerClass;
}

function peerOptions() {
  const q = new URLSearchParams(location.search);
  const opts = { debug: 0 };
  if (q.get('peerHost')) {
    opts.host = q.get('peerHost');
    opts.port = Number(q.get('peerPort') || 9000);
    opts.path = q.get('peerPath') || '/';
    opts.secure = location.protocol === 'https:' && opts.host !== 'localhost';
  }
  return opts;
}

const ERRORS = {
  'peer-unavailable': 'Code introuvable : la partie n\'existe pas ou a été fermée.',
  network: 'Impossible de joindre le serveur de mise en relation.',
  'server-error': 'Le serveur de mise en relation ne répond pas.',
  'socket-error': 'Connexion au serveur de mise en relation perdue.',
  'browser-incompatible': 'Ce navigateur ne gère pas le jeu en ligne (WebRTC).',
  'webrtc': 'La connexion directe a échoué (réseau trop restrictif ?).',
};
export const errorText = (err) => ERRORS[err?.type] ?? `Erreur réseau (${err?.type ?? err?.message ?? 'inconnue'})`;

export class NetLink {
  constructor({ onOpen = () => {}, onClose = () => {}, onMessage = () => {}, onError = () => {} } = {}) {
    Object.assign(this, { onOpen, onClose, onMessage, onError });
    this.peer = null;
    this.conn = null;
    this.role = null;
    this.code = null;
    this.remoteId = null;     // identifiant PeerJS du pair, pour n'accepter que lui en reconnexion
    this.reconnectTimer = 0;
    this.closed = false;
  }

  get connected() { return !!this.conn?.open; }

  // Crée une partie : renvoie le code à communiquer à l'adversaire.
  async host(attempt = 0) {
    this.role = 'host';
    this.code = makeCode();
    const Peer = await loadPeer();
    if (this.closed) throw new Error('fermé');
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerIdFor(this.code), peerOptions());
      this.peer = peer;
      peer.on('open', () => resolve(this.code));
      peer.on('connection', (conn) => this.#incoming(conn));
      peer.on('disconnected', () => { if (!this.closed) peer.reconnect(); });
      peer.on('error', (err) => {
        if (err.type === 'unavailable-id' && attempt < 5) { peer.destroy(); this.host(attempt + 1).then(resolve, reject); return; }
        if (!peer.open) reject(err); else this.onError(err);
      });
    });
  }

  // Rejoint la partie d'un code donné. Se résout quand le canal de données est ouvert.
  async join(code) {
    this.role = 'guest';
    this.code = code;
    const Peer = await loadPeer();
    if (this.closed) throw new Error('fermé');
    return new Promise((resolve, reject) => {
      const peer = new Peer(peerOptions());
      this.peer = peer;
      let settled = false;
      peer.on('open', () => this.#dial(() => { settled = true; resolve(); }));
      peer.on('disconnected', () => { if (!this.closed) peer.reconnect(); });
      peer.on('error', (err) => {
        if (!settled) { settled = true; reject(err); } else if (err.type !== 'peer-unavailable') this.onError(err);
      });
    });
  }

  #dial(onFirstOpen) {
    const conn = this.peer.connect(peerIdFor(this.code), { reliable: true, serialization: 'json' });
    this.#wire(conn, onFirstOpen);
  }

  #incoming(conn) {
    // Une seule partie par hôte : le premier pair est retenu, il peut revenir après une coupure.
    const busy = this.connected || (this.remoteId && conn.peer !== this.remoteId);
    if (busy) { conn.on('open', () => { conn.send({ t: 'busy' }); setTimeout(() => conn.close(), 300); }); return; }
    this.#wire(conn);
  }

  #wire(conn, onFirstOpen) {
    conn.on('open', () => {
      if (this.closed || this.connected) { conn.close(); return; } // doublon de reconnexion
      clearTimeout(this.reconnectTimer);
      const again = !!this.remoteId;
      this.conn = conn;
      this.remoteId = conn.peer;
      onFirstOpen?.();
      this.onOpen(again);
    });
    conn.on('data', (msg) => { if (conn === this.conn) this.onMessage(msg); });
    conn.on('close', () => this.#lost(conn));
    conn.on('error', () => this.#lost(conn));
  }

  #lost(conn) {
    if (conn !== this.conn || this.closed) return;
    this.conn = null;
    this.onClose();
    if (this.role === 'guest') this.#retry();
  }

  // L'invité relance la connexion régulièrement ; l'hôte attend simplement son retour.
  #retry() {
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      if (this.closed || this.connected) return;
      if (this.peer && !this.peer.destroyed) this.#dial();
      this.#retry();
    }, RECONNECT_EVERY);
  }

  send(msg) {
    if (this.connected) {
      try { this.conn.send(msg); } catch { /* canal en cours de fermeture */ }
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.reconnectTimer);
    try { this.conn?.close(); } catch { /* déjà fermé */ }
    try { this.peer?.destroy(); } catch { /* déjà détruit */ }
    this.conn = null;
    this.peer = null;
  }
}
