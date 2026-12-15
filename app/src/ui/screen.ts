import QRCode from 'qrcode';
import { GazeEngine } from '../core/engine';
import { hostScreen } from '../core/net';
import { createPanel } from './panel';

/** Modo PC: mostra QR code para parear o celular, recebe as features e controla a tela. */
export function renderScreen(app: HTMLElement) {
  app.innerHTML = `
    <main class="page screen">
      <header><a href="#/" class="back">←</a><h1>PC + celular</h1><span class="status">Gerando código…</span></header>
      <section class="pair">
        <canvas class="qr"></canvas>
        <div>
          <h2>1. Escaneie com o celular</h2>
          <p>Use a câmera do Android (ou Google Lens) para abrir o link. Código: <b class="code">…</b></p>
          <h2>2. Posicione o celular</h2>
          <p>De pé, logo abaixo do monitor, câmera frontal virada para o seu rosto (~50 cm).</p>
          <h2>3. Calibre aqui no PC</h2>
          <p>Os pontos aparecem nesta tela; basta olhar para eles.</p>
          <p class="link"></p>
        </div>
      </section>
      <div class="screen-body"></div>
      <div class="remote-info"></div>
    </main>`;
  const status = app.querySelector<HTMLSpanElement>('.status')!;
  const pair = app.querySelector<HTMLElement>('.pair')!;
  const remote = app.querySelector<HTMLDivElement>('.remote-info')!;
  const engine = new GazeEngine();

  let remoteFps = 0;
  let rtt = NaN;
  let pingTimer = 0;
  let legacySensor = false;

  const host = hostScreen({
    onCode: async (code) => {
      const url = `${location.origin}${location.pathname}#/sensor?pair=${code}`;
      app.querySelector('.code')!.textContent = code;
      app.querySelector('.link')!.innerHTML = `<small>${url}</small>`;
      await QRCode.toCanvas(app.querySelector<HTMLCanvasElement>('.qr')!, url, { width: 260, margin: 1 });
      status.textContent = 'Aguardando celular…';
    },
    onConnect: () => {
      status.textContent = '📱 Celular conectado';
      pair.classList.add('connected');
      legacySensor = false;
      clearInterval(pingTimer);
      pingTimer = window.setInterval(() => host.send({ t: 'ping', ts: performance.now() }), 2000);
    },
    onData: (m) => {
      if (m.t === 'f') {
        remoteFps = m.fps;
        if (m.v) legacySensor = m.bl === undefined;
        engine.push(
          m.v
            ? { v: m.v, blink: m.b, blinkL: m.bl ?? m.b, blinkR: m.br ?? m.b, ok: m.ok }
            : null,
        );
      } else if (m.t === 'pong') {
        rtt = performance.now() - m.ts;
      }
    },
    onDisconnect: () => {
      status.textContent = '⚠️ Celular desconectado — escaneie de novo';
      pair.classList.remove('connected');
      clearInterval(pingTimer);
    },
    onError: (e) => {
      status.textContent = `Erro: ${e.message}`;
    },
  });

  createPanel(app.querySelector<HTMLDivElement>('.screen-body')!, engine, {
    onActivity: (text) => host.send({ t: 'state', text }),
  });

  setInterval(() => {
    if (!pair.classList.contains('connected')) {
      remote.textContent = '';
      return;
    }
    const base = `Sensor: ${remoteFps} fps · ida e volta da rede: ${Number.isFinite(rtt) ? rtt.toFixed(0) : '—'} ms`;
    remote.textContent = legacySensor
      ? `${base} · ⚠️ Recarregue a página no celular para ativar o clique por piscada de um olho.`
      : base;
  }, 500);
}
