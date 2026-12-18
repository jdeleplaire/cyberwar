// Sons 8 bits synthétisés en direct (Web Audio) : aucun fichier audio à charger.
// L'aléa utilisé ici (grésillements) est purement sonore et ne touche jamais la simulation.

const MIN_GAP = { // ms minimum entre deux occurrences d'un même son (les combats en génèrent beaucoup)
  shoot: 70, turretShot: 90, hit: 60, baseHit: 140, death: 50, spawn: 40, splash: 120, orbital: 90, click: 30,
};

// Fréquences DTMF (ligne, colonne) pour composer le numéro du fournisseur d'accès.
const DTMF = { 3: [697, 1477], 6: [770, 1477], 1: [697, 1209], 5: [770, 1336], 0: [941, 1336], 8: [852, 1336] };

export class Sfx {
  constructor() {
    this.ctx = null;
    this.settings = { sfx: true, music: true, volume: 0.7, muted: false };
    this.last = {};
    this.noiseBuf = null;
    this.music = null;
  }

  // À appeler depuis un geste de l'utilisateur (les navigateurs l'exigent).
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try { this.ctx = new AC(); } catch { return; }
      const c = this.ctx;
      this.master = c.createGain();
      this.master.connect(c.destination);
      this.sfxBus = c.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = c.createGain();
      this.musicBus.connect(this.master);
      this.duck = c.createGain(); // baisse la musique pendant le modem
      this.duck.connect(this.musicBus);
      this.noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.#applySettings();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }

  setSettings(patch) {
    Object.assign(this.settings, patch);
    this.#applySettings();
  }

