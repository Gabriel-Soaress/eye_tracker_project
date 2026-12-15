// Prepara assets estáticos servidos do próprio site (mesma origem, sem CORS):
// 1. WebAssembly do MediaPipe
// 2. Binários WebAssembly/JSEP do ONNX Runtime Web (WebGPU + WASM)
// 3. Modelo neural MobileGaze (Apple MobileOne-S0, ~5 MB, licença MIT)
import { copyFileSync, cpSync, existsSync, mkdirSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// 1. MediaPipe WASM
const mpSrc = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const mpDst = resolve(root, 'public/mediapipe/wasm');
mkdirSync(mpDst, { recursive: true });
cpSync(mpSrc, mpDst, { recursive: true });
console.log('MediaPipe wasm copiado para public/mediapipe/wasm');

// 2. ONNX Runtime Web (asyncify usado por onnxruntime-web/webgpu para WebGPU + fallback WASM)
const ortSrc = resolve(root, 'node_modules/onnxruntime-web/dist');
const ortDst = resolve(root, 'public/ort');
rmSync(ortDst, { recursive: true, force: true });
mkdirSync(ortDst, { recursive: true });
const ortFiles = [
  'ort-wasm-simd-threaded.asyncify.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
];
for (const name of ortFiles) {
  const from = resolve(ortSrc, name);
  if (existsSync(from)) copyFileSync(from, resolve(ortDst, name));
}
console.log('ONNX Runtime wasm copiado para public/ort');

// 3. Modelo neural MobileGaze (gaze_mobileone_s0.onnx)
const modelDir = resolve(root, 'public/models');
const modelPath = resolve(modelDir, 'gaze_mobileone_s0.onnx');
mkdirSync(modelDir, { recursive: true });

const MIN_BYTES = 4_000_000;
const MODEL_URLS = [
  'https://huggingface.co/yakhyo/uniface-weights/resolve/main/gaze_mobileone_s0.onnx',
  'https://github.com/yakhyo/gaze-estimation/releases/download/weights/mobileone_s0_gaze.onnx',
];

async function ensureModel() {
  if (existsSync(modelPath) && statSync(modelPath).size >= MIN_BYTES) {
    console.log(`Modelo MobileGaze já presente (${(statSync(modelPath).size / 1e6).toFixed(2)} MB)`);
    return;
  }
  let lastErr;
  for (const url of MODEL_URLS) {
    try {
      console.log(`Baixando MobileGaze ONNX de ${url}…`);
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.byteLength < MIN_BYTES) throw new Error(`Arquivo pequeno demais (${buf.byteLength} bytes)`);
      const tmp = `${modelPath}.tmp`;
      writeFileSync(tmp, buf);
      renameSync(tmp, modelPath);
      console.log(`MobileGaze salvo em public/models/gaze_mobileone_s0.onnx (${(buf.byteLength / 1e6).toFixed(2)} MB)`);
      return;
    } catch (e) {
      lastErr = e;
      console.warn(`Falha ao baixar de ${url}:`, e.message);
      try {
        unlinkSync(`${modelPath}.tmp`);
      } catch {
        /* ok */
      }
    }
  }
  throw new Error(`Não foi possível baixar gaze_mobileone_s0.onnx: ${lastErr?.message}`);
}

await ensureModel();
