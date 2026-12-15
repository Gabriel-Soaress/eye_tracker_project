import type { GazeEngine, TrackMode } from '../core/engine';
import {
  CALIB_PRESETS,
  runCalibration,
  runSmoothPursuitCalibration,
  type CalibPresetCount,
  type CalibrationResult,
} from '../core/calibration';
import { runEvaluation, showEvalResult } from '../core/evaluation';
import { GazeClicker, type ClickMode, type WinkEye } from '../core/clicker';
import { openBoard } from './board';
import { createPlayground } from './playground';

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

const PRESET_COUNTS: CalibPresetCount[] = [5, 9, 13, 16, 25];

/**
 * Painel de controle comum aos modos "PC" e "Local":
 * modo de mira (híbrido vs só olhos), calibração suave (Smooth Pursuit) ou por pontos,
 * configuração de clique (fixação/piscadela), estabilidade I-VT, ímã nos botões e testes.
 */
export function createPanel(root: HTMLElement, engine: GazeEngine, hooks: PanelHooks = {}) {
  const clicker = new GazeClicker(engine);

  root.insertAdjacentHTML(
    'beforeend',
    `<section class="panel">
      <div class="panel-status">
        <span class="dot-status" data-state="off"></span>
        <span class="calib-state">Não calibrado</span>
        <div class="blink-meters" title="Detecção de piscada por olho (E = esquerdo, D = direito)">
          <div class="blink-meter"><span>E</span><div class="blink-bar"><i data-eye="l"></i></div></div>
          <div class="blink-meter"><span>D</span><div class="blink-bar"><i data-eye="r"></i></div></div>
        </div>
      </div>

      <div class="calib-row">
        <div class="ctrl-group">
          <span class="ctrl-label">Modo de mira:</span>
          <div class="seg" data-seg="track">
            <button type="button" data-track="hybrid" class="active">Olho + Cabeça (confortável)</button>
            <button type="button" data-track="eye">Só Olhos (cabeça parada)</button>
          </div>
        </div>
        <div class="ctrl-group">
          <span class="ctrl-label">Pontos fixos:</span>
          <div class="seg" data-seg="pts">
            ${PRESET_COUNTS.map((n) => `<button type="button" data-pts="${n}" class="${n === 16 ? 'active' : ''}">${n}</button>`).join('')}
          </div>
        </div>
      </div>

      <div class="panel-buttons">
        <button class="btn primary" data-act="cal-pursuit">Calibração suave (~16 s)</button>
        <button class="btn" data-act="cal-pts">Pontos fixos (16)</button>
        <button class="btn" data-act="test" disabled>Testar precisão</button>
        <button class="btn" data-act="board" disabled>Prancha de comunicação</button>
        <button class="btn" data-act="pg-full" disabled>Botões em tela cheia</button>
      </div>

      <div class="click-controls">
        <div class="ctrl-group">
          <span class="ctrl-label">Clique pelo olhar:</span>
          <div class="seg" data-seg="mode">
            <button type="button" data-mode="both" class="active">Parado ou piscar</button>
            <button type="button" data-mode="dwell">Manter parado</button>
            <button type="button" data-mode="wink">Piscar um olho</button>
            <button type="button" data-mode="off">Desativado</button>
          </div>
        </div>
        <div class="ctrl-group">
          <span class="ctrl-label">Olho da piscada:</span>
          <div class="seg" data-seg="eye">
            <button type="button" data-eye="any" class="active">Qualquer olho</button>
            <button type="button" data-eye="left">Esquerdo</button>
            <button type="button" data-eye="right">Direito</button>
          </div>
        </div>
      </div>

      <div class="sliders">
        <label class="slider">Estabilidade (fixação) <input type="range" data-range="smooth" min="0" max="1" step="0.05" value="0.45"/></label>
        <label class="slider">Tempo parado: <b data-dwell-val>1.0 s</b> <input type="range" data-range="dwell" min="0.5" max="2.0" step="0.1" value="1.0"/></label>
      </div>

      <div class="checks-row">
        <label class="check"><input type="checkbox" data-cursor-toggle checked/> Mostrar cursor do olhar</label>
        <label class="check"><input type="checkbox" data-magnet-toggle checked/> Ímã nos botões</label>
      </div>
      <p class="panel-msg"></p>
    </section>`,
  );

  const panel = root.querySelector<HTMLElement>('.panel')!;
  const msg = panel.querySelector<HTMLParagraphElement>('.panel-msg')!;
  const calibState = panel.querySelector<HTMLSpanElement>('.calib-state')!;
  const statusDot = panel.querySelector<HTMLSpanElement>('.dot-status')!;
  const btn = (a: string) => panel.querySelector<HTMLButtonElement>(`[data-act="${a}"]`)!;
  const cursorToggle = panel.querySelector<HTMLInputElement>('[data-cursor-toggle]')!;
  const magnetToggle = panel.querySelector<HTMLInputElement>('[data-magnet-toggle]')!;
  const blinkBarL = panel.querySelector<HTMLElement>('.blink-bar i[data-eye="l"]')!;
  const blinkBarR = panel.querySelector<HTMLElement>('.blink-bar i[data-eye="r"]')!;
  const dwellVal = panel.querySelector<HTMLElement>('[data-dwell-val]')!;

  const playground = createPlayground(root, clicker);

  const cursor = document.createElement('div');
  cursor.className = 'gaze-cursor';
  cursor.innerHTML = '<div class="cursor-ring"></div>';
  cursor.hidden = true;
  document.body.appendChild(cursor);

  let selectedPts: CalibPresetCount = 16;
  let lastCalib: CalibrationResult | null = null;

  const formatCalibStatus = (r: CalibrationResult) => {
    const kind = r.kind === 'pursuit' ? `Suave (${r.points} regiões)` : `${r.points} pts`;
    const neural = engine.usesNeural ? 'IA Neural' : 'Landmarks';
    const mode = engine.mode === 'hybrid' ? 'Híbrido' : 'Só olhos';
    const cv = Number.isFinite(engine.model.cvErrorPct) ? ` · erro est. ${engine.model.cvErrorPct.toFixed(1)}%` : '';
    const weak = r.weakPoints ? ` · ${r.weakPoints} fraca(s)` : '';
    return `Calibrado (${kind} · ${neural} · ${mode} · ${r.samples} amostras${cv}${weak})`;
  };

  panel.querySelectorAll<HTMLButtonElement>('[data-seg="track"] button').forEach((b) => {
    b.addEventListener('click', () => {
      const m = b.dataset.track as TrackMode;
      engine.setTrackMode(m);
      panel.querySelectorAll('[data-seg="track"] button').forEach((x) => x.classList.toggle('active', x === b));
      if (lastCalib) {
        calibState.textContent = formatCalibStatus(lastCalib);
        msg.textContent =
          m === 'hybrid'
            ? 'Modo Híbrido (Olho + Cabeça) ativo. Se calibrou com a cabeça imóvel, recalibre mexendo levemente a cabeça.'
            : 'Modo Só Olhos ativo (pose da cabeça removida da regressão).';
      }
    });
  });

  panel.querySelectorAll<HTMLButtonElement>('[data-seg="pts"] button').forEach((b) => {
    b.addEventListener('click', () => {
      selectedPts = +b.dataset.pts! as CalibPresetCount;
      panel.querySelectorAll('[data-seg="pts"] button').forEach((x) => x.classList.toggle('active', x === b));
      btn('cal-pts').textContent = `Pontos fixos (${selectedPts})`;
    });
  });

  panel.querySelectorAll<HTMLButtonElement>('[data-seg="mode"] button').forEach((b) => {
    b.addEventListener('click', () => {
      clicker.mode = b.dataset.mode as ClickMode;
      panel.querySelectorAll('[data-seg="mode"] button').forEach((x) => x.classList.toggle('active', x === b));
    });
  });

  panel.querySelectorAll<HTMLButtonElement>('[data-seg="eye"] button').forEach((b) => {
    b.addEventListener('click', () => {
      clicker.winkEye = b.dataset.eye as WinkEye;
      panel.querySelectorAll('[data-seg="eye"] button').forEach((x) => x.classList.toggle('active', x === b));
    });
  });

  panel.querySelector<HTMLInputElement>('input[data-range="smooth"]')!.addEventListener('input', (e) => {
    engine.setStability(+(e.target as HTMLInputElement).value);
  });

  panel.querySelector<HTMLInputElement>('input[data-range="dwell"]')!.addEventListener('input', (e) => {
    const sec = +(e.target as HTMLInputElement).value;
    clicker.dwellMs = Math.round(sec * 1000);
    dwellVal.textContent = `${sec.toFixed(1)} s`;
  });

  magnetToggle.addEventListener('change', () => {
    clicker.magnetEnabled = magnetToggle.checked;
  });

  let pendingCursor = false;
  let lastVisual = {
    x: innerWidth / 2,
    y: innerHeight / 2,
    ok: false,
    dwellProgress: 0,
    winking: false,
    locked: false,
    snapped: false,
  };
  clicker.onVisual((v) => {
    lastVisual = v;
    if (pendingCursor) return;
    pendingCursor = true;
    requestAnimationFrame(() => {
      pendingCursor = false;
      cursor.hidden = !cursorToggle.checked || !engine.model.trained;
      cursor.style.transform = `translate(${lastVisual.x}px, ${lastVisual.y}px)`;
      cursor.style.setProperty('--p', lastVisual.dwellProgress.toFixed(3));
      cursor.classList.toggle('lost', !lastVisual.ok);
      cursor.classList.toggle('winking', lastVisual.winking);
      cursor.classList.toggle('locked', lastVisual.locked);
      cursor.classList.toggle('snapped', lastVisual.snapped);
    });
  });

  let lastMeterUpdate = 0;
  engine.onFrame((f, t) => {
    if (t - lastMeterUpdate < 60) return;
    lastMeterUpdate = t;
    const bl = f ? Math.min(1, Math.max(0, f.blinkL)) : 0;
    const br = f ? Math.min(1, Math.max(0, f.blinkR)) : 0;
    blinkBarL.style.width = `${Math.round(bl * 100)}%`;
    blinkBarR.style.width = `${Math.round(br * 100)}%`;
    blinkBarL.classList.toggle('triggered', bl >= 0.55);
    blinkBarR.classList.toggle('triggered', br >= 0.55);
  });

  // indicador de presença do rosto
  setInterval(() => {
    const stale = performance.now() - engine.lastFrameAt > 1000;
    const f = engine.latest;
    statusDot.dataset.state = stale ? 'off' : f?.ok ? 'ok' : f ? 'warn' : 'bad';
    statusDot.title = stale
      ? 'Sem dados da câmera'
      : f?.ok
        ? f.neural
          ? 'Olhos + IA Neural ativos'
          : 'Olhos detectados (landmarks)'
        : f
          ? 'Piscando / olhos fechados'
          : 'Rosto não encontrado';
    if (stale) {
      blinkBarL.style.width = '0%';
      blinkBarR.style.width = '0%';
    }
  }, 250);

  const setBusy = (b: boolean) => {
    panel
      .querySelectorAll<HTMLButtonElement>('.panel-buttons button')
      .forEach((x) => (x.disabled = b || (!engine.model.trained && ['test', 'board', 'pg-full'].includes(x.dataset.act!))));
  };

  async function runCalibFlow(runner: () => Promise<CalibrationResult>) {
    setBusy(true);
    clicker.setPaused(true);
    msg.textContent = '';
    await enterFullscreen();
    hooks.onActivity?.('Calibrando — acompanhe o alvo na tela');
    try {
      const r = await runner();
      lastCalib = r;
      calibState.textContent = formatCalibStatus(r);
      msg.textContent = r.weakPoints
        ? 'Algumas regiões tiveram poucas amostras. Teste os botões abaixo ou recalibre se precisar.'
        : 'Pronto! Teste os botões abaixo olhando e mantendo parado ou piscando um olho.';
      playground.setVisible(true);
    } catch (e) {
      msg.textContent = (e as Error).message;
    } finally {
      hooks.onActivity?.('Rastreando');
      clicker.setPaused(false);
      setBusy(false);
    }
  }

  btn('cal-pursuit').addEventListener('click', () =>
    runCalibFlow(() => runSmoothPursuitCalibration(engine, { trackMode: engine.mode })),
  );
  btn('cal-pts').addEventListener('click', () =>
    runCalibFlow(() => runCalibration(engine, { ...CALIB_PRESETS[selectedPts], trackMode: engine.mode })),
  );
  btn('test').addEventListener('click', async () => {
    setBusy(true);
    clicker.setPaused(true);
    await enterFullscreen();
    hooks.onActivity?.('Teste de precisão');
    const r = await runEvaluation(engine);
    hooks.onActivity?.('Rastreando');
    await showEvalResult(r);
    console.table(r.points);
    clicker.setPaused(false);
    setBusy(false);
  });
  btn('board').addEventListener('click', async () => {
    await enterFullscreen();
    hooks.onActivity?.('Prancha de comunicação');
    await openBoard(clicker);
    hooks.onActivity?.('Rastreando');
  });
  btn('pg-full').addEventListener('click', async () => {
    hooks.onActivity?.('Área de teste de botões');
    await playground.openFullscreen();
    hooks.onActivity?.('Rastreando');
  });

  return { panel, clicker, playground, setMessage: (t: string) => (msg.textContent = t) };
}
