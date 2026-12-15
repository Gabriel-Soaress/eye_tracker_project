/**
 * Filtros temporais para estabilização do cursor do olhar:
 * - FixationSaccadeFilter (I-VT): diferencia fixação (trava firme com zona morta)
 *   de sacada (salto rápido sem sensação de "arrastar na lama"), com pré-filtro mediana 3.
 * - OneEuro / OneEuro2D: mantido como alternativa clássica.
 */
function median3(a: number, b: number, c: number): number {
  if (a > b) {
    if (b > c) return b;
    return a > c ? c : a;
  }
  if (a > c) return a;
  return b > c ? c : b;
}

export type GazeMotionState = 'fixation' | 'saccade';

export class FixationSaccadeFilter {
  private bufX: number[] = [];
  private bufY: number[] = [];
  private fx: number | null = null;
  private fy: number | null = null;
  private lastT: number | null = null;
  private stability = 0.6;
  state: GazeMotionState = 'fixation';

  /** 0 = máximo responsivo, 1 = máximo travamento na fixação. */
  setStability(level: number) {
    this.stability = Math.max(0, Math.min(1, level));
  }

  filter(x: number, y: number, tSec: number): { x: number; y: number; state: GazeMotionState } {
    this.bufX.push(x);
    this.bufY.push(y);
    if (this.bufX.length > 3) {
      this.bufX.shift();
      this.bufY.shift();
    }
    const mx = this.bufX.length === 3 ? median3(this.bufX[0], this.bufX[1], this.bufX[2]) : x;
    const my = this.bufY.length === 3 ? median3(this.bufY[0], this.bufY[1], this.bufY[2]) : y;

    if (this.fx === null || this.fy === null || this.lastT === null) {
      this.fx = mx;
      this.fy = my;
      this.lastT = tSec;
      this.state = 'fixation';
      return { x: this.fx, y: this.fy, state: this.state };
    }

    const dt = Math.max(1e-3, Math.min(0.25, tSec - this.lastT));
    this.lastT = tSec;

    const diag = Math.hypot(innerWidth || 1280, innerHeight || 720);
    const d = Math.hypot(mx - this.fx, my - this.fy);
    const vel = d / dt;

    const s = this.stability;
    const deadPx = 6 + 18 * s;
    const fixLimit = (0.045 + 0.04 * s) * diag;
    const sacLimit = (0.07 + 0.04 * s) * diag;
    const sacVel = (1.35 - 0.35 * s) * diag;
    const alphaFix = 0.22 - 0.14 * s;
    const alphaSac = 0.65;

    let alpha: number;
    if (d >= sacLimit || vel >= sacVel) {
      this.state = 'saccade';
      alpha = alphaSac;
    } else if (d <= deadPx) {
      this.state = 'fixation';
      alpha = 0.04;
    } else if (d <= fixLimit) {
      this.state = 'fixation';
      const u = (d - deadPx) / Math.max(1, fixLimit - deadPx);
      alpha = 0.04 + u * (alphaFix - 0.04);
    } else {
      this.state = 'fixation';
      const u = (d - fixLimit) / Math.max(1, sacLimit - fixLimit);
      alpha = alphaFix + u * (alphaSac - alphaFix);
    }

    // Normaliza pela taxa de quadros (~30 fps de referência)
    const a = 1 - Math.pow(1 - alpha, dt * 30);
    this.fx += a * (mx - this.fx);
    this.fy += a * (my - this.fy);
    return { x: this.fx, y: this.fy, state: this.state };
  }

  reset() {
    this.bufX = [];
    this.bufY = [];
    this.fx = null;
    this.fy = null;
    this.lastT = null;
    this.state = 'fixation';
  }
}

class LowPass {
  private y: number | null = null;
  filter(x: number, alpha: number): number {
    this.y = this.y === null ? x : alpha * x + (1 - alpha) * this.y;
    return this.y;
  }
  reset() {
    this.y = null;
  }
  get last() {
    return this.y;
  }
}

const alphaFor = (cutoff: number, dt: number) => {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
};

export class OneEuro {
  private x = new LowPass();
  private dx = new LowPass();
  private lastT: number | null = null;
  constructor(public minCutoff = 0.5, public beta = 0.004, public dCutoff = 1) {}

  filter(value: number, tSec: number): number {
    const dt = this.lastT === null ? 1 / 30 : Math.max(1e-3, tSec - this.lastT);
    this.lastT = tSec;
    const prev = this.x.last;
    const d = prev === null ? 0 : (value - prev) / dt;
    const ed = this.dx.filter(d, alphaFor(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(ed);
    return this.x.filter(value, alphaFor(cutoff, dt));
  }
  reset() {
    this.x.reset();
    this.dx.reset();
    this.lastT = null;
  }
}

export class OneEuro2D {
  private fx = new OneEuro();
  private fy = new OneEuro();
  setParams(minCutoff: number, beta: number) {
    for (const f of [this.fx, this.fy]) {
      f.minCutoff = minCutoff;
      f.beta = beta;
    }
  }
  filter(x: number, y: number, tSec: number) {
    return { x: this.fx.filter(x, tSec), y: this.fy.filter(y, tSec) };
  }
  reset() {
    this.fx.reset();
    this.fy.reset();
  }
}
