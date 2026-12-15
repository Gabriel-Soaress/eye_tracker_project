import type { GazeEngine, RawCalibSample, TrackMode } from './engine';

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

/** Remove amostras fora do padrão (MAD) na íris (u, v) — tira sacadas e piscadas parciais. */
function robust(samples: RawCalibSample[]): RawCalibSample[] {
  if (samples.length < 6) return samples;
  const keep = (k: number) => {
    const vals = samples.map((s) => s.features.v[k]);
    const med = median(vals);
    const mad = median(vals.map((x) => Math.abs(x - med))) || 1e-6;
    return (s: RawCalibSample) => Math.abs(s.features.v[k] - med) <= 3 * 1.4826 * mad;
  };
  const ku = keep(0), kv = keep(1);
  return samples.filter((s) => ku(s) && kv(s));
}

export interface CalibrationOptions {
  points: CalibPoints;
  settleMs?: number;
  collectMs?: number;
  trackMode?: TrackMode;
  onStatus?: (msg: string) => void;
}

export interface CalibrationResult {
  samples: number;
  weakPoints: number;
  points: number;
  cvErrorPct: number;
  usesNeural: boolean;
  kind: 'points' | 'pursuit';
}

const hintForMode = (mode: TrackMode | undefined, pursuit: boolean) =>
  mode === 'eye'
    ? pursuit
      ? 'Acompanhe a bolinha só com os olhos.<br/>Mantenha a cabeça parada.'
      : 'Olhe fixamente para cada ponto só com os olhos.<br/>Mantenha a cabeça parada.'
    : pursuit
      ? 'Acompanhe a bolinha naturalmente.<br/>Pode virar levemente a cabeça junto com os olhos.'
      : 'Olhe para cada ponto de forma natural.<br/>Pode mexer levemente a cabeça se ficar mais confortável.';

/**
 * Calibração por pontos fixos: mostra pontos na tela (sem exigir toques) e coleta as features
 * enquanto o usuário olha para cada um. Treina o modelo do engine ao final.
 */
