import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// base relativa: funciona tanto no GitHub Pages (/eye_tracker_project/) quanto localmente.
// HTTPS no dev: a câmera do navegador só funciona em contexto seguro (necessário para testar no celular pela rede local).
export default defineConfig(({ command, isPreview }) => ({
  base: './',
  plugins: command === 'serve' && !isPreview ? [basicSsl()] : [],
  optimizeDeps: { exclude: ['onnxruntime-web', 'onnxruntime-web/webgpu'] },
  assetsInclude: ['**/*.onnx'],
  worker: { format: 'es' },
  server: { host: true, port: 5173 },
  build: { target: 'es2022', outDir: 'dist' },
}));
