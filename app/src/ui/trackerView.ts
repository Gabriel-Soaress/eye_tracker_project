import { createFaceLandmarker, drawEyes, startTracking, type TrackFrame } from '../core/tracker';
import { openFrontCamera } from '../core/camera';

/**
 * Componente de câmera + rastreamento: abre a câmera frontal, carrega o modelo
 * e chama `onFrame` a cada quadro processado. Mostra a pré-visualização com olhos e íris.
 */
export async function mountTracker(
  container: HTMLElement,
  onFrame: (f: TrackFrame) => void,
  onStatus: (text: string) => void,
) {
  container.insertAdjacentHTML(
    'beforeend',
    `<div class="preview">
      <video muted playsinline></video>
      <canvas></canvas>
      <div class="preview-info"></div>
    </div>`,
  );
  const preview = container.querySelector<HTMLDivElement>('.preview')!;
  const video = preview.querySelector('video')!;
  const canvas = preview.querySelector('canvas')!;
  const info = preview.querySelector<HTMLDivElement>('.preview-info')!;

  onStatus('Carregando modelo de visão…');
  const [landmarker] = await Promise.all([createFaceLandmarker(), openFrontCamera(video).then(() => onStatus('Câmera aberta, carregando modelo…'))]);
  onStatus('Rastreando');

  let lastInfo = 0;
  const stop = startTracking(video, landmarker, (f) => {
    if (!preview.hidden) drawEyes(canvas, video, f.landmarks);
    if (f.t - lastInfo > 300) {
      lastInfo = f.t;
      const state = !f.landmarks ? 'Rosto não encontrado' : f.features?.ok ? 'Olhos OK' : 'Piscando';
      info.textContent = `${f.fps.toFixed(0)} fps · ${f.inferMs.toFixed(0)} ms · ${state} · ${video.videoWidth}×${video.videoHeight}`;
    }
    onFrame(f);
  });
  return { preview, video, stop };
}
