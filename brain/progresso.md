# Progresso

## 15/12/2026 — Correção de desempenho no celular (v0.3.1)

**Corrigido**
- **MobileGaze movido para Web Worker dedicado (`neuralWorker.ts`)** e carregado **sob demanda** (desligado por padrão em modo rápido 30 fps), com intervalo adaptativo (`max(90ms, inferMs * 1.5)`), eliminando o travamento da thread principal e o download imediato de 28,7 MB de WASM.
- **Câmera 720p + canvas de debug limitado a 480 px** (redução de ~9× no custo de desenho do overlay no celular).
- **Anti-travamento na piscada:** removido o congelamento incondicional em `GazeEngine` e adicionado timeout rígido de `500 ms` no travamento de piscadela do `GazeClicker`, além de estabilidade padrão ajustada para `0.45`.

## 15/12/2026 — Fase 1/2: IA Neural MobileGaze (ONNX/WebGPU) + conforto e estabilidade (v0.3)

**Entregue**
- **Modelo neural de olhar no navegador (`NeuralGaze`):** integração do **MobileGaze (`gaze_mobileone_s0.onnx`, ~5 MB, licença MIT)** rodando localmente via `onnxruntime-web/webgpu` (com warmup automático e fallback transparente para WASM). Recorta o rosto diretamente do vídeo 1080p em alta resolução (antes do downscale do MediaPipe) de forma assíncrona, mantendo os 30 FPS da detecção de piscada.
- **Desacoplamento cabeça × olho + Modo Híbrido:** remoção dos 6 parâmetros ruidosos de pose da regressão de olho puro; agora o usuário escolhe entre **Olho + Cabeça (confortável)** (usa apenas `yaw` e `pitch` naturais junto com olho + rede neural) ou **Só Olhos (cabeça parada)**, com re-ajuste instantâneo sem precisar recalibrar.
- **Calibração contínua (*Smooth Pursuit*):** nova calibração padrão (~16 s) acompanhando uma bolinha suave que percorre perímetro e quadrantes internos (16 regiões 4×4) com compensação de latência visual humana (120 ms) — mantendo pontos fixos (5/9/13/16/25) como alternativa.
- **Filtro I-VT (Fixação vs. Sacada):** pré-filtro mediana de 3 quadros + zona morta firme durante fixação + liberação rápida em sacadas (elimina efeito "arrastar na lama").
- **Snap magnético real nos botões:** margem de 32 px + histerese de saída de 18 px + atração visual suave do cursor para o centro do alvo (toggle `Ímã nos botões`).
- **Captura aprimorada:** câmera frontal solicitada em até 1080p com controle de zoom quando suportado pelo aparelho.

## 15/12/2026 — Fase 1: calibração ampliada, clique pelo olhar e área de teste (v0.2)

**Entregue**
- **Calibração ampliada:** presets de **5, 9, 13, 16 (padrão) e 25 pontos** em ordem serpentina, com barra de progresso e cancelamento via `Esc`.
- **Modelo mais preciso:** adição de *blendshapes* de direção do olhar (`lookX`, `lookY`, totalizando 11 features), ponderação igual por ponto de calibração e seleção automática de regularização via *Leave-One-Point-Out CV* (mostrando erro estimado pós-calibração).
- **Clique pelo olhar (`GazeClicker`):**
  - **Manter parado (dwell):** tempo configurável (0,5–2,0 s), anel de progresso no cursor e nos botões, tolerância a piscadas rápidas e margem magnética de 16 px.
  - **Piscar um olho (wink):** detecção unilateral configurável (qualquer olho, esquerdo ou direito), exigindo assimetria entre os olhos + retenção mínima (180 ms) e travamento da posição do cursor antes do início da piscadela (*anti-drift*).
  - Modos combináveis (**Parado ou piscar**, **Manter parado**, **Piscar um olho**, **Desativado**), com medidores ao vivo `E` / `D` e feedback sonoro/onda visual.
- **Área de botões pós-calibração (`playground`):** grade 3×3 (Contador, Luz, Bip, cores do tema, Modo alvo com acertos e tempo médio de reação, Falar "Olá!", Zerar) exibida automaticamente após calibrar e com opção em **tela cheia**, além de integração da Prancha de comunicação com o `GazeClicker`.

## 15/12/2026 — Fase 1: protótipo web (v0.1)

**Entregue**
- Web app `app/` (TypeScript + Vite) publicado via GitHub Pages.
- Modo **PC + celular**: o PC mostra um QR code, o celular vira o sensor (WebRTC P2P via PeerJS) e envia só features numéricas (~30/s).
- Modo **Só celular**: tudo no próprio aparelho.
- Pipeline: MediaPipe Face Landmarker (íris + pose + piscada) → features geométricas (posição da íris no olho, abertura da pálpebra, pose da cabeça) → regressão ridge com termos quadráticos → filtro One Euro → cursor.
- Calibração por fixação de 9 ou 5 pontos (sem toque), com descarte robusto de amostras (MAD).
- Teste de precisão: erro médio (px e % da diagonal), tremor, acerto em grade 3×3, % de quadros confiáveis.
- Prancha de comunicação 2×3 com seleção por permanência (1,3 s) e voz (pt-BR).
- Indicador de confiança (rosto perdido / piscada) e controle de suavização.

**A validar com testes reais**
- Precisão e estabilidade no Android com o celular abaixo do monitor.
- Latência da rede (exibida no PC) e fps do sensor.
- Robustez a luz e a pequenos movimentos de cabeça.

**Próximos passos candidatos**
- Ajustar features/regularização com dados reais do teste.
- Recalibração rápida/implícita e salvar calibração.
- Nível B: agente local no Windows para mover o mouse real.
- Modelo neural de olhar (Fase 2).
