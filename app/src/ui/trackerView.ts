import { createFaceLandmarker, drawEyes, startTracking, type NeuralStatus, type TrackFrame } from '../core/tracker';
import { getZoomRange, openFrontCamera, setCameraZoom } from '../core/camera';
import { NeuralGaze } from '../core/neuralGaze';

/**
 * Componente de câmera + rastreamento: abre a câmera frontal em 720p,
 * carrega MediaPipe imediatamente (30 fps) e oferece opção de ativar o modelo
 * neural MobileGaze em um Web Worker dedicado (carregamento sob demanda).
 */
export async function mountTracker(
  container: HTMLElement,
  onFrame: (f: TrackFrame) => void,
  onStatus: (text: string) => void,
) {
  container.insertAdjacentHTML(
    'beforeend',
    `<div class="tracker-wrap">
      <div class="preview">
        <video muted playsinline></video>
        <canvas></canvas>
        <div class="preview-info"></div>
      </div>
      <div class="tracker-controls">
        <span class="neural-badge" data-state="off">IA Neural: desligada (modo rápido)</span>
        <label class="check compact"><input type="checkbox" data-neural-toggle/> Ativar IA Neural (beta)</label>
        <label class="slider compact zoom-wrap" hidden>Zoom: <b data-zoom-val>1.0×</b> <input type="range" data-zoom/></label>
      </div>
    </div>`,
  );
  const wrap = container.querySelector<HTMLDivElement>('.tracker-wrap')!;
  const preview = wrap.querySelector<HTMLDivElement>('.preview')!;
  const video = preview.querySelector('video')!;
  const canvas = preview.querySelector('canvas')!;
  const info = preview.querySelector<HTMLDivElement>('.preview-info')!;
  const badge = wrap.querySelector<HTMLSpanElement>('.neural-badge')!;
  const neuralToggle = wrap.querySelector<HTMLInputElement>('[data-neural-toggle]')!;
  const zoomWrap = wrap.querySelector<HTMLLabelElement>('.zoom-wrap')!;
  const zoomInput = wrap.querySelector<HTMLInputElement>('[data-zoom]')!;
  const zoomVal = wrap.querySelector<HTMLElement>('[data-zoom-val]')!;

  let neural: NeuralGaze | null = null;
  let neuralLoading = false;
  let neuralState: NeuralStatus = 'off';
  let neuralEnabled = false;

  const updateBadge = (ms = 0) => {
    if (!neuralEnabled) {
      badge.dataset.state = 'off';
      badge.textContent = 'IA Neural: desligada (modo rápido)';
    } else if (neuralState === 'loading') {
      badge.dataset.state = 'loading';
      badge.textContent = 'IA Neural (MobileGaze): baixando e iniciando…';
    } else if (neuralState === 'webgpu' || neuralState === 'wasm') {
      badge.dataset.state = 'ok';
      const label = neuralState === 'webgpu' ? 'WebGPU' : 'WASM';
      badge.textContent = `IA Neural (MobileGaze): ${label}${ms > 0 ? ` · ${ms.toFixed(0)} ms` : ' pronta'}`;
    } else {
      badge.dataset.state = 'error';
      badge.textContent = 'IA Neural indisponível (usando landmarks)';
    }
  };

  const ensureNeuralLoaded = () => {
    if (neural || neuralLoading) return;
    neuralLoading = true;
    neuralState = 'loading';
    updateBadge();
    void NeuralGaze.create()
      .then((n) => {
        neural = n;
        neuralState = n.backend;
        updateBadge();
      })
      .catch((err) => {
        console.warn('Falha ao inicializar MobileGaze ONNX:', err);
        neuralState = 'error';
        updateBadge();
      })
      .finally(() => {
        neuralLoading = false;
      });
  };

  neuralToggle.addEventListener('change', () => {
    neuralEnabled = neuralToggle.checked;
    if (neuralEnabled) ensureNeuralLoaded();
    updateBadge();
  });

  onStatus('Carregando modelo de visão…');
  const [landmarker, stream] = await Promise.all([
    createFaceLandmarker(),
    openFrontCamera(video).then((s) => {
      onStatus('Câmera aberta, carregando modelo…');
      return s;
    }),
  ]);
  onStatus('Rastreando');

  const zoom = getZoomRange(stream);
  if (zoom) {
    zoomWrap.hidden = false;
    zoomInput.min = String(zoom.min);
    zoomInput.max = String(Math.min(zoom.max, 3));
    zoomInput.step = String(zoom.step);
    zoomInput.value = String(zoom.current);
    zoomVal.textContent = `${zoom.current.toFixed(1)}×`;
    zoomInput.addEventListener('input', () => {
      const v = +zoomInput.value;
      zoomVal.textContent = `${v.toFixed(1)}×`;
      void setCameraZoom(stream, v);
    });
  }

  let lastInfo = 0;
  const stop = startTracking(
    video,
    landmarker,
    (f) => {
      if (!preview.hidden) drawEyes(canvas, video, f.landmarks);
      if (f.t - lastInfo > 350) {
        lastInfo = f.t;
        const state = !f.landmarks ? 'Rosto não encontrado' : f.features?.ok ? 'Olhos OK' : 'Piscando';
        const nTxt =
          neuralEnabled && (f.neuralStatus === 'webgpu' || f.neuralStatus === 'wasm')
            ? ` · IA ${f.neuralStatus.toUpperCase()} ${f.neuralMs ? `${f.neuralMs.toFixed(0)}ms` : ''}`
            : '';
        info.textContent = `${f.fps.toFixed(0)} fps · ${state} · ${video.videoWidth}×${video.videoHeight}${nTxt}`;
        if (neuralEnabled && f.neuralMs > 0) updateBadge(f.neuralMs);
      }
      onFrame(f);
    },
    {
      getNeural: () => neural,
      isNeuralEnabled: () => neuralEnabled,
      getNeuralState: () => neuralState,
    },
  );
  return { preview, video, stop };
}