  #applySettings() {
    if (!this.ctx) return;
    const s = this.settings;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.volume, t, 0.02);
    this.sfxBus.gain.setTargetAtTime(s.sfx ? 1 : 0, t, 0.02);
    this.musicBus.gain.setTargetAtTime(s.music ? 1 : 0, t, 0.05);
  }

  suspend(on) {
    if (!this.ctx) return;
    if (on) this.ctx.suspend().catch(() => {}); else this.ctx.resume().catch(() => {});
  }

  get ready() { return !!this.ctx && this.ctx.state === 'running'; }

  // ---------- Briques de base ----------

  #out(pan) {
    if (!pan || !this.ctx.createStereoPanner) return this.sfxBus;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    p.connect(this.sfxBus);
    return p;
  }

  // Note simple : forme d'onde, glissement de fréquence, enveloppe percussive.
  tone({ type = 'square', f = 440, f2 = null, dur = 0.1, vol = 0.2, at = 0, pan = 0, attack = 0.004, dest = null }) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f2) o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest ?? this.#out(pan));
    o.start(t);
    o.stop(t + dur + 0.02);
    return o;
  }

  // Bruit filtré (impacts, explosions, souffle du modem).
  noise({ dur = 0.1, vol = 0.2, at = 0, pan = 0, filter = 'lowpass', freq = 1200, freq2 = null, q = 1, attack = 0.003 }) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const fl = c.createBiquadFilter();
    fl.type = filter;
    fl.frequency.setValueAtTime(freq, t);
    if (freq2) fl.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    fl.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl);
    fl.connect(g);
    g.connect(this.#out(pan));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // Son tenu à volume constant (tonalités du modem).
  #hold(f, at, dur, vol, type = 'sine') {
    const c = this.ctx;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.setValueAtTime(vol, t + dur - 0.01);
    g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(g);
    g.connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.02);
    return o;
  }

  #throttle(name) {
    const gap = MIN_GAP[name];
    if (!gap) return false;
    const now = performance.now();
    if (now - (this.last[name] ?? -1e9) < gap) return true;
    this.last[name] = now;
    return false;
  }

  // ---------- Catalogue ----------

  play(name, { pan = 0, vol = 1, arch = null, effect = null } = {}) {
    if (!this.ready || this.#throttle(name)) return;
    const v = vol;
    switch (name) {
      case 'click': this.tone({ f: 1320, dur: 0.035, vol: 0.08 * v }); break;
      case 'deny':
        this.tone({ f: 150, dur: 0.07, vol: 0.12 * v });
        this.tone({ f: 120, dur: 0.09, vol: 0.12 * v, at: 0.08 });
        break;
      case 'spawn': {
        const [a, b] = { rapide: [660, 1100], tank: [180, 300], distance: [520, 880], elite: [330, 990] }[arch] ?? [440, 660];
        this.tone({ f: a, f2: b, dur: 0.09, vol: 0.12 * v, pan });
        if (arch === 'elite') this.tone({ f: b, f2: a * 2, dur: 0.12, vol: 0.1 * v, pan, at: 0.08 });
        break;
      }
      case 'shoot': this.tone({ type: 'triangle', f: 1400, f2: 500, dur: 0.06, vol: 0.09 * v, pan }); break;
      case 'turretShot': this.tone({ f: 980, f2: 260, dur: 0.07, vol: 0.07 * v, pan }); break;
      case 'hit': this.noise({ dur: 0.05, vol: 0.09 * v, pan, filter: 'bandpass', freq: 2200, q: 2 }); break;
      case 'baseHit':
        this.noise({ dur: 0.14, vol: 0.16 * v, pan, freq: 500 });
        this.tone({ type: 'sine', f: 90, f2: 40, dur: 0.16, vol: 0.2 * v, pan });
        break;
      case 'splash': this.noise({ dur: 0.3, vol: 0.2 * v, pan, freq: 1400, freq2: 200 }); break;
      case 'death':
        this.tone({ f: 520, f2: 90, dur: 0.16, vol: 0.09 * v, pan });
        this.noise({ dur: 0.1, vol: 0.06 * v, pan, freq: 3000 });
        break;
      case 'build': [523, 659, 784].forEach((f, i) => this.tone({ f, dur: 0.07, vol: 0.1 * v, at: i * 0.06, pan })); break;
      case 'upgrade': [659, 784, 1047, 1319].forEach((f, i) => this.tone({ f, dur: 0.07, vol: 0.1 * v, at: i * 0.05, pan })); break;
      case 'sell': [784, 523].forEach((f, i) => this.tone({ f, dur: 0.08, vol: 0.1 * v, at: i * 0.07, pan })); break;
      case 'unlock': [392, 523, 659, 784, 1047].forEach((f, i) => this.tone({ f, dur: 0.06, vol: 0.1 * v, at: i * 0.045 })); break;
      case 'decoyDown': this.tone({ type: 'sawtooth', f: 420, f2: 70, dur: 0.35, vol: 0.1 * v, pan }); break;
      case 'orbital':
        this.tone({ type: 'sawtooth', f: 2400, f2: 120, dur: 0.25, vol: 0.06 * v, pan });
        this.noise({ dur: 0.3, vol: 0.14 * v, pan, freq: 900, freq2: 150, at: 0.15 });
        break;
      case 'beam':
        this.tone({ type: 'sawtooth', f: 3000, f2: 80, dur: 0.5, vol: 0.09 * v, pan });
        this.noise({ dur: 0.5, vol: 0.18 * v, pan, freq: 2000, freq2: 100, at: 0.2 });
        break;
      case 'convert':
        for (let i = 0; i < 6; i++) this.tone({ type: 'sine', f: 400 + (i % 2) * 300, dur: 0.1, vol: 0.09 * v, at: i * 0.07, pan });
        break;
      case 'power': this.#power(effect, v); break;
      case 'enemyEvolve':
        this.tone({ type: 'triangle', f: 392, dur: 0.25, vol: 0.12 * v });
        this.tone({ type: 'triangle', f: 294, dur: 0.35, vol: 0.12 * v, at: 0.22 });
        break;
      case 'victory': [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone({ f, dur: i === 5 ? 0.5 : 0.12, vol: 0.14 * v, at: i * 0.12 })); break;
      case 'defeat': [392, 330, 262, 196].forEach((f, i) => this.tone({ type: 'triangle', f, dur: i === 3 ? 0.7 : 0.2, vol: 0.16 * v, at: i * 0.22 })); break;
      case 'alarm': this.tone({ f: 880, dur: 0.08, vol: 0.08 * v }); break;
      case 'cacheSpawn': [1568, 2093].forEach((f, i) => this.tone({ type: 'triangle', f, dur: 0.12, vol: 0.06 * v, at: i * 0.08, pan })); break;
      case 'cache': // « pièce » 8 bits
        this.tone({ f: 988, dur: 0.06, vol: 0.12 * v, pan });
        this.tone({ f: 1319, dur: 0.22, vol: 0.12 * v, pan, at: 0.06 });
        break;
      case 'boost': [262, 330, 392, 523, 659, 784].forEach((f, i) => this.tone({ f, dur: 0.06, vol: 0.1 * v, at: i * 0.04 })); break;
      default: break;
    }
  }

  #power(effect, v) {
    switch (effect) {
      case 'freeze': // cristaux de glace
        for (let i = 0; i < 8; i++) this.tone({ type: 'triangle', f: 1800 + ((i * 7) % 5) * 300, dur: 0.12, vol: 0.07 * v, at: i * 0.04 });
        this.noise({ dur: 0.6, vol: 0.06 * v, filter: 'highpass', freq: 5000 });
        break;
      case 'damageAll':
        this.noise({ dur: 0.8, vol: 0.22 * v, freq: 3000, freq2: 120 });
        this.tone({ type: 'sawtooth', f: 900, f2: 60, dur: 0.8, vol: 0.08 * v });
        break;
      case 'pushBack':
        this.tone({ type: 'sine', f: 260, f2: 45, dur: 0.5, vol: 0.25 * v });
        this.noise({ dur: 0.5, vol: 0.14 * v, freq: 700, freq2: 120 });
        break;
      case 'haste': [440, 554, 659, 880, 1109, 1319].forEach((f, i) => this.tone({ f, dur: 0.05, vol: 0.09 * v, at: i * 0.035 })); break;
      case 'strike': this.tone({ type: 'square', f: 1200, f2: 1800, dur: 0.3, vol: 0.05 * v }); break; // visée ; l'impact suit (beam)
      case 'barrage': this.tone({ type: 'square', f: 300, f2: 1500, dur: 0.4, vol: 0.06 * v }); break;
      case 'convert': this.tone({ type: 'sine', f: 200, f2: 1600, dur: 0.6, vol: 0.12 * v }); break;
      default: this.tone({ f: 660, f2: 1320, dur: 0.2, vol: 0.1 * v }); break;
    }
  }

  // ---------- Le modem 56k (évolution) ----------
  // Tonalité, numérotation DTMF, porteuse de réponse à 2100 Hz, négociation V.8 qui « gazouille »,
  // sondes de ligne, puis le célèbre souffle d'entraînement. Environ 3,3 s.
  modem() {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    this.duck.gain.setTargetAtTime(0.15, now, 0.09);
    this.duck.gain.setTargetAtTime(1, now + 3.4, 0.3);
    let t = 0;
    this.#hold(350, t, 0.35, 0.09); this.#hold(440, t, 0.35, 0.09);            // tonalité
    t += 0.4;
    for (const digit of [3, 6, 1, 5, 0, 8]) {                                   // 3615... clin d'œil Minitel
      const [lo, hi] = DTMF[digit];
      this.#hold(lo, t, 0.07, 0.09); this.#hold(hi, t, 0.07, 0.09);
      t += 0.1;
    }
    t += 0.1;
    const ans = this.#hold(2100, t, 0.55, 0.09);                                 // porteuse + inversions de phase
    ans.frequency.setValueAtTime(2100, this.ctx.currentTime + t);
    for (let k = 0.15; k < 0.55; k += 0.15) this.noise({ dur: 0.012, vol: 0.05, at: t + k, filter: 'bandpass', freq: 2100, q: 8 });
    t += 0.6;
    const warble = [980, 1180, 1650, 1850];                                      // V.8 / V.21
    for (let i = 0; i < 14; i++) this.#hold(warble[(i * 3 + (i >> 2)) % 4], t + i * 0.025, 0.026, 0.07, 'square');
    t += 0.4;
    this.#hold(1200, t, 0.12, 0.1); this.#hold(2400, t + 0.12, 0.12, 0.09);     // « bong-bong »
    this.#hold(1200, t + 0.26, 0.1, 0.09);
    t += 0.4;
    // Souffle d'entraînement : bruit large modulé, puis grésillements qui s'éteignent.
    this.noise({ dur: 0.9, vol: 0.2, at: t, filter: 'bandpass', freq: 1800, q: 0.6, attack: 0.02 });
    this.noise({ dur: 0.9, vol: 0.1, at: t, filter: 'highpass', freq: 3500, attack: 0.02 });
    for (let i = 0; i < 10; i++) this.noise({ dur: 0.03, vol: 0.12, at: t + 0.9 + i * 0.05 + Math.random() * 0.03, filter: 'bandpass', freq: 800 + Math.random() * 3000, q: 3 });
    // Connexion établie
    this.tone({ type: 'square', f: 1047, f2: 1568, dur: 0.18, vol: 0.08, at: t + 1.5 });
  }

  // ---------- Musique chiptune ----------
  // Boucle procédurale : basse en triangle + arpège en carré doux. Le tempo monte avec l'ère.
  startMusic(era = 1) {
    if (!this.ctx) return;
    this.stopMusic();
    const m = { era, step: 0, next: this.ctx.currentTime + 0.1 };
    this.music = m;
    m.timer = setInterval(() => this.#schedule(m), 50);
  }

  setMusicEra(era) { if (this.music) this.music.era = era; }

  stopMusic() {
    if (this.music) clearInterval(this.music.timer);
    this.music = null;
  }

  #schedule(m) {
    if (this.music !== m || !this.ctx || this.ctx.state !== 'running') return;
    const bpm = 104 + m.era * 6;
    const sixteenth = 60 / bpm / 4;
    // Progression mineure i - VI - III - VII (en demi-tons depuis la tonique), 2 mesures chacune.
    const prog = [0, -4, 3, -2];
    const root = 110 * 2 ** (((m.era - 1) % 4) / 12); // la tonique monte doucement selon l'ère
    while (m.next < this.ctx.currentTime + 0.2) {
      const s = m.step;
      const chord = prog[Math.floor(s / 32) % 4];
      const base = root * 2 ** (chord / 12);
      const at = m.next - this.ctx.currentTime;
      if (s % 4 === 0 || s % 16 === 10) {
        this.tone({ type: 'triangle', f: base, dur: sixteenth * 3, vol: 0.06, at, dest: this.duck });
      }
      if (s % 2 === 0) {
        const arp = [0, 3, 7, 12, 7, 3][(s / 2) % 6];
        this.tone({ type: 'square', f: base * 4 * 2 ** (arp / 12), dur: sixteenth * 1.5, vol: 0.018, at, dest: this.duck });
      }
      if (s % 8 === 4) this.#hat(at);
      m.step = (s + 1) % 128;
      m.next += sixteenth;
    }
  }

  #hat(at) {
    const c = this.ctx;
    const t = c.currentTime + at;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(0.03, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
    src.connect(f); f.connect(g); g.connect(this.duck);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.05);
  }

  // ---------- Événements de la simulation ----------
  // panOf(x) : position stéréo d'une abscisse de voie ; me : camp local.
  handleEvents(events, me, panOf) {
    if (!this.ready) return;
    for (const e of events) {
      const mine = e.side === me;
      const pan = e.x !== undefined ? panOf(e.x) : 0;
      const vol = mine ? 1 : 0.75;
      switch (e.type) {
        case 'spawn': if (mine) this.play('spawn', { pan, arch: e.archetype }); break;
        case 'shoot': this.play('shoot', { pan, vol }); break;
        case 'turretShot': this.play('turretShot', { pan: mine ? -0.8 : 0.8, vol }); break;
        case 'hit': this.play(e.kind === 'base' ? 'baseHit' : 'hit', { pan, vol: e.kind === 'base' && e.side === me ? 1.3 : vol }); break;
        case 'splash': this.play('splash', { pan }); break;
        case 'death': this.play('death', { pan, vol }); break;
        case 'evolve': if (mine) this.modem(); else this.play('enemyEvolve'); break;
        case 'build': if (mine) this.play('build', { pan: -0.6 }); break;
        case 'upgrade': if (mine) this.play('upgrade', { pan: -0.6 }); break;
        case 'sell': if (mine) this.play('sell', { pan: -0.6 }); break;
        case 'unlock': if (mine) this.play('unlock'); break;
        case 'boost': if (mine) this.play('boost'); break;
        case 'cacheSpawn': this.play('cacheSpawn', { pan }); break;
        case 'cache': this.play('cache', { pan, vol: mine ? 1 : 0.6 }); break;
        case 'power': this.play('power', { effect: e.effect, vol }); break;
        case 'beam': this.play('beam', { pan }); break;
        case 'orbital': this.play('orbital', { pan }); break;
        case 'convert': this.play('convert', { pan }); break;
        case 'decoyDown': this.play('decoyDown', { pan: mine ? -0.8 : 0.8 }); break;
        default: break;
      }
    }
  }
}

export const sfx = new Sfx();
