import type { GazeEngine } from '../core/engine';

const PHRASES = ['Sim', 'Não', 'Água', 'Estou com dor', 'Chamar alguém', 'Obrigado'];

function speak(text: string) {
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pt-BR';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* sem síntese de voz */
  }
}

/**
 * Prancha de comunicação por permanência do olhar (dwell):
 * manter o olhar em um cartão por `dwellMs` seleciona e fala a frase.
 */
export function openBoard(engine: GazeEngine, dwellMs = 1300): Promise<void> {
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'board-layer';
    layer.innerHTML = `
      <div class="board-top">
        <div class="board-log" aria-live="polite">Olhe para um cartão e mantenha o olhar para selecionar.</div>
        <button class="btn">Sair (Esc)</button>
      </div>
      <div class="board-grid">
        ${PHRASES.map((p) => `<div class="board-cell"><div class="ring"></div><span>${p}</span></div>`).join('')}
      </div>`;
    document.body.appendChild(layer);
    const cells = [...layer.querySelectorAll<HTMLDivElement>('.board-cell')];
    const log = layer.querySelector<HTMLDivElement>('.board-log')!;
    const progress = new Array(cells.length).fill(0);
    let lastT = performance.now();
    let cooldownUntil = 0;
    const history: string[] = [];

    const off = engine.onGaze((g) => {
      const now = g.t;
      const dt = Math.min(100, now - lastT);
      lastT = now;
      const el = g.ok ? document.elementFromPoint(g.x, g.y)?.closest('.board-cell') : null;
      cells.forEach((c, i) => {
        const inside = c === el && now > cooldownUntil;
        progress[i] = inside ? progress[i] + dt : Math.max(0, progress[i] - dt * 2);
        const frac = Math.min(1, progress[i] / dwellMs);
        c.style.setProperty('--p', String(frac));
        c.classList.toggle('hover', inside);
        if (frac >= 1) {
          progress.fill(0);
          cooldownUntil = now + 900;
          c.classList.add('selected');
          setTimeout(() => c.classList.remove('selected'), 600);
          const text = c.textContent!.trim();
          history.push(text);
          log.textContent = history.slice(-5).join(' · ');
          speak(text);
        }
      });
    });

    const close = () => {
      off();
      removeEventListener('keydown', onKey);
      layer.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', onKey);
    layer.querySelector('button')!.addEventListener('click', close);
  });
}
