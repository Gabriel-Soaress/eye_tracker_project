import { FEATURE_MIN_SCALE } from './features';

export interface Sample {
  f: number[];
  /** alvo normalizado na tela (0–1) */
  x: number;
  y: number;
}

/** Expansão de termos: bias + lineares + quadráticos dos termos de íris (u, v). */
function expand(z: number[]): number[] {
  const u = z[0], v = z[1];
  return [1, ...z, u * u, v * v, u * v];
}

/** Resolve A·w = b por eliminação de Gauss com pivotamento parcial. */
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = c + 1; r < n; r++) {
      const k = M[r][c] / d;
      if (k === 0) continue;
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  const w = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let j = r + 1; j < n; j++) s -= M[r][j] * w[j];
    w[r] = s / (M[r][r] || 1e-12);
  }
  return w;
}

/**
 * Regressão ridge que mapeia features do olhar → ponto normalizado da tela.
 * Treinada a cada calibração (personalizada por usuário e posição).
 */
export class GazeModel {
  private mean: number[] = [];
  private scale: number[] = [];
  private wx: number[] = [];
  private wy: number[] = [];
  trained = false;

  private norm(f: number[]): number[] {
    return f.map((x, i) => Math.max(-5, Math.min(5, (x - this.mean[i]) / this.scale[i])));
  }

  fit(samples: Sample[], lambda = 0.02): void {
    if (samples.length < 8) throw new Error('Amostras insuficientes para calibrar.');
    const d = samples[0].f.length;
    const n = samples.length;
    this.mean = new Array(d).fill(0);
    for (const s of samples) s.f.forEach((x, i) => (this.mean[i] += x / n));
    const variance = new Array(d).fill(0);
    for (const s of samples) s.f.forEach((x, i) => (variance[i] += (x - this.mean[i]) ** 2 / n));
    this.scale = variance.map((v, i) => Math.max(Math.sqrt(v), FEATURE_MIN_SCALE[i] ?? 1e-3));

    const X = samples.map((s) => expand(this.norm(s.f)));
    const p = X[0].length;
    const A = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const bx = new Array<number>(p).fill(0);
    const by = new Array<number>(p).fill(0);
    X.forEach((row, k) => {
      for (let i = 0; i < p; i++) {
        bx[i] += (row[i] * samples[k].x) / n;
        by[i] += (row[i] * samples[k].y) / n;
        for (let j = 0; j < p; j++) A[i][j] += (row[i] * row[j]) / n;
      }
    });
    for (let i = 1; i < p; i++) A[i][i] += lambda; // não regulariza o bias
    this.wx = solve(A, bx);
    this.wy = solve(A, by);
    this.trained = true;
  }

  predict(f: number[]): { x: number; y: number } {
    const z = expand(this.norm(f));
    let x = 0, y = 0;
    for (let i = 0; i < z.length; i++) {
      x += this.wx[i] * z[i];
      y += this.wy[i] * z[i];
    }
    return { x, y };
  }
}
