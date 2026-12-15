# Pesquisa — Rastreamento ocular com câmera RGB comum

Levantamento enxuto e direcionado para a Fase 1 (protótipo web). Foco: o que adotar agora e o que fica para depois.

## Referências principais

| Referência | O que é | Uso no projeto |
|---|---|---|
| **MediaPipe Face Landmarker** (Google) | Modelo pré-treinado que entrega 478 pontos faciais, incluindo 10 pontos de íris, *blendshapes* (ex.: piscada) e matriz de pose da cabeça. Roda no navegador via WebAssembly/GPU. | **Adotado na Fase 1** como detector de rosto, olhos e íris. |
| **WebGazer.js** (Brown University) | Rastreador de olhar no navegador com regressão (ridge) calibrada por cliques/olhares. | Referência de abordagem: features dos olhos + regressão personalizada. Não usamos a biblioteca diretamente para manter controle do pipeline. |
| **GazeCapture / iTracker** (MIT, 2016) | Dataset de ~1.400 pessoas usando iPhone/iPad e CNN que estima o ponto na tela. Erro típico ~1,7–2,5 cm no celular. | Referência de precisão alcançável com câmera frontal. Candidato para modelo neural na Fase 2. |
| **MPIIGaze / ETH-XGaze / L2CS-Net / GazeTR** | Datasets e modelos de estimativa de direção do olhar (ângulos) a partir de imagem RGB. | Candidatos para melhorar precisão e robustez a movimento de cabeça na Fase 2. |
| **Filtro One Euro** (Casiez et al., 2012) | Filtro passa-baixa adaptativo: suaviza muito quando parado, pouco quando em movimento rápido. | **Adotado** para estabilizar o cursor com baixa latência. |
| **Seleção por permanência (*dwell*)** | Selecionar um item mantendo o olhar sobre ele por um tempo (ex.: 1 s). Padrão em comunicação alternativa. | **Adotado** na interface de demonstração. |

## Abordagem adotada na Fase 1

1. **Detecção:** MediaPipe Face Landmarker (íris + cantos e pálpebras + pose da cabeça).
2. **Features geométricas:** posição normalizada da íris no olho (horizontal e vertical), abertura da pálpebra, ângulos e posição da cabeça.
3. **Mapeamento:** regressão ridge com termos quadráticos, treinada na calibração de cada usuário.
4. **Estabilização:** filtro One Euro + descarte de quadros com baixa confiança (piscada, rosto perdido).

## Expectativa de precisão

- Câmeras RGB sem infravermelho + regressão geométrica: erro típico de **2–5° de ângulo visual**. Em um monitor a ~60 cm isso equivale a ~2–5 cm.
- Na prática, é suficiente para selecionar **regiões grandes** (grades 2×3 a 4×4), o que já permite comunicação por pranchas.

## Para fases seguintes

- Modelo neural de olhar (L2CS-Net / tipo iTracker) rodando no aparelho, com ajuste fino pela calibração.
- Compensação explícita de movimento de cabeça (modelo 3D do olho).
- Recalibração contínua e implícita (aprender durante o uso com seleções confirmadas).
- Agente local no Windows para controlar o mouse real (nível B).
