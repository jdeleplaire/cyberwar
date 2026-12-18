# Age of Network

Jeu de stratégie sur une voie, inspiré d'*Age of War* : deux infrastructures réseau
s'affrontent, de l'ARPANET jusqu'au réseau quantique.

**État : étape 1 (prototype)** : voie, 2 bases, ère ARPANET, 3 unités, combat, victoire/défaite contre une IA minimale.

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
| Envoyer une attaque | touches 1-3 ou clic | toucher le bouton |
| Pause | Échap / P / bouton II | bouton II |

## Architecture

```
src/
  core/      game.js (simulation déterministe), loop.js (pas fixe 60 Hz), rng.js (mulberry32)
  entities/  Base, Unit, Projectile
  data/      rules.json, eras.json, units.json, catalog.js (calcule les stats par ère)
  ai/        bot.js
  ui/        renderer.js (canvas pixel art), sprites.js, hud.js, input.js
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
