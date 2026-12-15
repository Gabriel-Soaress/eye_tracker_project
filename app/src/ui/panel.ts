import type { GazeEngine } from '../core/engine';
import { POINTS_5, POINTS_9, runCalibration, type CalibPoints } from '../core/calibration';
import { runEvaluation, showEvalResult } from '../core/evaluation';
import { openBoard } from './board';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function enterFullscreen() {
  if (!document.fullscreenElement) {
    try {
      await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      await sleep(400); // aguarda o redimensionamento
    } catch {
      /* segue sem tela cheia */
    }
  }
}

export interface PanelHooks {
  /** chamado ao iniciar/terminar atividades em tela cheia (ex.: avisar o celular) */
  onActivity?: (text: string) => void;
}

/**
 * Painel de controle comum aos modos "PC" e "Local":
 * calibração, cursor do olhar, teste de precisão e prancha de comunicação.
 */
export function createPanel(root: HTMLElement, engine: GazeEngine, hooks: PanelHooks = {}) {
  root.insertAdjacentHTML(
    'beforeend',
    `<section class="panel">
      <div class="panel-status"><span class="dot-status" data-state="off"></span><span class="calib-state">Não calibrado</span></div>
      <div class="panel-buttons">
        <button class="btn primary" data-act="cal9">Calibrar (9 pontos)</button>
        <button class="btn" data-act="cal5">Calibração rápida (5)</button>
        <button class="btn" data-act="test" disabled>Testar precisão</button>
        <button class="btn" data-act="board" disabled>Prancha de comunicação</button>
      </div>
      <label class="slider">Suavização <input type="range" min="0" max="1" step="0.05" value="0.5"/></label>
      <label class="check"><input type="checkbox" checked/> Mostrar cursor do olhar</label>
      <p class="panel-msg"></p>
    </section>`,
  );
  const panel = root.querySelector<HTMLElement>('.panel')!;
  const msg = panel.querySelector<HTMLParagraphElement>('.panel-msg')!;
  const calibState = panel.querySelector<HTMLSpanElement>('.calib-state')!;
  const statusDot = panel.querySelector<HTMLSpanElement>('.dot-status')!;
  const btn = (a: string) => panel.querySelector<HTMLButtonElement>(`[data-act="${a}"]`)!;
  const cursorToggle = panel.querySelector<HTMLInputElement>('.check input')!;

  const cursor = document.createElement('div');
  cursor.className = 'gaze-cursor';
  cursor.hidden = true;
  document.body.appendChild(cursor);

  panel.querySelector<HTMLInputElement>('.slider input')!.addEventListener('input', (e) => {
    engine.setSmoothing(+(e.target as HTMLInputElement).value);
  });

  let pending = false;
  engine.onGaze(() => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const g = engine.gaze;
      cursor.hidden = !cursorToggle.checked || !engine.model.trained;
      cursor.style.transform = `translate(${g.x}px, ${g.y}px)`;
      cursor.classList.toggle('lost', !g.ok);
    });
  });

  // indicador de presença do rosto
  setInterval(() => {
    const stale = performance.now() - engine.lastFrameAt > 1000;
    const f = engine.latest;
    statusDot.dataset.state = stale ? 'off' : f?.ok ? 'ok' : f ? 'warn' : 'bad';
    statusDot.title = stale ? 'Sem dados da câmera' : f?.ok ? 'Olhos detectados' : f ? 'Piscando / olhos fechados' : 'Rosto não encontrado';
  }, 250);

  const setBusy = (b: boolean) => panel.querySelectorAll('button').forEach((x) => (x.disabled = b || (!engine.model.trained && ['test', 'board'].includes(x.dataset.act!))));

  async function calibrate(points: CalibPoints) {
    setBusy(true);
    msg.textContent = '';
    await enterFullscreen();
    hooks.onActivity?.('Calibrando — olhe para os pontos na tela');
    try {
      const r = await runCalibration(engine, { points });
      calibState.textContent = `Calibrado (${r.samples} amostras${r.weakPoints ? `, ${r.weakPoints} ponto(s) fracos` : ''})`;
      msg.textContent = r.weakPoints ? 'Alguns pontos tiveram poucas amostras. Se o cursor ficar impreciso, recalibre.' : 'Pronto! O círculo azul mostra para onde você está olhando.';
    } catch (e) {
      msg.textContent = (e as Error).message;
    } finally {
      hooks.onActivity?.('Rastreando');
      setBusy(false);
    }
  }

  btn('cal9').addEventListener('click', () => calibrate(POINTS_9));
  btn('cal5').addEventListener('click', () => calibrate(POINTS_5));
  btn('test').addEventListener('click', async () => {
    setBusy(true);
    await enterFullscreen();
    hooks.onActivity?.('Teste de precisão');
    const r = await runEvaluation(engine);
    hooks.onActivity?.('Rastreando');
    await showEvalResult(r);
    console.table(r.points);
    setBusy(false);
  });
  btn('board').addEventListener('click', async () => {
    await enterFullscreen();
    hooks.onActivity?.('Prancha de comunicação');
    await openBoard(engine);
    hooks.onActivity?.('Rastreando');
  });

  return { panel, setMessage: (t: string) => (msg.textContent = t) };
}
