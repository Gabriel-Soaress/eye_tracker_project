/**
 * Filtro One Euro (Casiez et al., 2012): suaviza bastante quando o sinal está parado
 * e reduz a suavização quando ele se move rápido, mantendo a latência baixa.
 */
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
