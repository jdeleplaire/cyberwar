// Boucle à pas fixe (simulation) + rendu découplé (interpolation via alpha).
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
    while (acc >= dt && steps < maxStepsPerFrame) {
      step();
      acc -= dt;
      steps++;
    }
    if (steps === maxStepsPerFrame) acc = 0; // onglet ralenti : on lâche le retard
    render(acc / dt);
    rafId = requestAnimationFrame(frame);
  }

  return {
    start() { if (!rafId) { last = 0; rafId = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(rafId); rafId = 0; },
  };
}
