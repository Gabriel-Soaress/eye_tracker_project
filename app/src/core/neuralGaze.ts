import * as ort from 'onnxruntime-web/webgpu';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export type NeuralBackend = 'webgpu' | 'wasm';

export interface NeuralGazeResult {
  /** Ângulo horizontal do olhar em radianos (estimado pela CNN MobileGaze). */
  yaw: number;
  /** Ângulo vertical do olhar em radianos (estimado pela CNN MobileGaze). */
  pitch: number;
  /** Tempo de pré-processamento + inferência (ms). */
  inferMs: number;
  backend: NeuralBackend;
}

const SIZE = 448;
const BINS = 90;
const BIN_WIDTH = 4;
const ANGLE_OFFSET = 180;
const DEG2RAD = Math.PI / 180;

// Tabelas de normalização ImageNet pré-computadas (evita 600k divisões por quadro).
const makeLut = (mean: number, std: number) => {
  const t = new Float32Array(256);
  for (let i = 0; i < 256; i++) t[i] = (i / 255 - mean) / std;
  return t;
};
const LUT_R = makeLut(0.485, 0.229);
const LUT_G = makeLut(0.456, 0.224);
const LUT_B = makeLut(0.406, 0.225);

function decodeBins(logits: Float32Array): number {
  const n = Math.min(BINS, logits.length);
  let max = -Infinity;
  for (let i = 0; i < n; i++) if (logits[i] > max) max = logits[i];
  let sumExp = 0;
  let weighted = 0;
  for (let i = 0; i < n; i++) {
    const e = Math.exp(logits[i] - max);
    sumExp += e;
    weighted += e * i;
  }
  const deg = (weighted / (sumExp || 1)) * BIN_WIDTH - ANGLE_OFFSET;
  return deg * DEG2RAD;
}

async function hasWebGpuAdapter(): Promise<boolean> {
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } }).gpu;
    if (!gpu) return false;
    return !!(await gpu.requestAdapter());
  } catch {
    return false;
  }
}

/**
 * Motor neural de estimativa do olhar rodando localmente no navegador via ONNX Runtime Web
 * (MobileGaze — Apple MobileOne-S0 treinado em Gaze360, ~5 MB).
 */
export class NeuralGaze {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private buf = new Float32Array(3 * SIZE * SIZE);

  private constructor(
    private readonly session: ort.InferenceSession,
    readonly backend: NeuralBackend,
    private readonly inputName: string,
    private readonly yawName: string,
    private readonly pitchName: string,
  ) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = SIZE;
    this.canvas.height = SIZE;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  static async create(): Promise<NeuralGaze> {
    ort.env.wasm.wasmPaths = new URL(`${import.meta.env.BASE_URL}ort/`, location.href).href;
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;

    const modelUrl = new URL(`${import.meta.env.BASE_URL}models/gaze_mobileone_s0.onnx`, location.href).href;
    const res = await fetch(modelUrl);
    if (!res.ok) throw new Error(`Falha ao baixar modelo MobileGaze (HTTP ${res.status})`);
    const bytes = new Uint8Array(await res.arrayBuffer());

    const tryProvider = async (backend: NeuralBackend): Promise<NeuralGaze> => {
      const session = await ort.InferenceSession.create(bytes, {
        executionProviders: [backend],
        graphOptimizationLevel: 'all',
      });
      const inputName = session.inputNames[0] ?? 'input';
      const yawName = session.outputNames[0] ?? 'yaw';
      const pitchName = session.outputNames[1] ?? 'pitch';
      // Warmup para validar suporte real aos operadores no backend escolhido
      const dummy = new ort.Tensor('float32', new Float32Array(3 * SIZE * SIZE), [1, 3, SIZE, SIZE]);
      const out = await session.run({ [inputName]: dummy });
      for (const k of Object.keys(out)) {
        const t = out[k] as ort.Tensor & { dispose?: () => void };
        t.dispose?.();
      }
      return new NeuralGaze(session, backend, inputName, yawName, pitchName);
    };

    if (await hasWebGpuAdapter()) {
      try {
        return await tryProvider('webgpu');
      } catch (err) {
        console.warn('MobileGaze WebGPU indisponível, usando WASM:', err);
      }
    }
    return await tryProvider('wasm');
  }

  async estimate(video: HTMLVideoElement, lm: NormalizedLandmark[]): Promise<NeuralGazeResult | null> {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh || lm.length < 468) return null;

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
    if (bw < 32 || bh < 32) return null;

    const side = Math.min(Math.max(bw, bh) * 1.18, Math.min(vw, vh));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const sx = Math.max(0, Math.min(vw - side, cx - side / 2));
    const sy = Math.max(0, Math.min(vh - side, cy - side / 2));

    const t0 = performance.now();
    this.ctx.drawImage(video, sx, sy, side, side, 0, 0, SIZE, SIZE);
    const img = this.ctx.getImageData(0, 0, SIZE, SIZE).data;

    const plane = SIZE * SIZE;
    const buf = this.buf;
    for (let i = 0, p = 0; i < plane; i++, p += 4) {
      buf[i] = LUT_R[img[p]];
      buf[plane + i] = LUT_G[img[p + 1]];
      buf[2 * plane + i] = LUT_B[img[p + 2]];
    }

    const tensor = new ort.Tensor('float32', buf, [1, 3, SIZE, SIZE]);
    const out = await this.session.run({ [this.inputName]: tensor });
    const yawData = out[this.yawName].data as Float32Array;
    const pitchData = out[this.pitchName].data as Float32Array;
    const yaw = decodeBins(yawData);
    const pitch = decodeBins(pitchData);
    for (const k of Object.keys(out)) {
      const t = out[k] as ort.Tensor & { dispose?: () => void };
      t.dispose?.();
    }
    const inferMs = performance.now() - t0;
    if (!Number.isFinite(yaw) || !Number.isFinite(pitch)) return null;
    return { yaw, pitch, inferMs, backend: this.backend };
  }

  async dispose(): Promise<void> {
    try {
      await this.session.release();
    } catch {
      /* ignora */
    }
  }
}
