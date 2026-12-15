# Olhar — Rastreamento ocular acessível

Protótipo que transforma a câmera frontal de um smartphone em um rastreador ocular, com processamento local (nenhuma imagem sai do aparelho).

**Fluxo:** Olhos → Câmera (até 1080p) → IA (MediaPipe + MobileGaze ONNX em WebGPU/WASM) → Calibração (Smooth Pursuit ou pontos) → Filtro I-VT + Snap → Coordenadas X,Y e Cliques.

🔗 **Demo:** https://gabriel-soaress.github.io/eye_tracker_project/

## Modos

| Modo | Onde abrir | O que faz |
|---|---|---|
| **PC + celular** | No computador | Mostra um QR code. O celular escaneia e vira o sensor; a calibração, o cursor e os botões ficam na tela do PC. |
| **Só celular** | No celular | Rastreamento, calibração e cursor no próprio celular. |
| **Sensor** | No celular | Aberto automaticamente pelo QR code (ou digitando o código). |

## Recursos (v0.3)

- **IA Neural local (`MobileGaze`):** rede neural `gaze_mobileone_s0.onnx` (~5 MB, MIT) rodando no navegador via ONNX Runtime Web (WebGPU com fallback para WASM) junto ao MediaPipe.
- **Modos de mira:** **Olho + Cabeça (confortável)** ou **Só Olhos (cabeça parada)**, trocáveis sem recalibrar.
- **Calibração:** **Acompanhamento suave (*Smooth Pursuit*, ~16 s)** ou **Pontos fixos** (5, 9, 13, 16 ou 25 pontos).
- **Clique pelo olhar:** **Manter parado (*dwell*)**, **Piscar um olho (*wink*, com anti-drift)** ou **Ambos**.
- **Estabilidade:** filtro I-VT (trava firme na fixação e libera rápido em sacadas) + **Ímã nos botões** (snap magnético com histerese).
- **Testes pós-calibração:** área 3×3 de botões interativos (incluindo **Modo alvo** e tela cheia), **Testar precisão** e **Prancha de comunicação** com voz (pt-BR).

## Como usar (PC + celular)

1. Abra a demo no PC → **PC + celular**.
2. Escaneie o QR code com o Android (Chrome) e permita a câmera (aguarde o badge `IA Neural (MobileGaze)` ficar pronto).
3. Apoie o celular de pé, logo abaixo do monitor, virado para o rosto (~50 cm), com boa luz no rosto (use o controle de zoom se disponível).
4. No PC, escolha o modo de mira (**Olho + Cabeça** ou **Só Olhos**) e clique em **Calibração suave (~16 s)**.
5. Teste os botões que aparecem abaixo ou abra **Botões em tela cheia** / **Prancha de comunicação**.

## Estrutura

```
brain/              Contexto, pesquisa, decisões e progresso do projeto
app/                Web app (TypeScript + Vite)
  scripts/          prepare-assets.mjs (copia WASM do MediaPipe/ORT e baixa MobileGaze ONNX)
  src/core/         camera, neuralGaze (ONNX/WebGPU), tracker (MediaPipe), features,
                    regression (LOPO-CV), filter (I-VT), engine, clicker, calibration,
                    evaluation, net (WebRTC/PeerJS)
  src/ui/           telas: home, pc (screen), sensor, local, painel, playground, prancha
```

## Desenvolvimento

```bash
cd app
npm install
npm run dev      # https://localhost:5173 (e https://<ip-do-pc>:5173 no celular, aceitando o certificado)
npm run build
```

O deploy no GitHub Pages é automático a cada push na `main` (GitHub Actions).
