# Progresso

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
