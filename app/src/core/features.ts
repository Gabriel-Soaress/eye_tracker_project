import type { FaceLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';

/**
 * Vetor de características do olhar extraído de um quadro.
 * Ordem de `v` (ver FEATURE_NAMES):
 *  u     posição horizontal da íris dentro do olho (0 = canto esquerdo da imagem, 1 = canto direito), média dos dois olhos
 *  v     deslocamento vertical da íris em relação à linha dos cantos, normalizado pela largura do olho
 *  open  abertura da pálpebra (distância pálpebra superior–inferior / largura do olho)
 *  yaw, pitch, roll  rotação da cabeça (radianos)
 *  tx, ty, tz        posição da cabeça (unidades do MediaPipe, ~cm)
 */
export interface GazeFeatures {
  v: number[];
  /** Probabilidade de piscada (0–1). */
  blink: number;
  /** Quadro confiável para estimar o olhar (rosto presente e olhos abertos). */
  ok: boolean;
}

export const FEATURE_NAMES = ['u', 'v', 'open', 'yaw', 'pitch', 'roll', 'tx', 'ty', 'tz'] as const;

/**
 * Escala mínima de cada feature para a normalização da regressão.
 * Evita que pequenas variações de uma feature quase constante na calibração
 * (ex.: cabeça parada) sejam amplificadas e gerem saltos no uso.
 */
export const FEATURE_MIN_SCALE = [0.01, 0.01, 0.02, 0.04, 0.04, 0.04, 0.8, 0.8, 1.5];

// Índices do Face Landmarker (478 pontos). "A" = canto à esquerda na imagem, "B" = canto à direita.
const EYE_1 = { a: 33, b: 133, top: 159, bottom: 145, iris: 468 }; // olho que aparece à esquerda na imagem
const EYE_2 = { a: 362, b: 263, top: 386, bottom: 374, iris: 473 }; // olho que aparece à direita na imagem

interface EyeIdx { a: number; b: number; top: number; bottom: number; iris: number }

function eyeFeatures(lm: NormalizedLandmark[], idx: EyeIdx, w: number, h: number) {
  const p = (i: number) => ({ x: lm[i].x * w, y: lm[i].y * h });
  const a = p(idx.a), b = p(idx.b), t = p(idx.top), bo = p(idx.bottom), c = p(idx.iris);
  const ax = b.x - a.x, ay = b.y - a.y;
  const len = Math.hypot(ax, ay) || 1;
  const ux = ax / len, uy = ay / len;
  const u = ((c.x - a.x) * ux + (c.y - a.y) * uy) / len;
  const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
  // perpendicular (eixo rotacionado +90°, aponta para baixo na imagem)
  const v = ((c.x - mx) * -uy + (c.y - my) * ux) / len;
  const open = Math.hypot(t.x - bo.x, t.y - bo.y) / len;
  return { u, v, open };
}

function headPose(m: number[]) {
  // matriz 4x4 em ordem column-major: m[col*4 + row]
  const r00 = m[0], r10 = m[1], r20 = m[2], r21 = m[6], r22 = m[10];
  const yaw = Math.asin(Math.max(-1, Math.min(1, -r20)));
  const pitch = Math.atan2(r21, r22);
  const roll = Math.atan2(r10, r00);
  return { yaw, pitch, roll, tx: m[12], ty: m[13], tz: m[14] };
}

export function extractFeatures(res: FaceLandmarkerResult, w: number, h: number): GazeFeatures | null {
  const lm = res.faceLandmarks?.[0];
  if (!lm || lm.length < 478) return null;
  const e1 = eyeFeatures(lm, EYE_1, w, h);
  const e2 = eyeFeatures(lm, EYE_2, w, h);

  let blink = 0;
  const cats = res.faceBlendshapes?.[0]?.categories;
  if (cats) {
    for (const c of cats) {
      if (c.categoryName === 'eyeBlinkLeft' || c.categoryName === 'eyeBlinkRight') blink = Math.max(blink, c.score);
    }
  }

  const mat = res.facialTransformationMatrixes?.[0]?.data;
  const pose = mat ? headPose(Array.from(mat)) : { yaw: 0, pitch: 0, roll: 0, tx: 0, ty: 0, tz: 0 };

  const v = [
    (e1.u + e2.u) / 2,
    (e1.v + e2.v) / 2,
    (e1.open + e2.open) / 2,
    pose.yaw, pose.pitch, pose.roll,
    pose.tx, pose.ty, pose.tz,
  ];
  const ok = blink < 0.6 && v.every(Number.isFinite);
  return { v, blink, ok };
}
