import type { GazeEngine } from './engine';
import type { Sample } from './regression';

export type CalibPoints = [number, number][];

const M = 0.08; // margem da borda
export const POINTS_9: CalibPoints = [
  [M, M], [0.5, M], [1 - M, M],
  [1 - M, 0.5], [0.5, 0.5], [M, 0.5],
  [M, 1 - M], [0.5, 1 - M], [1 - M, 1 - M],
];
export const POINTS_5: CalibPoints = [[0.5, 0.5], [M, M], [1 - M, M], [1 - M, 1 - M], [M, 1 - M]];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

/** Remove amostras com íris fora do padrão (MAD) — tira sacadas e piscadas parciais. */
function robust(samples: Sample[]): Sample[] {
  if (samples.length < 6) return samples;
  const keep = (k: number) => {
    const vals = samples.map((s) => s.f[k]);
    const med = median(vals);
    const mad = median(vals.map((x) => Math.abs(x - med))) || 1e-6;
    return (s: Sample) => Math.abs(s.f[k] - med) <= 3 * 1.4826 * mad;
  };
  const ku = keep(0), kv = keep(1);
  return samples.filter((s) => ku(s) && kv(s));
}

export interface CalibrationOptions {
  points: CalibPoints;
  settleMs?: number;
  collectMs?: number;
  onStatus?: (msg: string) => void;
}

export interface CalibrationResult {
  samples: number;
  weakPoints: number;
}

/**
 * Calibração por fixação: mostra pontos na tela (sem exigir toques) e coleta as features
 * enquanto o usuário olha para cada um. Treina o modelo do engine ao final.
 */
export async function runCalibration(engine: GazeEngine, opts: CalibrationOptions): Promise<CalibrationResult> {
  const settleMs = opts.settleMs ?? 800;
  const collectMs = opts.collectMs ?? 1200;

  const layer = document.createElement('div');
  layer.className = 'calib-layer';
  layer.innerHTML = `
    <div class="calib-msg">Olhe fixamente para cada ponto até ele sumir.<br/>Mantenha a cabeça o mais parada possível.</div>
    <div class="calib-dot"><span></span></div>`;
  document.body.appendChild(layer);
  const msg = layer.querySelector<HTMLDivElement>('.calib-msg')!;
  const dot = layer.querySelector<HTMLDivElement>('.calib-dot')!;

  const all: Sample[] = [];
  let weakPoints = 0;
  try {
    for (let c = 3; c > 0; c--) {
      opts.onStatus?.(`Calibração começa em ${c}…`);
      dot.style.left = '50%';
      dot.style.top = '50%';
      dot.dataset.count = String(c);
      await sleep(800);
    }
    msg.style.opacity = '0';
    delete dot.dataset.count;

    for (let i = 0; i < opts.points.length; i++) {
      const [px, py] = opts.points[i];
      opts.onStatus?.(`Calibrando ponto ${i + 1} de ${opts.points.length}`);
      dot.classList.remove('collecting');
      dot.style.left = `${px * 100}%`;
      dot.style.top = `${py * 100}%`;
      await sleep(settleMs);

      dot.classList.add('collecting');
      const pts: Sample[] = [];
      const off = engine.onFrame((f) => {
        if (f && f.ok) pts.push({ f: [...f.v], x: px, y: py });
      });
      await sleep(collectMs);
      off();
      const good = robust(pts);
      if (good.length < 6) weakPoints++;
      all.push(...good);
    }
  } finally {
    layer.remove();
  }

  if (all.length < 20) throw new Error('Não foi possível ver os olhos durante a calibração. Verifique a posição da câmera e a iluminação.');
  engine.calibrate(all);
  return { samples: all.length, weakPoints };
}
