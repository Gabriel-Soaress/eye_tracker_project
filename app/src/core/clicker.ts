import type { GazeEngine, GazePoint } from './engine';
import type { GazeFeatures } from './features';

export type ClickMode = 'both' | 'dwell' | 'wink' | 'off';
export type WinkEye = 'any' | 'left' | 'right';
export type ClickSource = 'dwell' | 'wink-left' | 'wink-right';

export interface GazeClickEvent {
  target: HTMLElement;
  source: ClickSource;
  x: number;
  y: number;
}

export interface CursorVisualState {
  x: number;
  y: number;
  ok: boolean;
  dwellProgress: number;
  winking: boolean;
  locked: boolean;
  snapped: boolean;
}

type ClickCb = (ev: GazeClickEvent) => void;
type VisualCb = (state: CursorVisualState) => void;

const MAGNET_PX = 32;
const EXIT_HYSTERESIS_PX = 18;

let audioCtx: AudioContext | null = null;
function playClickSound() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) audioCtx = new Ctx();
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  } catch {
    /* áudio bloqueado ou indisponível */
  }
}

function spawnRipple(x: number, y: number) {
  const el = document.createElement('div');
  el.className = 'gaze-ripple';
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 450);
}

/**
 * Gerencia cliques pelo olhar sobre elementos marcados com `data-gaze-click`:
 * - Fixação (dwell): manter o olhar sobre o alvo pelo tempo configurado.
 * - Piscadela unilateral (wink): fechar intencionalmente um olho, travando a posição
 *   do cursor antes do início da piscadela (anti-drift).
 */
export class GazeClicker {
  mode: ClickMode = 'both';
  dwellMs = 1000;
  winkEye: WinkEye = 'any';
  winkHoldMs = 180;
  magnetEnabled = true;
  paused = false;

  private scopes: HTMLElement[] = [];
  private clickCbs = new Set<ClickCb>();
  private visualCbs = new Set<VisualCb>();

  private currentTarget: HTMLElement | null = null;
  private dwellAcc = 0;
  private lastGazeT = 0;
  private unreliableSince = 0;
  private offTargetSince = 0;
  private cooldownUntil = 0;

  private lockPos: { x: number; y: number } | null = null;
  private lockSince = 0;
  private winking = false;
  private winkKind: 'wink-left' | 'wink-right' | null = null;
  private winkStartedAt = 0;
  private winkRearm = false;
  private reopenSince = 0;

  private lastVisual: CursorVisualState = {
    x: innerWidth / 2,
    y: innerHeight / 2,
    ok: false,
    dwellProgress: 0,
    winking: false,
    locked: false,
    snapped: false,
  };

  private unsubs: (() => void)[] = [];

  constructor(private readonly engine: GazeEngine) {
    this.unsubs.push(
      this.engine.onFrame((f, t) => this.handleFrame(f, t)),
      this.engine.onGaze((g) => this.handleGaze(g)),
    );
  }

  destroy() {
    this.unsubs.forEach((u) => u());
    this.clearHover();
  }

  pushScope(el: HTMLElement) {
    this.scopes.push(el);
    this.clearHover();
  }

