// Copia os arquivos WebAssembly do MediaPipe para public/, para servirmos
// tudo do próprio site (sem depender de CDN e sem divergência de versão).
import { cpSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm');
const dst = resolve(root, 'public/mediapipe/wasm');
mkdirSync(dst, { recursive: true });
cpSync(src, dst, { recursive: true });
console.log('MediaPipe wasm copiado para public/mediapipe/wasm');
