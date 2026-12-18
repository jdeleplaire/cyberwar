# Age of Network

Jeu de stratégie sur une voie, inspiré d'*Age of War* : deux infrastructures réseau
s'affrontent, de l'ARPANET jusqu'au réseau quantique.

**État : étape 4** : 8 ères, défenses, pouvoirs spéciaux et IA à 3 niveaux (Facile / Normal / Difficile).

## Lancer

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # tests de simulation (déterminisme, équilibrage)
npm run build    # site statique dans dist/
```

## Commandes

| Action | PC | Mobile |
|---|---|---|
| Envoyer une attaque | touches 1-4 ou clic | toucher le bouton |
| Évoluer | E ou bouton | bouton Évoluer |
| Défenses (acheter, améliorer, vendre) | D ou bouton | bouton Défenses |
| Pouvoir spécial | Q ou bouton | bouton Pouvoir |
| Pause | Échap / P / bouton II | bouton II |

Mode test : ajouter `?debug` à l'URL, puis la touche **X** donne de l'XP, de la bande passante et recharge le pouvoir, **T** avance l'horloge d'une minute (solo).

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
  ui/        renderer.js (canvas pixel art), bases.js (une base par ère), sprites.js, hud.js, input.js
  net/       (étape 5)
  audio/     (étape 6)
```

- **Simulation pure** : `Game.step(commands)` ne dépend ni du DOM, ni du temps réel, ni de `Math.random()`.
  Toutes les actions passent par des commandes `{ player, type, unitId }`, prêtes pour le lockstep.
- **Équilibrage** : les stats sont calculées depuis les archétypes (`units.json`) et les multiplicateurs
  d'ère (`eras.json`) : coût ×1,5, PV ×1,6, dégâts ×1,6 par ère. Un champ `overrides` sur une unité
  permet de corriger une valeur à la main.
- **Sprites** : chaînes de caractères dans `ui/sprites.js`, faciles à retoucher ou à remplacer.

## Déploiement

Le workflow `.github/workflows/deploy.yml` construit et publie sur GitHub Pages à chaque push sur `main`
(activer *Settings → Pages → Source : GitHub Actions*).
