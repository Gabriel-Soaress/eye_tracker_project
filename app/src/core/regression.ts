export interface Sample {
  f: number[];
  /** alvo normalizado na tela (0–1) */
  x: number;
  y: number;
  /** índice do ponto/região de calibração para ponderação e validação cruzada */
  group?: number;
}

/** Expansão de termos: bias + lineares + termos quadráticos nos pares de olhar (íris, blendshapes e neural/cabeça). */
function expand(z: number[], useQuad: boolean): number[] {
  if (!useQuad) return [1, ...z];
  const u = z[0], v = z[1];
  const out = [1, ...z, u * u, v * v, u * v];
  if (z.length >= 5) {
    const lx = z[3], ly = z[4];
    out.push(lx * lx, ly * ly, lx * ly);
  }
  if (z.length >= 7) {
    const a = z[5], b = z[6];
    out.push(a * a, b * b, a * b);
  }
  return out;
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

const zeroMat = (p: number) => Array.from({ length: p }, () => new Array<number>(p).fill(0));
const LAMBDAS = [0.003, 0.01, 0.03, 0.1, 0.3, 1.0];

/**
 * Regressão ridge que mapeia features do olhar → ponto normalizado da tela.
 * Usa ponderação igual por região/ponto de calibração e escolhe a regularização via
 * Leave-One-Group-Out CV para evitar sobreajuste.
 */
export class GazeModel {
  private mean: number[] = [];
  private scale: number[] = [];
  private wx: number[] = [];
  private wy: number[] = [];
  private useQuad = true;
  cvErrorPct = NaN;
  bestLambda = 0.02;
  trained = false;

  private norm(f: number[]): number[] {
    return f.map((x, i) => Math.max(-5, Math.min(5, (x - this.mean[i]) / this.scale[i])));
  }

  fit(samples: Sample[], minScales?: number[]): void {
    if (samples.length < 8) throw new Error('Amostras insuficientes para calibrar.');
    const d = samples[0].f.length;

    const groupsMap = new Map<number, Sample[]>();
    samples.forEach((s, i) => {
      const g = s.group ?? i;
      let arr = groupsMap.get(g);
      if (!arr) {
        arr = [];
        groupsMap.set(g, arr);
      }
      arr.push(s);
    });
    const groups = [...groupsMap.values()];
    const K = groups.length;

    this.mean = new Array(d).fill(0);
    for (const grp of groups) {
      const w = 1 / (K * grp.length);
      for (const s of grp) s.f.forEach((x, i) => (this.mean[i] += w * x));
    }
    const variance = new Array(d).fill(0);
    for (const grp of groups) {
      const w = 1 / (K * grp.length);
      for (const s of grp) s.f.forEach((x, i) => (variance[i] += w * (x - this.mean[i]) ** 2));
    }
    this.scale = variance.map((v, i) => Math.max(Math.sqrt(v), minScales?.[i] ?? 1e-2));
    this.useQuad = K >= 9;

    const p = expand(this.norm(samples[0].f), this.useQuad).length;
    const Atot = zeroMat(p);
    const bxtot = new Array<number>(p).fill(0);
    const bytot = new Array<number>(p).fill(0);

    const AkList: number[][][] = [];
    const bxkList: number[][] = [];
    const bykList: number[][] = [];
    const meanRow: number[][] = [];
    const txk: number[] = [];
    const tyk: number[] = [];

    for (const grp of groups) {
      const m = grp.length;
      const w = 1 / (K * m);
      const Ak = zeroMat(p);
      const bxk = new Array<number>(p).fill(0);
      const byk = new Array<number>(p).fill(0);
      const mr = new Array<number>(p).fill(0);
      let sx = 0, sy = 0;

      for (const s of grp) {
        const row = expand(this.norm(s.f), this.useQuad);
        sx += s.x / m;
        sy += s.y / m;
        for (let i = 0; i < p; i++) {
          mr[i] += row[i] / m;
          bxk[i] += w * row[i] * s.x;
          byk[i] += w * row[i] * s.y;
          for (let j = 0; j < p; j++) Ak[i][j] += w * row[i] * row[j];
        }
      }
      for (let i = 0; i < p; i++) {
        bxtot[i] += bxk[i];
        bytot[i] += byk[i];
        for (let j = 0; j < p; j++) Atot[i][j] += Ak[i][j];
      }
      AkList.push(Ak);
      bxkList.push(bxk);
      bykList.push(byk);
      meanRow.push(mr);
      txk.push(sx);
      tyk.push(sy);
    }

    if (K >= 5) {
      let bestErr = Infinity;
      let bestLam = 0.03;
      const scaleFold = K / (K - 1);
      for (const lam of LAMBDAS) {
        let sumErr = 0;
        for (let k = 0; k < K; k++) {
          const Ak = AkList[k], bxk = bxkList[k], byk = bykList[k];
          const A = Array.from({ length: p }, (_, i) =>
            Array.from({ length: p }, (_, j) => (Atot[i][j] - Ak[i][j]) * scaleFold + (i === j && i >= 1 ? lam : 0)),
          );
          const bx = bxtot.map((v, i) => (v - bxk[i]) * scaleFold);
          const by = bytot.map((v, i) => (v - byk[i]) * scaleFold);
          const wx = solve(A, bx);
          const wy = solve(A, by);
          const mr = meanRow[k];
          let px = 0, py = 0;
          for (let i = 0; i < p; i++) {
            px += wx[i] * mr[i];
            py += wy[i] * mr[i];
          }
          sumErr += Math.hypot(px - txk[k], py - tyk[k]);
        }
        const avgErr = sumErr / K;
        if (avgErr <= bestErr + 1e-7) {
          bestErr = avgErr;
          bestLam = lam;
        }
      }
      this.bestLambda = bestLam;
      this.cvErrorPct = (bestErr / Math.SQRT2) * 100;
    } else {
      this.bestLambda = 0.05;
      this.cvErrorPct = NaN;
    }

    const Afinal = Atot.map((row, i) => row.map((v, j) => v + (i === j && i >= 1 ? this.bestLambda : 0)));
    this.wx = solve(Afinal, bxtot);
    this.wy = solve(Afinal, bytot);
    this.trained = true;
  }

  predict(f: number[]): { x: number; y: number } {
    const z = expand(this.norm(f), this.useQuad);
    let x = 0, y = 0;
    for (let i = 0; i < z.length; i++) {
      x += this.wx[i] * z[i];
      y += this.wy[i] * z[i];
    }
    return { x, y };
  }
}
