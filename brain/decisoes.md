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
