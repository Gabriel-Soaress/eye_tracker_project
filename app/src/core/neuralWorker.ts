import * as ort from 'onnxruntime-web/webgpu';

export type NeuralBackend = 'webgpu' | 'wasm';

interface InitMsg {
  type: 'init';
  ortPath: string;
  modelUrl: string;
}

interface RunMsg {
  type: 'run';
  /** Float32Array NCHW [1, 3, 448, 448] transferido sem cópia */
  data: Float32Array;
}

type InMsg = InitMsg | RunMsg;

const SIZE = 448;
const BINS = 90;
const BIN_WIDTH = 4;
const ANGLE_OFFSET = 180;
const DEG2RAD = Math.PI / 180;

let session: ort.InferenceSession | null = null;
let backend: NeuralBackend = 'wasm';
let inputName = 'input';
let yawName = 'yaw';
let pitchName = 'pitch';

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

async function init(ortPath: string, modelUrl: string) {
  ort.env.wasm.wasmPaths = ortPath;
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.proxy = false;

  const res = await fetch(modelUrl);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());

  const tryProvider = async (prov: NeuralBackend) => {
    const s = await ort.InferenceSession.create(bytes, {
      executionProviders: [prov],
      graphOptimizationLevel: 'all',
    });
    const inName = s.inputNames[0] ?? 'input';
    const yName = s.outputNames[0] ?? 'yaw';
    const pName = s.outputNames[1] ?? 'pitch';
    const dummy = new ort.Tensor('float32', new Float32Array(3 * SIZE * SIZE), [1, 3, SIZE, SIZE]);
    const out = await s.run({ [inName]: dummy });
    for (const k of Object.keys(out)) (out[k] as ort.Tensor & { dispose?: () => void }).dispose?.();
    session = s;
    backend = prov;
    inputName = inName;
    yawName = yName;
    pitchName = pName;
  };

  if (await hasWebGpuAdapter()) {
    try {
      await tryProvider('webgpu');
      return;
    } catch {
      /* cai para WASM */
    }
  }
  await tryProvider('wasm');
}

self.onmessage = async (ev: MessageEvent<InMsg>) => {
  const msg = ev.data;
  if (msg.type === 'init') {
    try {
      await init(msg.ortPath, msg.modelUrl);
      self.postMessage({ type: 'ready', backend });
    } catch (e) {
      self.postMessage({ type: 'error', message: (e as Error).message });
    }
    return;
  }
  if (msg.type === 'run' && session) {
    try {
      const t0 = performance.now();
      const tensor = new ort.Tensor('float32', msg.data, [1, 3, SIZE, SIZE]);
      const out = await session.run({ [inputName]: tensor });
      const yaw = decodeBins(out[yawName].data as Float32Array);
      const pitch = decodeBins(out[pitchName].data as Float32Array);
      for (const k of Object.keys(out)) (out[k] as ort.Tensor & { dispose?: () => void }).dispose?.();
      const inferMs = performance.now() - t0;
      self.postMessage({ type: 'result', yaw, pitch, inferMs, backend });
    } catch (e) {
      self.postMessage({ type: 'run-error', message: (e as Error).message });
    }
  }
};
