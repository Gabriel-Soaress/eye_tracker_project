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

  push(f: GazeFeatures | null, t = performance.now()) {
    this.latest = f;
    this.lastFrameAt = t;
    this.frameCbs.forEach((cb) => cb(f, t));
    if (!this.model.trained) return;

    if (f && f.ok) {
      const p = this.model.predict(f.v);
      const px = Math.max(-0.1, Math.min(1.1, p.x)) * innerWidth;
      const py = Math.max(-0.1, Math.min(1.1, p.y)) * innerHeight;
      // após perder o rosto por muito tempo, reinicia o filtro para não "arrastar" o cursor
      if (this.lostSince && t - this.lostSince > 500) this.filter.reset();
      this.lostSince = 0;
      const s = this.filter.filter(px, py, t / 1000);
      this.lastGaze = { x: s.x, y: s.y, ok: true, t };
    } else {
      if (!this.lostSince) this.lostSince = t;
      this.lastGaze = { ...this.lastGaze, ok: false, t };
    }
    this.gazeCbs.forEach((cb) => cb(this.lastGaze));
  }

  calibrate(samples: Sample[]) {
    this.model.fit(samples);
    this.filter.reset();
  }
}
