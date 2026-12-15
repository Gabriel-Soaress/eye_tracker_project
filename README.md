# Olhar — Rastreamento ocular acessível

Protótipo que transforma a câmera frontal de um smartphone em um rastreador ocular, com processamento local (nenhuma imagem sai do aparelho).

**Fluxo:** Olhos → Câmera → IA (MediaPipe) → Features → Calibração (regressão) → Coordenadas X,Y.

🔗 **Demo:** https://gabriel-soaress.github.io/eye_tracker_project/

## Modos

| Modo | Onde abrir | O que faz |
|---|---|---|
| **PC + celular** | No computador | Mostra um QR code. O celular escaneia e vira o sensor; a calibração e o cursor ficam na tela do PC. |
| **Só celular** | No celular | Rastreamento, calibração e cursor no próprio celular. |
| **Sensor** | No celular | Aberto automaticamente pelo QR code (ou digitando o código). |

No PC, depois de calibrar: **Testar precisão** (erro médio, tremor, acerto em grade 3×3) e **Prancha de comunicação** (seleção por permanência do olhar + voz).

## Como usar (PC + celular)

1. Abra a demo no PC → **PC + celular**.
2. Escaneie o QR code com o Android (Chrome) e permita a câmera.
3. Apoie o celular de pé, logo abaixo do monitor, virado para o rosto (~50 cm). Boa luz no rosto.
4. No PC, clique em **Calibrar (9 pontos)** e olhe para cada ponto.
5. Não mova o celular depois de calibrar (se mover, recalibre).

## Estrutura

```
brain/              Contexto, pesquisa e decisões do projeto
app/                Web app (TypeScript + Vite)
  src/core/         camera, tracker (MediaPipe), features, regression, filter (One Euro),
                    engine, calibration, evaluation, net (WebRTC/PeerJS)
  src/ui/           telas: home, pc (screen), sensor, local, painel, prancha
```

## Desenvolvimento

```bash
cd app
npm install
npm run dev      # https://localhost:5173 (e https://<ip-do-pc>:5173 no celular, aceitando o certificado)
npm run build
```

O deploy no GitHub Pages é automático a cada push na `main` (GitHub Actions).
