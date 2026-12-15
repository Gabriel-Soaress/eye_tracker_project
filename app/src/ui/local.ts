import { GazeEngine } from '../core/engine';
import { createPanel } from './panel';
import { mountTracker } from './trackerView';

/** Modo local: câmera, rastreamento, calibração e cursor no próprio celular. */
export async function renderLocal(app: HTMLElement) {
  app.innerHTML = `
    <main class="page local">
      <header><a href="#/" class="back">←</a><h1>Só celular</h1><span class="status"></span></header>
      <div class="local-body"></div>
    </main>`;
  const status = app.querySelector<HTMLSpanElement>('.status')!;
  const body = app.querySelector<HTMLDivElement>('.local-body')!;
  const engine = new GazeEngine();
  createPanel(body, engine);
  try {
    await mountTracker(body, (f) => engine.push(f.features, f.t), (s) => (status.textContent = s));
  } catch (e) {
    status.textContent = 'Erro';
    body.insertAdjacentHTML('afterbegin', `<p class="error">${(e as Error).message}</p>`);
  }
}