export async function runCalibration(engine: GazeEngine, opts: CalibrationOptions): Promise<CalibrationResult> {
  const settleMs = opts.settleMs ?? 550;
  const collectMs = opts.collectMs ?? 900;

  const layer = document.createElement('div');
  layer.className = 'calib-layer';
  layer.innerHTML = `
    <div class="calib-progress"></div>
    <div class="calib-msg">${hintForMode(opts.trackMode ?? engine.mode, false)}</div>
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

  const all: RawCalibSample[] = [];
  let weakPoints = 0;
  try {
    for (let c = 3; c > 0; c--) {
      if (cancelled) throw new Error('Calibração cancelada.');
      progress.textContent = `Iniciando em ${c}… · Esc para cancelar`;
      opts.onStatus?.(`Calibração começa em ${c}…`);
      dot.style.left = '50%';
      dot.style.top = '50%';
      dot.dataset.count = String(c);
      await wait(700);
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
      const pts: RawCalibSample[] = [];
      const off = engine.onFrame((f) => {
        if (f && f.ok) {
          pts.push({
            features: { ...f, v: [...f.v], head: [...f.head] as typeof f.head },
            x: px,
            y: py,
            group: i,
          });
        }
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
  engine.calibrateRaw(all);
  return {
    samples: all.length,
    weakPoints,
    points: opts.points.length,
    cvErrorPct: engine.model.cvErrorPct,
    usesNeural: engine.usesNeural,
    kind: 'points',
  };
}

// Waypoints da calibração Smooth Pursuit (perímetro + 4 quadrantes internos + centro = cobre 16/16 células 4×4).
const PURSUIT_WAYPOINTS: CalibPoints = [
  [0.5, 0.5],
  [0.06, 0.06], [0.5, 0.06], [0.94, 0.06],
  [0.94, 0.5], [0.94, 0.94], [0.5, 0.94],
  [0.06, 0.94], [0.06, 0.5],
  [0.28, 0.28], [0.72, 0.28], [0.72, 0.72], [0.28, 0.72],
  [0.5, 0.5],
];

/** Suavização Chaikin (arredonda cantos sem sair da área útil da tela). */
function smoothPolyline(pts: CalibPoints, passes = 2): CalibPoints {
  let cur = pts;
  for (let p = 0; p < passes; p++) {
    const next: CalibPoints = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const [x0, y0] = cur[i];
      const [x1, y1] = cur[i + 1];
      next.push([0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1]);
      next.push([0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1]);
    }
    next.push(cur[cur.length - 1]);
    cur = next;
  }
  return cur;
}

function buildArcPath(pts: CalibPoints) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = cum[cum.length - 1] || 1;
  const sampleAt = (u: number): [number, number] => {
    const clamped = Math.max(0, Math.min(1, u));
    const target = clamped * total;
    let lo = 0, hi = cum.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= target) lo = mid;
      else hi = mid;
    }
    const seg = cum[hi] - cum[lo] || 1;
    const f = (target - cum[lo]) / seg;
    return [
      pts[lo][0] + f * (pts[hi][0] - pts[lo][0]),
      pts[lo][1] + f * (pts[hi][1] - pts[lo][1]),
    ];
  };
  return { pts, sampleAt };
}

/**
 * Calibração por acompanhamento contínuo (Smooth Pursuit):
 * uma bolinha percorre toda a tela suavemente por ~16 s enquanto coleta amostras em todas
 * as 16 regiões (4×4), compensando a latência visual humana (~120 ms).
 */
export async function runSmoothPursuitCalibration(
  engine: GazeEngine,
  opts: { durationMs?: number; trackMode?: TrackMode; onStatus?: (msg: string) => void } = {},
): Promise<CalibrationResult> {
  const durationMs = opts.durationMs ?? 16000;
  const lagMs = 120;
  const path = buildArcPath(smoothPolyline(PURSUIT_WAYPOINTS, 2));

  const W = innerWidth, H = innerHeight;
  const svgPoints = path.pts.map(([x, y]) => `${(x * W).toFixed(1)},${(y * H).toFixed(1)}`).join(' ');

  const layer = document.createElement('div');
  layer.className = 'calib-layer';
  layer.innerHTML = `
    <svg class="calib-trail" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <polyline points="${svgPoints}" fill="none" stroke="rgba(56,189,248,0.16)" stroke-width="3" stroke-dasharray="6 10" stroke-linecap="round"/>
    </svg>
    <div class="calib-progress"></div>
    <div class="calib-msg">${hintForMode(opts.trackMode ?? engine.mode, true)}</div>
    <div class="calib-dot pursuit"><span></span></div>`;
  document.body.appendChild(layer);
  const progress = layer.querySelector<HTMLDivElement>('.calib-progress')!;
  const msg = layer.querySelector<HTMLDivElement>('.calib-msg')!;
  const dot = layer.querySelector<HTMLDivElement>('.calib-dot')!;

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

  const cells = new Map<number, RawCalibSample[]>();
  try {
    dot.style.left = '50%';
    dot.style.top = '50%';
    for (let c = 3; c > 0; c--) {
      if (cancelled) throw new Error('Calibração cancelada.');
      progress.textContent = `Acompanhamento suave começa em ${c}… · Esc para cancelar`;
      opts.onStatus?.(`Calibração suave em ${c}…`);
      dot.dataset.count = String(c);
      await wait(650);
    }
    delete dot.dataset.count;
    msg.style.opacity = '0';

    const startAt = performance.now();
    const off = engine.onFrame((f, t) => {
      if (!f || !f.ok) return;
      const elapsed = t - startAt;
      if (elapsed < 350 || elapsed > durationMs + lagMs) return;
      const [px, py] = path.sampleAt((elapsed - lagMs) / durationMs);
      const col = Math.min(3, Math.max(0, Math.floor(px * 4)));
      const row = Math.min(3, Math.max(0, Math.floor(py * 4)));
      const group = row * 4 + col;
      let arr = cells.get(group);
      if (!arr) {
        arr = [];
        cells.set(group, arr);
      }
      arr.push({
        features: { ...f, v: [...f.v], head: [...f.head] as typeof f.head },
        x: px,
        y: py,
        group,
      });
    });

    await new Promise<void>((resolve) => {
      let rafId = 0;
      const finish = () => {
        cancelAnimationFrame(rafId);
        cancelWake = null;
        resolve();
      };
      cancelWake = finish;
      const tick = () => {
        if (cancelled) {
          finish();
          return;
        }
        const elapsed = performance.now() - startAt;
        const u = Math.min(1, elapsed / durationMs);
        const [x, y] = path.sampleAt(u);
        dot.style.left = `${x * 100}%`;
        dot.style.top = `${y * 100}%`;
        progress.textContent = `Acompanhamento suave · ${Math.round(u * 100)}% · Esc para cancelar`;
        if (u >= 1) {
          setTimeout(finish, lagMs);
          return;
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    });
    off();
    if (cancelled) throw new Error('Calibração cancelada.');
  } finally {
    removeEventListener('keydown', onKey);
    layer.remove();
  }

  const all: RawCalibSample[] = [];
  let weakPoints = 0;
  for (const grp of cells.values()) {
    const good = robust(grp);
    if (good.length < 4) weakPoints++;
    all.push(...good);
  }
  if (all.length < 25) {
    throw new Error('Poucas amostras válidas durante a calibração suave. Verifique a câmera e a iluminação.');
  }
  engine.calibrateRaw(all);
  return {
    samples: all.length,
    weakPoints,
    points: cells.size,
    cvErrorPct: engine.model.cvErrorPct,
    usesNeural: engine.usesNeural,
    kind: 'pursuit',
  };
}
