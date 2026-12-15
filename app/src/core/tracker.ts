import {
  DrawingUtils,
  FaceLandmarker,
  FilesetResolver,
  type NormalizedLandmark,
} from '@mediapipe/tasks-vision';
import { extractFeatures, type GazeFeatures } from './features';
import type { NeuralGaze } from './neuralGaze';

const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;
const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export type NeuralStatus = 'loading' | 'webgpu' | 'wasm' | 'off' | 'error';

export async function createFaceLandmarker(): Promise<FaceLandmarker> {
  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);
  const options = (delegate: 'GPU' | 'CPU') => ({
    baseOptions: { modelAssetPath: MODEL_URL, delegate },
    runningMode: 'VIDEO' as const,
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  try {
    return await FaceLandmarker.createFromOptions(fileset, options('GPU'));
  } catch (err) {
    console.warn('GPU indisponível, usando CPU', err);
    return await FaceLandmarker.createFromOptions(fileset, options('CPU'));
  }
}

export interface TrackFrame {
  features: GazeFeatures | null;
  landmarks: NormalizedLandmark[] | null;
  /** performance.now() do quadro */
  t: number;
  fps: number;
  /** tempo de inferência do MediaPipe (ms) */
  inferMs: number;
  neuralStatus: NeuralStatus;
  neuralMs: number;
}

export interface TrackingOptions {
  getNeural?: () => NeuralGaze | null;
  isNeuralEnabled?: () => boolean;
  getNeuralState?: () => NeuralStatus;
}

/** Processa cada novo quadro da câmera (MediaPipe síncrono + MobileGaze assíncrono não-bloqueante). */
export function startTracking(
  video: HTMLVideoElement,
  landmarker: FaceLandmarker,
  onFrame: (f: TrackFrame) => void,
  opts: TrackingOptions = {},
): () => void {
  let running = true;
  let lastVideoTime = -1;
  let lastT = 0;
  let fps = 0;
  const useRvfc = 'requestVideoFrameCallback' in HTMLVideoElement.prototype;

  let neuralBusy = false;
  let lastNeuralStart = 0;
  let lastNeuralMs = 0;
  let latestNeural: { yaw: number; pitch: number; t: number; inferMs: number } | null = null;

  const step = () => {
    if (!running) return;
    if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      const t = performance.now();
      const res = landmarker.detectForVideo(video, t);
      const inferMs = performance.now() - t;
      if (lastT) fps = fps ? fps * 0.9 + (1000 / (t - lastT)) * 0.1 : 1000 / (t - lastT);
      lastT = t;

      const lm = res.faceLandmarks?.[0] ?? null;
      const neuralEnabled = opts.isNeuralEnabled?.() ?? false;
      const neural = neuralEnabled ? (opts.getNeural?.() ?? null) : null;

      // Dispara MobileGaze no Web Worker com intervalo adaptativo para nunca travar o celular.
      const minGap = Math.max(90, lastNeuralMs * 1.5);
      if (neural && lm && !neuralBusy && t - lastNeuralStart >= minGap) {
        neuralBusy = true;
        lastNeuralStart = t;
        void neural
          .estimate(video, lm)
          .then((r) => {
            if (r && running) {
              lastNeuralMs = r.inferMs;
              latestNeural = { yaw: r.yaw, pitch: r.pitch, t: performance.now(), inferMs: r.inferMs };
            }
          })
          .catch((err) => console.warn('Erro na inferência MobileGaze:', err))
          .finally(() => {
            neuralBusy = false;
          });
      }

      const freshNeural = neuralEnabled && latestNeural && t - latestNeural.t < 700 ? latestNeural : null;
      const features = extractFeatures(res, video.videoWidth, video.videoHeight, freshNeural);
      const neuralStatus: NeuralStatus = !neuralEnabled ? 'off' : (opts.getNeuralState?.() ?? 'off');

      onFrame({
        features,
        landmarks: lm,
        t,
        fps,
        inferMs,
        neuralStatus,
        neuralMs: freshNeural ? freshNeural.inferMs : 0,
      });
    }
    schedule();
  };
  const schedule = () => {
    if (!running) return;
    if (useRvfc) video.requestVideoFrameCallback(() => step());
    else requestAnimationFrame(step);
  };
  schedule();
  return () => {
    running = false;
  };
}

/** Desenha contornos dos olhos e íris sobre o vídeo (resolução reduzida para manter 30 fps no celular). */
export function drawEyes(canvas: HTMLCanvasElement, video: HTMLVideoElement, lm: NormalizedLandmark[] | null): void {
  const ctx = canvas.getContext('2d');
  if (!ctx || !video.videoWidth || !video.videoHeight) return;
  const targetW = Math.min(480, video.videoWidth);
  const targetH = Math.round((targetW * video.videoHeight) / video.videoWidth);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!lm) return;
  const du = new DrawingUtils(ctx);
  const lw = Math.max(1, canvas.width / 400);
  du.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_FACE_OVAL, { color: 'rgba(255,255,255,0.25)', lineWidth: lw });
  du.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_LEFT_EYE, { color: '#4ade80', lineWidth: lw });
  du.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_EYE, { color: '#4ade80', lineWidth: lw });
  du.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_LEFT_IRIS, { color: '#38bdf8', lineWidth: lw * 1.5 });
  du.drawConnectors(lm, FaceLandmarker.FACE_LANDMARKS_RIGHT_IRIS, { color: '#38bdf8', lineWidth: lw * 1.5 });
  ctx.fillStyle = '#f43f5e';
  for (const i of [468, 473]) {
    ctx.beginPath();
    ctx.arc(lm[i].x * canvas.width, lm[i].y * canvas.height, lw * 2, 0, Math.PI * 2);
    ctx.fill();
  }
}
