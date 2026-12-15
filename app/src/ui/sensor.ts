import { keepScreenAwake } from '../core/camera';
import { joinScreen } from '../core/net';
import { mountTracker } from './trackerView';

/** Modo sensor (celular): rastreia os olhos e envia as features para o PC. Nenhuma imagem é enviada. */
export function renderSensor(app: HTMLElement, params: URLSearchParams) {
  const code = params.get('pair');
  if (!code) {
    app.innerHTML = `
      <main class="page">
        <header><a href="#/" class="back">←</a><h1>Usar como sensor</h1></header>
        <form class="pair-form">
          <label>Código mostrado no PC<input name="code" autocomplete="off" autocapitalize="none" maxlength="6" placeholder="ex.: k3m9pz" required/></label>
          <button class="btn primary">Conectar</button>
        </form>
      </main>`;
    app.querySelector('form')!.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = new FormData(e.target as HTMLFormElement).get('code') as string;
      location.hash = `#/sensor?pair=${encodeURIComponent(v.trim().toLowerCase())}`;
    });
    return;
  }

  app.innerHTML = `
    <main class="page sensor">
      <header><a href="#/" class="back">←</a><h1>Sensor</h1><span class="status">Conectando…</span></header>
      <div class="sensor-state">Conectando ao PC (código <b>${code}</b>)…</div>
      <div class="sensor-body"></div>
      <ol class="tips">
        <li>Apoie o celular <b>logo abaixo do monitor</b>, de pé, com a câmera frontal virada para o seu rosto.</li>
        <li>Fique a ~50 cm. Os olhos devem aparecer verdes/azuis na imagem.</li>
        <li>Depois de calibrar, <b>não mova o celular</b>.</li>
      </ol>
      <label class="check"><input type="checkbox" data-show-preview checked/> Mostrar imagem (desligue para economizar bateria)</label>
    </main>`;
  const status = app.querySelector<HTMLSpanElement>('.status')!;
  const state = app.querySelector<HTMLDivElement>('.sensor-state')!;
  const body = app.querySelector<HTMLDivElement>('.sensor-body')!;

  let connected = false;
  const link = joinScreen(code, {
    onOpen: () => {
      connected = true;
      state.textContent = '✅ Conectado ao PC. Continue na tela do computador.';
      state.dataset.ok = '1';
    },
    onData: (m) => {
      if (m.t === 'ping') link.send({ t: 'pong', ts: m.ts });
      if (m.t === 'state') state.textContent = `PC: ${m.text}`;
    },
    onClose: () => {
      connected = false;
      state.textContent = '⚠️ Conexão encerrada. Recarregue o QR code no PC e escaneie de novo.';
      delete state.dataset.ok;
    },
    onError: (e) => {
      state.textContent = `Erro de conexão: ${e.message}`;
    },
  });

  void keepScreenAwake();
  mountTracker(
    body,
    (f) => {
      if (connected) link.sendFeatures(f.features, f.fps, f.neuralStatus, f.neuralMs);
    },
    (s) => (status.textContent = s),
  )
    .then(({ preview }) => {
      app.querySelector<HTMLInputElement>('[data-show-preview]')!.addEventListener('change', (e) => {
        preview.hidden = !(e.target as HTMLInputElement).checked;
      });
    })
    .catch((e: Error) => {
      status.textContent = 'Erro';
      body.insertAdjacentHTML('afterbegin', `<p class="error">${e.message}</p>`);
    });
}
