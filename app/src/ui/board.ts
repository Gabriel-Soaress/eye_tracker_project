import type { GazeClicker } from '../core/clicker';

const PHRASES = ['Sim', 'Não', 'Água', 'Estou com dor', 'Chamar alguém', 'Obrigado'];

const SOURCE_LABEL: Record<string, string> = {
  dwell: 'Fixação',
  'wink-left': 'Piscada (E)',
  'wink-right': 'Piscada (D)',
};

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
 * Prancha de comunicação integrada ao GazeClicker:
 * seleciona cartões por fixação (dwell), piscadela unilateral ou mouse e fala a frase.
 */
export function openBoard(clicker: GazeClicker): Promise<void> {
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'board-layer';
    layer.innerHTML = `
      <div class="board-top">
        <div class="board-log" aria-live="polite">Olhe e mantenha parado ou pisque um olho para selecionar.</div>
        <button class="btn">Sair (Esc)</button>
      </div>
      <div class="board-grid">
        ${PHRASES.map((p) => `<button type="button" class="board-cell" data-gaze-click><div class="ring"></div><span>${p}</span></button>`).join('')}
      </div>`;
    document.body.appendChild(layer);
    clicker.pushScope(layer);

    const cells = [...layer.querySelectorAll<HTMLButtonElement>('.board-cell')];
    const log = layer.querySelector<HTMLDivElement>('.board-log')!;
    const history: string[] = [];

    cells.forEach((c) => {
      c.addEventListener('click', () => {
        c.classList.add('selected');
        setTimeout(() => c.classList.remove('selected'), 600);
        const text = c.querySelector('span')!.textContent!.trim();
        const src = c.dataset.gazeSource;
        const via = src ? ` (${SOURCE_LABEL[src] ?? src})` : '';
        history.push(`${text}${via}`);
        log.textContent = history.slice(-4).join(' · ');
        speak(text);
      });
    });

    const close = () => {
      clicker.popScope(layer);
      removeEventListener('keydown', onKey);
      layer.remove();
      resolve();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    addEventListener('keydown', onKey);
    layer.querySelector('.board-top .btn')!.addEventListener('click', close);
  });
}