  popScope(el?: HTMLElement) {
    if (el) {
      const idx = this.scopes.lastIndexOf(el);
      if (idx >= 0) this.scopes.splice(idx, 1);
    } else {
      this.scopes.pop();
    }
    this.clearHover();
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.clearHover();
      this.resetWink();
    }
    this.emitVisual(this.engine.gaze);
  }

  onClick(cb: ClickCb) {
    this.clickCbs.add(cb);
    return () => this.clickCbs.delete(cb);
  }

  onVisual(cb: VisualCb) {
    this.visualCbs.add(cb);
    cb(this.lastVisual);
    return () => this.visualCbs.delete(cb);
  }

  private clearHover() {
    if (this.currentTarget) {
      this.currentTarget.classList.remove('gaze-hover');
      this.currentTarget.style.setProperty('--p', '0');
      this.currentTarget = null;
    }
    this.dwellAcc = 0;
    this.offTargetSince = 0;
  }

  private resetWink() {
    this.lockPos = null;
    this.lockSince = 0;
    this.winking = false;
    this.winkKind = null;
    this.winkStartedAt = 0;
    this.winkRearm = false;
    this.reopenSince = 0;
  }

  private findTarget(x: number, y: number): HTMLElement | null {
    const root: ParentNode = this.scopes[this.scopes.length - 1] ?? document;
    const candidates = root.querySelectorAll<HTMLElement>('[data-gaze-click]');
    const pad = this.magnetEnabled ? MAGNET_PX : 0;
    let insideBest: HTMLElement | null = null;
    let insideDist = Infinity;
    let nearBest: HTMLElement | null = null;
    let nearDist = Infinity;
    let keepCurrent = false;

    for (const el of candidates) {
      if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      if (el.checkVisibility && !el.checkVisibility()) continue;

      const cx = (r.left + r.right) / 2;
      const cy = (r.top + r.bottom) / 2;
      const dist = Math.hypot(x - cx, y - cy);

      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        if (dist < insideDist) {
          insideDist = dist;
          insideBest = el;
        }
      } else if (
        pad > 0 &&
        x >= r.left - pad &&
        x <= r.right + pad &&
        y >= r.top - pad &&
        y <= r.bottom + pad
      ) {
        if (dist < nearDist) {
          nearDist = dist;
          nearBest = el;
        }
      }

      if (this.magnetEnabled && el === this.currentTarget) {
        const exitPad = MAGNET_PX + EXIT_HYSTERESIS_PX;
        if (
          x >= r.left - exitPad &&
          x <= r.right + exitPad &&
          y >= r.top - exitPad &&
          y <= r.bottom + exitPad
        ) {
          keepCurrent = true;
        }
      }
    }
    if (insideBest) return insideBest;
    if (keepCurrent && this.currentTarget) return this.currentTarget;
    return nearBest;
  }

  private handleFrame(f: GazeFeatures | null, t: number) {
    if (this.paused || !this.engine.model.trained || (this.mode !== 'wink' && this.mode !== 'both')) {
      this.resetWink();
      return;
    }
    if (!f) {
      this.winking = false;
      this.winkKind = null;
      this.winkStartedAt = 0;
      this.lockPos = null;
      this.emitVisual(this.engine.gaze);
      return;
    }

    const asym = Math.max(f.blinkL, f.blinkR) >= 0.48 && Math.abs(f.blinkL - f.blinkR) >= 0.28;

    if (this.winkRearm) {
      if (f.blinkL < 0.35 && f.blinkR < 0.35) {
        if (!this.reopenSince) this.reopenSince = t;
        if (t - this.reopenSince >= 120) {
          this.winkRearm = false;
          this.reopenSince = 0;
        }
        this.lockPos = null;
        this.lockSince = 0;
      } else {
        this.reopenSince = 0;
      }
      this.winking = false;
      this.emitVisual(this.engine.gaze);
      return;
    }

    // Timeout rígido de 500 ms garante que o cursor nunca fique travado por luz assimétrica
    if (this.lockPos && t - this.lockSince > 500) {
      this.lockPos = null;
      this.lockSince = 0;
    }

    if (asym && !this.lockPos && t >= this.cooldownUntil) {
      const p = this.engine.gazeBefore(180, t);
      this.lockPos = { x: p.x, y: p.y };
      this.lockSince = t;
    }

    const leftClosed = f.blinkL >= 0.55 && f.blinkR <= 0.42 && f.blinkL - f.blinkR >= 0.28;
    const rightClosed = f.blinkR >= 0.55 && f.blinkL <= 0.42 && f.blinkR - f.blinkL >= 0.28;
    const validLeft = leftClosed && (this.winkEye === 'any' || this.winkEye === 'left');
    const validRight = rightClosed && (this.winkEye === 'any' || this.winkEye === 'right');
    const activeWink: 'wink-left' | 'wink-right' | null = validLeft
      ? 'wink-left'
      : validRight
        ? 'wink-right'
        : null;

    if (activeWink) {
      if (!this.lockPos) {
        const p = this.engine.gazeBefore(180, t);
        this.lockPos = { x: p.x, y: p.y };
        this.lockSince = t;
      }
      if (this.winkKind !== activeWink || !this.winkStartedAt) {
        this.winkKind = activeWink;
        this.winkStartedAt = t;
      }
      this.winking = true;
      if (t - this.winkStartedAt >= this.winkHoldMs && t >= this.cooldownUntil) {
        const hit = this.findTarget(this.lockPos.x, this.lockPos.y);
        if (hit) {
          this.triggerClick(hit, activeWink, this.lockPos.x, this.lockPos.y, t);
        }
        this.winkRearm = true;
        this.reopenSince = 0;
        this.cooldownUntil = t + 700;
        this.winking = false;
        this.winkKind = null;
        this.winkStartedAt = 0;
        this.lockPos = null;
        this.lockSince = 0;
      }
    } else {
      this.winking = false;
      this.winkKind = null;
      this.winkStartedAt = 0;
      if (!asym) {
        this.lockPos = null;
        this.lockSince = 0;
      }
    }
    this.emitVisual(this.engine.gaze);
  }

  private handleGaze(g: GazePoint) {
    const t = g.t || performance.now();
    const dt = this.lastGazeT ? Math.min(120, Math.max(0, t - this.lastGazeT)) : 0;
    this.lastGazeT = t;

    if (this.paused || !this.engine.model.trained || this.mode === 'off') {
      this.clearHover();
      this.emitVisual(g);
      return;
    }

    const x = this.lockPos ? this.lockPos.x : g.x;
    const y = this.lockPos ? this.lockPos.y : g.y;
    const allowDwell = this.mode === 'dwell' || this.mode === 'both';

    if (!g.ok && !this.lockPos) {
      if (!this.unreliableSince) this.unreliableSince = t;
      if (t - this.unreliableSince >= 350) {
        this.dwellAcc = Math.max(0, this.dwellAcc - dt * 2);
        if (this.currentTarget) {
          const frac = allowDwell ? Math.min(1, this.dwellAcc / this.dwellMs) : 0;
          this.currentTarget.style.setProperty('--p', frac.toFixed(3));
          if (this.dwellAcc === 0) this.clearHover();
        }
      }
      this.emitVisual(g);
      return;
    }

    this.unreliableSince = 0;
    const hit = this.findTarget(x, y);

    if (hit) {
      this.offTargetSince = 0;
      if (hit !== this.currentTarget) {
        this.clearHover();
        this.currentTarget = hit;
      }
      hit.classList.add('gaze-hover');
      if (allowDwell && !this.winking && !this.lockPos && t >= this.cooldownUntil) {
        this.dwellAcc += dt;
      } else if (!allowDwell) {
        this.dwellAcc = 0;
      }
      const frac = allowDwell ? Math.min(1, this.dwellAcc / this.dwellMs) : 0;
      hit.style.setProperty('--p', frac.toFixed(3));
      if (allowDwell && frac >= 1 && t >= this.cooldownUntil) {
        this.dwellAcc = 0;
        this.cooldownUntil = t + 850;
        hit.style.setProperty('--p', '0');
        this.triggerClick(hit, 'dwell', x, y, t);
      }
    } else {
      if (!this.offTargetSince) this.offTargetSince = t;
      if (t - this.offTargetSince > 120) {
        this.dwellAcc = Math.max(0, this.dwellAcc - dt * 2);
        if (this.currentTarget) {
          const frac = allowDwell ? Math.min(1, this.dwellAcc / this.dwellMs) : 0;
          this.currentTarget.style.setProperty('--p', frac.toFixed(3));
          if (this.dwellAcc === 0) this.clearHover();
        }
      }
    }

    this.emitVisual(g);
  }

  private triggerClick(target: HTMLElement, source: ClickSource, x: number, y: number, t: number) {
    this.dwellAcc = 0;
    this.cooldownUntil = Math.max(this.cooldownUntil, t + 700);
    playClickSound();
    spawnRipple(x, y);
    target.dataset.gazeSource = source;
    try {
      target.click();
    } finally {
      delete target.dataset.gazeSource;
    }
    const ev: GazeClickEvent = { target, source, x, y };
    this.clickCbs.forEach((cb) => cb(ev));
  }

  private emitVisual(g: GazePoint) {
    const allowDwell = this.mode === 'dwell' || this.mode === 'both';
    let vx = this.lockPos ? this.lockPos.x : g.x;
    let vy = this.lockPos ? this.lockPos.y : g.y;
    let snapped = false;

    if (this.magnetEnabled && this.currentTarget && !this.lockPos && !this.paused) {
      const r = this.currentTarget.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        vx = vx * 0.3 + cx * 0.7;
        vy = vy * 0.3 + cy * 0.7;
        snapped = true;
      }
    }

    const state: CursorVisualState = {
      x: vx,
      y: vy,
      ok: g.ok || !!this.lockPos,
      dwellProgress: allowDwell && this.currentTarget ? Math.min(1, this.dwellAcc / this.dwellMs) : 0,
      winking: this.winking,
      locked: !!this.lockPos,
      snapped,
    };
    this.lastVisual = state;
    this.visualCbs.forEach((cb) => cb(state));
  }
}
