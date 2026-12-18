# Age of Network

Jeu de stratégie sur une voie, inspiré d'*Age of War* : deux infrastructures réseau
s'affrontent, de l'ARPANET jusqu'au réseau quantique.

**Version 1.0** : 8 ères, 32 unités, défenses, pouvoirs spéciaux, IA à 3 niveaux (Facile / Normal / Difficile),
JcJ en ligne 1 contre 1 (PeerJS, lockstep), tutoriel guidé, sons et musique 8 bits.

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests de simulation (déterminisme, équilibrage, lockstep)
npm run build    # site statique dans dist/
```

## Commandes

| Action | PC | Mobile |
|---|---|---|
| Envoyer une attaque | touches 1-4 ou clic | toucher le bouton |
| Évoluer | E ou bouton | bouton Évoluer |
| Défenses (acheter, améliorer, vendre) | D ou bouton | bouton Défenses |
| Améliorer le débit | B ou clic sur la bande passante | toucher la bande passante |
| Pouvoir spécial | Q ou bouton | bouton Pouvoir |
| Pause | Échap / P / bouton II | bouton II |
| Couper le son | M ou bouton SON | bouton SON |

Mode test : ajouter `?debug` à l'URL, puis la touche **X** donne de l'XP, de la bande passante et recharge le pouvoir, **T** avance l'horloge d'une minute (solo).

## Bonus de bande passante

- **Débit** : 4 améliorations (Routeur optimisé, Compression, Qualité de service, Agrégation de liens),
  +25 % de revenu chacune, pour toute la partie. Prix de base 60 / 120 / 200 / 320 Mo, ×1,5 par ère.
- **Paquets de données** : toutes les 40 s (dès 0:30), un paquet doré apparaît près du milieu de la voie
  (position tirée avec l'aléa seedé, donc identique en ligne). La première unité qui passe dessus rapporte
  15 s de revenu à son camp. Il disparaît au bout de 25 s.
- Réglages dans `src/data/rules.json` → `economy`. L'IA investit aussi dans son débit (`maxBoost` dans `levels.json`).

## Tutoriel, options, sauvegarde

- **Tutoriel** (menu ou écran de mode) : une vraie partie contre l'IA Facile en 6 étapes ; le bouton à utiliser
  est surligné et l'étape avance dès que l'action est faite. Proposé en premier tant qu'il n'a pas été vu.
- **Options** : effets sonores, musique, volume, secousses d'écran, plein écran (Android / PC), effacement des stats.
- **localStorage** (clé `age-of-network`, toujours dans un `try/catch`) : options, difficulté, tutoriel vu,
  victoires par niveau et en ligne. Le jeu fonctionne sans (navigation privée).

## Sons

Tout est synthétisé avec Web Audio (`src/audio/sfx.js`), aucun fichier à charger :
bruitages par événement de la simulation (spatialisés gauche / droite, limités en cadence pendant les grosses mêlées),
un son par pouvoir, jingles de victoire / défaite, musique chiptune procédurale dont le tempo monte avec l'ère.
**À chaque évolution : la poignée de main du modem 56k** (tonalité, numérotation DTMF « 3615… », porteuse 2100 Hz,
gazouillis V.8, « bong-bong », souffle d'entraînement). L'audio démarre au premier clic ou à la première touche
(règle des navigateurs).

## JcJ en ligne

*Jouer → JcJ en ligne* : un joueur **crée** la partie et transmet le code à 6 caractères, l'autre le **saisit**.
Un lien `…/?join=CODE` ouvre directement l'écran avec le code pré-rempli.

- **Sans serveur de jeu** : le serveur PeerJS public sert seulement à se trouver ; ensuite les navigateurs
  échangent directement (WebRTC). Sur certains réseaux très fermés (entreprise, 4G avec double NAT),
  la connexion directe peut échouer.
- **Lockstep déterministe** (`src/net/lockstep.js`) : seules les commandes circulent. Une commande est jouée
  quelques ticks plus tard des deux côtés (délai calculé d'après le ping, 67 à 250 ms). Si les commandes
  adverses manquent, la simulation attend. Une empreinte de l'état est comparée chaque seconde
  (désynchronisation → partie annulée).
- **Déconnexion** : reconnexion automatique ; au-delà de 15 s sans nouvelles, victoire par forfait.
  Pas de pause en ligne (Échap ouvre un menu, la partie continue).
- Chacun se voit à gauche, dans sa couleur.
- Test en local : `npx peerjs --port 9000 -H 127.0.0.1`, puis ouvrir deux onglets sur
  `http://localhost:5173/?peerHost=127.0.0.1&peerPort=9000`.

