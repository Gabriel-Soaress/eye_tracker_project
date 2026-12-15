import type { GazeEngine, GazePoint } from './engine';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface EvalResult {
  meanErrPx: number;
  meanErrPct: number; // % da diagonal da tela
  jitterPx: number;
  gridHit: number; // fração de alvos cuja estimativa caiu na mesma célula de uma grade 3×3
  validRate: number; // fração de quadros confiáveis
  points: { tx: number; ty: number; px: number; py: number }[];
}

/** Mede precisão e estabilidade com alvos aleatórios (modo teste). */
export async function runEvaluation(engine: GazeEngine, n = 8): Promise<EvalResult> {
  const layer = document.createElement('div');
  layer.className = 'calib-layer';
  layer.innerHTML = `<div class="calib-msg">Teste de precisão: olhe para cada alvo.</div><div class="calib-dot target"><span></span></div>`;
  document.body.appendChild(layer);
  const msg = layer.querySelector<HTMLDivElement>('.calib-msg')!;
  const dot = layer.querySelector<HTMLDivElement>('.calib-dot')!;

  const W = innerWidth, H = innerHeight;
  const diag = Math.hypot(W, H);
  const results: EvalResult['points'] = [];
  const errs: number[] = [];
  const jit: number[] = [];
  let hits = 0, total = 0, valid = 0;
  try {
    await sleep(1500);
    msg.style.opacity = '0';
    for (let i = 0; i < n; i++) {
      const tx = (0.12 + Math.random() * 0.76) * W;
      const ty = (0.12 + Math.random() * 0.76) * H;
      dot.style.left = `${tx}px`;
      dot.style.top = `${ty}px`;
      dot.classList.remove('collecting');
      await sleep(900);
      dot.classList.add('collecting');
      const got: GazePoint[] = [];
      const off = engine.onGaze((g) => {
        total++;
        if (g.ok) {
          valid++;
          got.push(g);
        }
      });
      await sleep(1000);
      off();
      if (got.length < 3) continue;
      const mx = got.reduce((s, g) => s + g.x, 0) / got.length;
      const my = got.reduce((s, g) => s + g.y, 0) / got.length;
      errs.push(Math.hypot(mx - tx, my - ty));
      jit.push(Math.sqrt(got.reduce((s, g) => s + (g.x - mx) ** 2 + (g.y - my) ** 2, 0) / got.length));
      const cell = (x: number, y: number) => `${Math.min(2, Math.max(0, Math.floor((x / W) * 3)))}-${Math.min(2, Math.max(0, Math.floor((y / H) * 3)))}`;
      if (cell(mx, my) === cell(tx, ty)) hits++;
      results.push({ tx, ty, px: mx, py: my });
    }
  } finally {
    layer.remove();
  }
  const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN);
  return {
    meanErrPx: avg(errs),
    meanErrPct: (avg(errs) / diag) * 100,
    jitterPx: avg(jit),
    gridHit: results.length ? hits / results.length : 0,
    validRate: total ? valid / total : 0,
    points: results,
  };
}

/** Mostra o resultado do teste com um mapa alvo × estimativa. */
export function showEvalResult(r: EvalResult): Promise<void> {
  return new Promise((resolve) => {
    const layer = document.createElement('div');
    layer.className = 'eval-layer';
    const svgPts = r.points
      .map(
        (p) => `<line x1="${p.tx}" y1="${p.ty}" x2="${p.px}" y2="${p.py}" stroke="#facc15" stroke-width="2" stroke-dasharray="6 4"/>
        <circle cx="${p.tx}" cy="${p.ty}" r="10" fill="none" stroke="#4ade80" stroke-width="3"/>
        <circle cx="${p.px}" cy="${p.py}" r="7" fill="#f43f5e"/>`,
      )
      .join('');
    const fmt = (x: number, d = 0) => (Number.isFinite(x) ? x.toFixed(d) : '—');
    layer.innerHTML = `
      <svg width="${innerWidth}" height="${innerHeight}">${svgPts}</svg>
      <div class="eval-card">
        <h2>Resultado do teste</h2>
        <table>
          <tr><td>Erro médio</td><td><b>${fmt(r.meanErrPx)} px</b> (${fmt(r.meanErrPct, 1)}% da diagonal)</td></tr>
          <tr><td>Tremor (jitter)</td><td><b>${fmt(r.jitterPx)} px</b></td></tr>
          <tr><td>Acerto em grade 3×3</td><td><b>${fmt(r.gridHit * 100)}%</b></td></tr>
          <tr><td>Quadros confiáveis</td><td><b>${fmt(r.validRate * 100)}%</b></td></tr>
        </table>
        <p class="hint">Verde = alvo · Vermelho = média estimada</p>
        <button class="btn primary">Fechar</button>
      </div>`;
    document.body.appendChild(layer);
    layer.querySelector('button')!.addEventListener('click', () => {
      layer.remove();
      resolve();
    });
  });
}
