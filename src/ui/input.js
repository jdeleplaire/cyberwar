// Raccourcis clavier. Le tactile passe par les boutons du HUD (pointerdown, pas de survol).
export function bindKeyboard({ onUnit, onEvolve, onPause, onPower, onDefense, onBoost }) {
  window.addEventListener('keydown', (e) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key >= '1' && e.key <= '4') { onUnit(Number(e.key) - 1); e.preventDefault(); }
    else if (e.key === 'e' || e.key === 'E') { onEvolve(); e.preventDefault(); }
    else if (e.key === 'q' || e.key === 'Q') { onPower(); e.preventDefault(); }
    else if (e.key === 'd' || e.key === 'D') { onDefense(); e.preventDefault(); }
    else if (e.key === 'b' || e.key === 'B') { onBoost(); e.preventDefault(); }
    else if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') { onPause(); e.preventDefault(); }
  });
}

// Déclenchement immédiat au toucher comme à la souris, sans double déclenchement.
export function onPress(el, fn) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    fn(e);
  });
}
