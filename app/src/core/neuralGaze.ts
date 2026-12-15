import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { NeuralBackend } from './neuralWorker';

export type { NeuralBackend };

export interface NeuralGazeResult {
  yaw: number;
  pitch: number;
  inferMs: number;
  backend: NeuralBackend;
}

const SIZE = 448;

const makeLut = (mean: number, std: number) => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = (i / 255 - mean) / std;
  return t;
};
const LUT_R = makeLut(0.485, 0.229);
const LUT_G = makeLut(0.456, 0.224);
const LUT_B = makeLut(0.406, 0.225);

/**
 * Wrapper que executa o MobileGaze ONNX dentro de um Web Worker dedicado,
 * evitando travar a thread principal (UI, vídeo, MediaPipe e WebRTC).
 */
export class NeuralGaze {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private pending: ((r: NeuralGazeResult | null) => void) | null = null;

  private constructor(
    private readonly worker: Worker,
    readonly backend: NeuralBackend,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;

    this.worker.onmessage = (ev: MessageEvent) => {
      const m = ev.data;
      if (m.type === 'result') {
        const cb = this.pending;
        this.pending = null;
        if (Number.isFinite(m.yaw) && Number.isFinite(m.pitch)) {
          cb?.({ yaw: m.yaw, pitch: m.pitch, inferMs: m.inferMs, backend: m.backend });
        } else {
          cb?.(null);
        }
      } else if (m.type === 'run-error') {
        const cb = this.pending;
        this.pending = null;
        cb?.(null);
      }
    };
  }

  static create(): Promise<NeuralGaze> {
    const worker = new Worker(new URL('./neuralWorker.ts', import.meta.url), { type: 'module' });
    const ortPath = new URL(`${import.meta.env.BASE_URL}ort/`, location.href).href;
    const modelUrl = new URL(`${import.meta.env.BASE_URL}models/gaze_mobileone_s0.onnx`, location.href).href;

    return new Promise<NeuralGaze>((resolve, reject) => {
      worker.onmessage = (ev: MessageEvent) => {
        const m = ev.data;
        if (m.type === 'ready') {
          resolve(new NeuralGaze(worker, m.backend as NeuralBackend));
        } else if (m.type === 'error') {
          worker.terminate();
          reject(new Error(m.message || 'Erro ao inicializar MobileGaze'));
        }
      };
      worker.onerror = (err) => {
        worker.terminate();
        reject(new Error(err.message || 'Erro no Web Worker do MobileGaze'));
      };
      worker.postMessage({ type: 'init', ortPath, modelUrl });
    });
  }

  estimate(video: HTMLVideoElement, lm: NormalizedLandmark[]): Promise<NeuralGazeResult | null> {
    if (this.pending) return Promise.resolve(null);
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || lm.length < 468) return Promise.resolve(null);

    let minX = vw, minY = vh, maxX = 0, maxY = 0;
    for (let i = 0; i < 468; i++) {
      const x = lm[i].x * vw;
      const y = lm[i].y * vh;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const bw = maxX - minX;
    const bh = maxY - minY;
    if (bw < 32 || bh < 32) return Promise.resolve(null);

    const side = Math.min(Math.max(bw, bh) * 1.18, Math.min(vw, vh));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const sx = Math.max(0, Math.min(vw - side, cx - side / 2));
    const sy = Math.max(0, Math.min(vh - side, cy - side / 2));

    this.ctx.drawImage(video, sx, sy, side, side, 0, 0, SIZE, SIZE);
    const img = this.ctx.getImageData(0, 0, SIZE, SIZE).data;

    const plane = SIZE * SIZE;
    const data = new Float32Array(3 * plane);
    for (let i = 0, p = 0; i < plane; i++, p += 4) {
      data[i] = LUT_R[img[p]];
      data[plane + i] = LUT_G[img[p + 1]];
      data[2 * plane + i] = LUT_B[img[p + 2]];
    }

    return new Promise<NeuralGazeResult | null>((resolve) => {
      this.pending = resolve;
      // Transfere o ArrayBuffer sem cópia para o Web Worker
      this.worker.postMessage({ type: 'run', data }, [data.buffer]);
    });
  }

  dispose(): void {
    this.pending?.(null);
    this.pending = null;
    this.worker.terminate();
  }
}
