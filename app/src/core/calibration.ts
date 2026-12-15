import type { GazeEngine } from './engine';
import type { Sample } from './regression';

export type CalibPoints = [number, number][];
export type CalibPresetCount = 5 | 9 | 13 | 16 | 25;

function gridSerpentine(xs: number[], ys: number[]): CalibPoints {
  const pts: CalibPoints = [];
  ys.forEach((y, row) => {
    const line = row % 2 === 0 ? xs : [...xs].reverse();
    for (const x of line) pts.push([x, y]);
  });
  return pts;
}

export const POINTS_5: CalibPoints = [[0.5, 0.5], [0.07, 0.07], [0.93, 0.07], [0.93, 0.93], [0.07, 0.93]];
export const POINTS_9: CalibPoints = gridSerpentine([0.07, 0.5, 0.93], [0.07, 0.5, 0.93]);
export const POINTS_13: CalibPoints = [
  [0.07, 0.07], [0.5, 0.07], [0.93, 0.07],
  [0.72, 0.28], [0.28, 0.28],
  [0.07, 0.5], [0.5, 0.5], [0.93, 0.5],
  [0.72, 0.72], [0.28, 0.72],
  [0.07, 0.93], [0.5, 0.93], [0.93, 0.93],
];
export const POINTS_16: CalibPoints = gridSerpentine([0.06, 0.35, 0.65, 0.94], [0.06, 0.35, 0.65, 0.94]);
export const POINTS_25: CalibPoints = gridSerpentine([0.06, 0.28, 0.5, 0.72, 0.94], [0.06, 0.28, 0.5, 0.72, 0.94]);

export const CALIB_PRESETS: Record<CalibPresetCount, { points: CalibPoints; settleMs: number; collectMs: number }> = {
  5: { points: POINTS_5, settleMs: 700, collectMs: 1100 },
  9: { points: POINTS_9, settleMs: 700, collectMs: 1100 },
  13: { points: POINTS_13, settleMs: 550, collectMs: 900 },
  16: { points: POINTS_16, settleMs: 550, collectMs: 900 },
  25: { points: POINTS_25, settleMs: 450, collectMs: 750 },
};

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
  points: number;
  cvErrorPct: number;
}

/**
 * Calibração por fixação: mostra pontos na tela (sem exigir toques) e coleta as features
 * enquanto o usuário olha para cada um. Treina o modelo do engine ao final.
 */
export async function runCalibration(engine: GazeEngine, opts: CalibrationOptions): Promise<CalibrationResult> {
  const settleMs = opts.settleMs ?? 550;
  const collectMs = opts.collectMs ?? 900;

  const layer = document.createElement('div');
  layer.className = 'calib-layer';
  layer.innerHTML = `
    <div class="calib-progress"></div>
    <div class="calib-msg">Olhe fixamente para cada ponto até ele diminuir.<br/>Mantenha a cabeça o mais parada possível.</div>
    <div class="calib-dot"><span></span></div>`;
  document.body.appendChild(layer);
  const progress = layer.querySelector<HTMLDivElement>('.calib-progress')!;
  const msg = layer.querySelector<HTMLDivElement>('.calib-msg')!;
  const dot = layer.querySelector<HTMLDivElement>('.calib-dot')!;
  dot.style.setProperty('--collect-ms', `${collectMs}ms`);

  let cancelled = false;
  let cancelWake: (() => void) | null = null;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      cancelled = true;
      cancelWake?.();
    }
  };
  addEventListener('keydown', onKey);

  const wait = (ms: number) =>
    new Promise<void>((resolve) => {
      if (cancelled) {
        resolve();
        return;
      }
      const id = setTimeout(() => {
        cancelWake = null;
        resolve();
      }, ms);
      cancelWake = () => {
        clearTimeout(id);
        cancelWake = null;
        resolve();
      };
    });

  const all: Sample[] = [];
  let weakPoints = 0;
  try {
    for (let c = 3; c > 0; c--) {
      if (cancelled) throw new Error('Calibração cancelada.');
      progress.textContent = `Iniciando em ${c}… · Esc para cancelar`;
      opts.onStatus?.(`Calibração começa em ${c}…`);
      dot.style.left = '50%';
      dot.style.top = '50%';
      dot.dataset.count = String(c);
      await wait(750);
    }
    msg.style.opacity = '0';
    delete dot.dataset.count;

    for (let i = 0; i < opts.points.length; i++) {
      if (cancelled) throw new Error('Calibração cancelada.');
      const [px, py] = opts.points[i];
      progress.textContent = `Ponto ${i + 1} / ${opts.points.length} · Esc para cancelar`;
      opts.onStatus?.(`Calibrando ponto ${i + 1} de ${opts.points.length}`);
      dot.classList.remove('collecting');
      dot.style.left = `${px * 100}%`;
      dot.style.top = `${py * 100}%`;
      await wait(settleMs);
      if (cancelled) throw new Error('Calibração cancelada.');

      dot.classList.add('collecting');
      const pts: Sample[] = [];
      const off = engine.onFrame((f) => {
        if (f && f.ok) pts.push({ f: [...f.v], x: px, y: py, group: i });
      });
      await wait(collectMs);
      off();
      if (cancelled) throw new Error('Calibração cancelada.');

      const good = robust(pts);
      if (good.length < 4) weakPoints++;
      all.push(...good);
    }
  } finally {
    removeEventListener('keydown', onKey);
    layer.remove();
  }

  if (all.length < 20) throw new Error('Não foi possível ver os olhos durante a calibração. Verifique a posição da câmera e a iluminação.');
  engine.calibrate(all);
  return {
    samples: all.length,
    weakPoints,
    points: opts.points.length,
    cvErrorPct: engine.model.cvErrorPct,
  };
}
