# Decisões do projeto

Registro das decisões técnicas e do motivo de cada uma.

## Fase 1 — Protótipo web (dez/2026)

| Decisão | Escolha | Motivo |
|---|---|---|
| Plataforma | Web app aberto por link (HTTPS) | Sem instalação; roda em Android e PC; ideal para validar rápido. |
| Stack | TypeScript + Vite (sem framework) | Leve, rápido, publica como site estático. |
| Repositório | https://github.com/Gabriel-Soaress/eye_tracker_project | Definido pelo usuário. |
| Hospedagem | GitHub Pages (via GitHub Actions) | Gratuito, HTTPS (obrigatório para câmera). |
| Dispositivo de teste | Android (Chrome) | Definido pelo usuário. |
| Detecção | MediaPipe Face Landmarker | Pré-treinado, roda local no navegador, entrega íris e pose. |
| Estimativa | Features geométricas + regressão ridge calibrada | Simples, rápida, personalizada. Base antes de redes neurais. |
| Suavização | Filtro One Euro | Estabilidade com baixa latência. |
| Modo dois canais | Celular = sensor; PC = tela e reação. Conexão WebRTC P2P (PeerJS), pareamento por QR code | Validar já o cenário "celular como sensor externo do computador". |
| Calibração no modo dois canais | Feita na **tela do PC**; o modelo roda no PC | O olhar aponta para o monitor; o celular só envia features (sem imagens). |
| Reação no PC | Nível A primeiro: cursor e prancha de comunicação no navegador | Nível B (mouse real do Windows) vem depois de validar. |
| Privacidade | Nenhuma imagem sai do celular; só números (features) trafegam | Princípio de privacidade do projeto. |
| Calibração v0.2 | Presets de 5, 9, 13, 16 (padrão) e 25 pontos + *blendshapes* `lookX`/`lookY` + LOPO-CV | Mais pontos e validação cruzada reduzem erro sistemático e evitam sobreajuste. |
| Clique pelo olhar | Fixação (dwell) + piscadela unilateral (wink) com *anti-drift* e exigência de assimetria | Permite testar os dois métodos; assimetria + travamento de posição evitam falsos cliques ao piscar normal ou olhar para baixo. |
| Área pós-calibração | Grade 3×3 de botões (`data-gaze-click`) embutida e em tela cheia, incluindo Modo alvo | Isola botões de teste dos controles de configuração, evitando cliques acidentais. |
| Modelo neural v0.3 | MobileGaze (`gaze_mobileone_s0.onnx`, ~5 MB, MIT) via `onnxruntime-web/webgpu` (fallback WASM, `numThreads=1`) | Captura aparência dos olhos em alta resolução no navegador (WebGPU/WASM), sem depender de servidor nem COOP/COEP no GitHub Pages. |
| Modo de mira v0.3 | Desacoplar pose de cabeça; oferecer **Olho + Cabeça (híbrido)** e **Só Olhos** com re-fit instantâneo | Elimina pesos espúrios da cabeça parada na regressão e reduz drasticamente o esforço ocular. |
| Estabilidade e calibração v0.3 | Filtro I-VT (fixação/sacada), snap magnético (32 px + histerese 18 px) e calibração contínua *Smooth Pursuit* (~16 s) | Evita cursor tremido ou arrastado e reduz fadiga na calibração. |