## IA

Les niveaux sont décrits dans `src/ai/levels.json` (réactivité, taux de contre-sélection, part du revenu
épargnée pour les défenses et l'élite, nombre d'emplacements utilisés, usage du pouvoir, attaques groupées).
L'IA ne voit que ce qu'un joueur voit et ne joue que par commandes. Seul avantage : +20 % de revenu en Difficile.

## Mort subite (surcharge réseau)

À partir de 12 min (`rules.json` → `overload`), les défenses s'usent, la prime de kill disparaît et les deux bases
perdent des PV de plus en plus vite : une partie ne peut pas s'éterniser.

## Ajouter ou modifier une ère

1. `src/data/eras.json` : nom, PV de base, revenu, XP requise, palette, `baseSprite`.
2. `src/data/units.json` : 4 unités `{ id, name, era, archetype, trait? }` (traits : `zone`, `armor`, `antiDefense`, `swarm`).
3. `src/ui/bases.js` : une fonction de dessin pour le `baseSprite` (sinon l'IMP sert de repli).
4. `src/data/powers.json` : le pouvoir de l'ère (`effect` parmi `freeze`, `damageAll`, `pushBack`, `haste`, `strike`, `barrage`, `convert`).

Les défenses sont dans `src/data/turrets.json` (prix et dégâts suivent les multiplicateurs d'ère).

## Architecture

```
src/
  core/      game.js (simulation déterministe), powers.js, loop.js (pas fixe 60 Hz), rng.js (mulberry32), storage.js
  entities/  Base, Unit, Turret, Projectile
  data/      rules.json, eras.json, units.json, turrets.json, powers.json, catalog.js
  ai/        bot.js, levels.json
  ui/        renderer.js (canvas pixel art), bases.js (une base par ère), unitSprites.js (32 unités),
             sprites.js (défenses), hud.js, input.js, tutorial.js
  net/       lockstep.js (synchro), peer.js (PeerJS), online.js (partie en ligne), code.js
  audio/     sfx.js (bruitages, modem 56k, musique)
```

- **Simulation pure** : `Game.step(commands)` ne dépend ni du DOM, ni du temps réel, ni de `Math.random()`.
  Toutes les actions passent par des commandes `{ player, type, unitId }`, prêtes pour le lockstep.
- **Équilibrage** : les stats sont calculées depuis les archétypes (`units.json`) et les multiplicateurs
  d'ère (`eras.json`) : coût ×1,5, PV ×1,6, dégâts ×1,6 par ère. Un champ `overrides` sur une unité
  permet de corriger une valeur à la main.
- **Sprites** : chaînes de caractères dans `ui/unitSprites.js` (une unité = un dessin + un mode de déplacement :
  pattes, roues, lévitation ou reptation, animés automatiquement) et `ui/sprites.js` (défenses).
  Contour, couleur de l'ère, reflet et ombre sont calculés : un même dessin sert aux deux camps et à toutes les palettes.

## Déploiement

Le workflow `.github/workflows/deploy.yml` construit et publie sur GitHub Pages à chaque push sur `main`
(activer *Settings → Pages → Source : GitHub Actions*).
