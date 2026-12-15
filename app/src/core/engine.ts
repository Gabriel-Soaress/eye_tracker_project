import type { GazeFeatures } from './features';
import { OneEuro2D } from './filter';
import { GazeModel, type Sample } from './regression';

export interface GazePoint {
  /** pixels na janela atual */
  x: number;
  y: number;
  /** false quando o quadro não é confiável (piscada, rosto perdido); x/y mantêm o último valor */
  ok: boolean;
  t: number;
}

type FrameCb = (f: GazeFeatures | null, t: number) => void;
type GazeCb = (g: GazePoint) => void;

/**
 * Núcleo do rastreamento: recebe features (do próprio aparelho ou do celular remoto),
 * aplica o modelo calibrado e o filtro, e publica o ponto do olhar em pixels.
 */
export class GazeEngine {
  readonly model = new GazeModel();
  private filter = new OneEuro2D();
  private frameCbs = new Set<FrameCb>();
  private gazeCbs = new Set<GazeCb>();
  private lastGaze: GazePoint = { x: innerWidth / 2, y: innerHeight / 2, ok: false, t: 0 };
  private history: GazePoint[] = [];
  private lostSince = 0;
  latest: GazeFeatures | null = null;
  lastFrameAt = 0;

  constructor() {
    this.setSmoothing(0.5);
  }

  /** 0 = pouca suavização (mais rápido, mais tremido), 1 = muita suavização. */
  setSmoothing(level: number) {
    const minCutoff = 2.0 * Math.pow(0.05, level); // 2.0 → 0.1 Hz
    const beta = 0.02 * Math.pow(0.1, level); // 0.02 → 0.002
    this.filter.setParams(minCutoff, beta);
  }

  onFrame(cb: FrameCb) {
    this.frameCbs.add(cb);
    return () => this.frameCbs.delete(cb);
  }

  onGaze(cb: GazeCb) {
    this.gazeCbs.add(cb);
    return () => this.gazeCbs.delete(cb);
  }

  get gaze() {
    return this.lastGaze;
  }

  /** Retorna o último ponto válido registrado antes de `msAgo` ms atrás (evita deriva ao piscar). */
  gazeBefore(msAgo: number, now = performance.now()): GazePoint {
    const target = now - msAgo;
    for (let i = this.history.length - 1; i >= 0; i--) {
      if (this.history[i].t <= target) return this.history[i];
    }
    return this.history[0] ?? this.lastGaze;
  }

  push(f: GazeFeatures | null, t = performance.now()) {
    this.latest = f;
    this.lastFrameAt = t;
    this.frameCbs.forEach((cb) => cb(f, t));
    if (!this.model.trained) return;

    const asymBlink = f ? Math.max(f.blinkL, f.blinkR) >= 0.35 && Math.abs(f.blinkL - f.blinkR) >= 0.22 : false;

    if (f && f.ok && asymBlink) {
      // Início de piscadela assimétrica: mantém o ponto congelado sem perder o estado ativo.
      this.lastGaze = { ...this.lastGaze, t };
    } else if (f && f.ok) {
      const p = this.model.predict(f.v);
      const px = Math.max(-0.1, Math.min(1.1, p.x)) * innerWidth;
      const py = Math.max(-0.1, Math.min(1.1, p.y)) * innerHeight;
      // após perder o rosto por muito tempo, reinicia o filtro para não "arrastar" o cursor
      if (this.lostSince && t - this.lostSince > 500) this.filter.reset();
      this.lostSince = 0;
      const s = this.filter.filter(px, py, t / 1000);
      this.lastGaze = { x: s.x, y: s.y, ok: true, t };
      this.history.push(this.lastGaze);
      while (this.history.length > 1 && t - this.history[0].t > 600) this.history.shift();
    } else {
      if (!this.lostSince) this.lostSince = t;
      this.lastGaze = { ...this.lastGaze, ok: false, t };
    }
    this.gazeCbs.forEach((cb) => cb(this.lastGaze));
  }

  calibrate(samples: Sample[]) {
    this.model.fit(samples);
    this.filter.reset();
    this.history = [];
  }
}
