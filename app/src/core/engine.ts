import { EYE_MIN_SCALE, HEAD_MIN_SCALE, type GazeFeatures } from './features';
import { FixationSaccadeFilter, type GazeMotionState } from './filter';
import { GazeModel, type Sample } from './regression';

export type TrackMode = 'hybrid' | 'eye';

export interface RawCalibSample {
  features: GazeFeatures;
  x: number;
  y: number;
  group: number;
}

export interface GazePoint {
  /** pixels na janela atual */
  x: number;
  y: number;
  /** false quando o quadro não é confiável (piscada, rosto perdido); x/y mantêm o último valor */
  ok: boolean;
  t: number;
  state: GazeMotionState;
}

type FrameCb = (f: GazeFeatures | null, t: number) => void;
type GazeCb = (g: GazePoint) => void;

function buildModelVector(f: GazeFeatures, mode: TrackMode, includeNeural: boolean): { vec: number[]; scales: number[] } {
  const vec = [f.v[0] ?? 0, f.v[1] ?? 0, f.v[2] ?? 0, f.v[3] ?? 0, f.v[4] ?? 0];
  const scales = EYE_MIN_SCALE.slice(0, 5);
  if (includeNeural) {
    vec.push(f.v[5] ?? 0, f.v[6] ?? 0);
    scales.push(EYE_MIN_SCALE[5], EYE_MIN_SCALE[6]);
  }
  if (mode === 'hybrid') {
    // Apenas rotação útil da cabeça (yaw, pitch) — nunca roll/tx/ty/tz que geram ruído.
    vec.push(f.head[0] ?? 0, f.head[1] ?? 0);
    scales.push(HEAD_MIN_SCALE[0], HEAD_MIN_SCALE[1]);
  }
  return { vec, scales };
}

/**
 * Núcleo do rastreamento: recebe features (do próprio aparelho ou do celular remoto),
 * seleciona o subconjunto de acordo com o modo (Olho+Cabeça híbrido vs. Só Olhos),
 * aplica o modelo calibrado e o filtro I-VT (fixação/sacada), e publica o ponto em pixels.
 */
export class GazeEngine {
  readonly model = new GazeModel();
  private filter = new FixationSaccadeFilter();
  private frameCbs = new Set<FrameCb>();
  private gazeCbs = new Set<GazeCb>();
  private lastGaze: GazePoint = { x: innerWidth / 2, y: innerHeight / 2, ok: false, t: 0, state: 'fixation' };
  private history: GazePoint[] = [];
  private lostSince = 0;

  private trackMode: TrackMode = 'hybrid';
  private rawSamples: RawCalibSample[] = [];
  private usesNeuralInModel = false;

  latest: GazeFeatures | null = null;
  lastFrameAt = 0;

  constructor() {
    this.setStability(0.6);
  }

  get mode(): TrackMode {
    return this.trackMode;
  }

  get usesNeural(): boolean {
    return this.usesNeuralInModel;
  }

  get hasCalibration(): boolean {
    return this.model.trained;
  }

  /** 0 = máximo responsivo, 1 = máximo travamento durante fixação. */
  setStability(level: number) {
    this.filter.setStability(level);
  }

  setSmoothing(level: number) {
    this.setStability(level);
  }

  /** Troca entre Olho+Cabeça (híbrido) e Só Olhos, re-ajustando instantaneamente se já calibrado. */
  setTrackMode(mode: TrackMode) {
    this.trackMode = mode;
    if (this.rawSamples.length >= 8) this.refit();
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
      const { vec } = buildModelVector(f, this.trackMode, this.usesNeuralInModel);
      const p = this.model.predict(vec);
      const px = Math.max(-0.08, Math.min(1.08, p.x)) * innerWidth;
      const py = Math.max(-0.08, Math.min(1.08, p.y)) * innerHeight;
      if (this.lostSince && t - this.lostSince > 500) this.filter.reset();
      this.lostSince = 0;
      const s = this.filter.filter(px, py, t / 1000);
      this.lastGaze = { x: s.x, y: s.y, ok: true, t, state: s.state };
      this.history.push(this.lastGaze);
      while (this.history.length > 1 && t - this.history[0].t > 600) this.history.shift();
    } else {
      if (!this.lostSince) this.lostSince = t;
      this.lastGaze = { ...this.lastGaze, ok: false, t };
    }
    this.gazeCbs.forEach((cb) => cb(this.lastGaze));
  }

  calibrateRaw(samples: RawCalibSample[]) {
    this.rawSamples = samples;
    const neuralCount = samples.filter((s) => s.features.neural).length;
    this.usesNeuralInModel = neuralCount >= samples.length * 0.5;
    this.refit();
  }

  private refit() {
    let minScales: number[] = [];
    const mapped: Sample[] = this.rawSamples.map((s) => {
      const { vec, scales } = buildModelVector(s.features, this.trackMode, this.usesNeuralInModel);
      minScales = scales;
      return { f: vec, x: s.x, y: s.y, group: s.group };
    });
    this.model.fit(mapped, minScales);
    this.filter.reset();
    this.history = [];
  }
}
