// Boucle à pas fixe (simulation) + rendu découplé (interpolation via alpha).
// step() peut renvoyer false (jeu en ligne : commandes adverses pas encore reçues) :
// on s'arrête alors sans accumuler de retard, et le rendu reste figé sur le dernier état.
export function createLoop({ tickRate, step, render, maxStepsPerFrame = 8 }) {
  const dt = 1 / tickRate;
  let acc = 0;
  let last = 0;
  let rafId = 0;

  function frame(t) {
    const elapsed = last ? Math.min(0.25, (t - last) / 1000) : 0;
    last = t;
    acc += elapsed;
    let steps = 0;
    let stalled = false;
    while (acc >= dt && steps < maxStepsPerFrame) {
      if (step() === false) { stalled = true; acc = Math.min(acc, dt); break; }
      acc -= dt;
      steps++;
    }
    if (steps === maxStepsPerFrame) acc = 0; // onglet ralenti : on lâche le retard
    render(stalled ? 1 : acc / dt);
    rafId = requestAnimationFrame(frame);
  }

  return {
    start() { if (!rafId) { last = 0; rafId = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(rafId); rafId = 0; },
  };
}
