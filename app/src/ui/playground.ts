import type { GazeClicker } from '../core/clicker';

const SOURCE_LABEL: Record<string, string> = {
  dwell: 'Fixação',
  'wink-left': 'Piscada (E)',
  'wink-right': 'Piscada (D)',
};

let beepCtx: AudioContext | null = null;
function playBeep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!beepCtx) beepCtx = new Ctx();
    if (beepCtx.state === 'suspended') void beepCtx.resume();
    const t = beepCtx.currentTime;
    const osc = beepCtx.createOscillator();
    const gain = beepCtx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(523.25, t);
    osc.frequency.setValueAtTime(659.25, t + 0.08);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(gain);
    gain.connect(beepCtx.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  } catch {
    /* áudio bloqueado */
  }
}

function speakHello() {
  try {
    const u = new SpeechSynthesisUtterance('Olá! Rastreamento ocular funcionando.');
    u.lang = 'pt-BR';
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  } catch {
    /* sem síntese de voz */
  }
}

interface ButtonDef {
  id: string;
  icon: string;
  label: string;
  sub?: string;
}

const BUTTONS: ButtonDef[] = [
  { id: 'count', icon: '➕', label: 'Contador', sub: '0 cliques' },
  { id: 'light', icon: '💡', label: 'Luz', sub: 'Desligada' },
  { id: 'beep', icon: '🔔', label: 'Bip', sub: 'Tocar som' },
  { id: 'blue', icon: '🔵', label: 'Azul', sub: 'Cor do tema' },
  { id: 'target', icon: '🎯', label: 'Modo alvo', sub: 'Desativado' },
  { id: 'green', icon: '🟢', label: 'Verde', sub: 'Cor do tema' },
  { id: 'speak', icon: '🗣️', label: 'Falar "Olá!"', sub: 'Voz pt-BR' },
  { id: 'purple', icon: '🟣', label: 'Roxo', sub: 'Cor do tema' },
  { id: 'reset', icon: '🔄', label: 'Zerar', sub: 'Limpar tudo' },
];

/**
 * Área de botões grandes pós-calibração (grade 3×3) para testar cliques por fixação
 * ou piscadela unilateral, tanto embutida na página quanto em tela cheia.
 */
export function createPlayground(root: HTMLElement, clicker: GazeClicker) {
  root.insertAdjacentHTML(
    'beforeend',
    `<section class="playground" hidden>
      <div class="pg-top">
        <div class="pg-info">
          <h2>Área de teste de cliques</h2>
          <p class="pg-stats">Olhe para um botão e mantenha parado ou pisque um olho para clicar.</p>
        </div>
        <button class="btn" data-pg-full>Tela cheia</button>
      </div>
      <div class="pg-grid">
        ${BUTTONS.map(
          (b) => `<button type="button" class="pg-btn" data-gaze-click data-id="${b.id}">
            <div class="ring"></div>
            <span class="pg-icon">${b.icon}</span>
            <span class="pg-label">${b.label}</span>
            <small class="pg-sub">${b.sub ?? ''}</small>
          </button>`,
        ).join('')}
      </div>
    </section>`,
  );

  const section = root.querySelector<HTMLElement>('.playground')!;
  const stats = section.querySelector<HTMLParagraphElement>('.pg-stats')!;
  const fullBtn = section.querySelector<HTMLButtonElement>('[data-pg-full]')!;
  const btns = [...section.querySelectorAll<HTMLButtonElement>('.pg-btn')];
  const byId = (id: string) => section.querySelector<HTMLButtonElement>(`.pg-btn[data-id="${id}"]`)!;

  let count = 0;
  let totalClicks = 0;
  let lastClickText = '';
  let lightOn = false;
  let targetMode = false;
  let activeTargetId: string | null = null;
  let targetShownAt = 0;
  let hits = 0;
  let attempts = 0;
  const reactions: number[] = [];

  const updateStats = () => {
    const parts: string[] = [];
    if (lastClickText) parts.push(lastClickText);
    parts.push(`Total: ${totalClicks}`);
    if (targetMode) {
      const avgMs = reactions.length ? Math.round(reactions.reduce((a, b) => a + b, 0) / reactions.length) : 0;
      parts.push(`Alvos: ${hits}/${attempts}${reactions.length ? ` · tempo médio: ${avgMs} ms` : ''}`);
    }
    stats.textContent = parts.join(' · ');
  };

  const pickNextTarget = () => {
    btns.forEach((b) => b.classList.remove('target-active'));
    if (!targetMode) {
      activeTargetId = null;
      return;
    }
    const pool = btns.filter((b) => b.dataset.id !== 'target' && b.dataset.id !== activeTargetId);
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    activeTargetId = chosen.dataset.id!;
    chosen.classList.add('target-active');
    targetShownAt = performance.now();
  };

  const setAccent = (color: string) => {
    section.style.setProperty('--pg-accent', color);
  };

  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id!;
      const src = btn.dataset.gazeSource;
      const method = (src && SOURCE_LABEL[src]) || 'Mouse';

      btn.classList.remove('flash');
      void btn.offsetWidth;
      btn.classList.add('flash');
      setTimeout(() => btn.classList.remove('flash'), 450);

      totalClicks++;
      const label = btn.querySelector('.pg-label')!.textContent!;
      lastClickText = `Último: ${label} (${method})`;

      if (targetMode && id !== 'target' && id !== 'reset') {
        attempts++;
        if (id === activeTargetId) {
          hits++;
          reactions.push(performance.now() - targetShownAt);
          pickNextTarget();
        }
      }

      switch (id) {
        case 'count':
          count++;
          btn.querySelector('.pg-sub')!.textContent = `${count} ${count === 1 ? 'clique' : 'cliques'}`;
          break;
        case 'light':
          lightOn = !lightOn;
          btn.classList.toggle('lit', lightOn);
          btn.querySelector('.pg-sub')!.textContent = lightOn ? 'Ligada' : 'Desligada';
          break;
        case 'beep':
          playBeep();
          break;
        case 'blue':
          setAccent('#38bdf8');
          break;
        case 'green':
          setAccent('#4ade80');
          break;
        case 'purple':
          setAccent('#a855f7');
          break;
        case 'speak':
          speakHello();
          break;
        case 'target':
          targetMode = !targetMode;
          btn.classList.toggle('lit', targetMode);
          btn.querySelector('.pg-sub')!.textContent = targetMode ? 'Ativo' : 'Desativado';
          if (targetMode) {
            hits = 0;
            attempts = 0;
            reactions.length = 0;
            pickNextTarget();
          } else {
            pickNextTarget();
          }
          break;
        case 'reset':
          count = 0;
          totalClicks = 0;
          lightOn = false;
          targetMode = false;
          hits = 0;
          attempts = 0;
          reactions.length = 0;
          lastClickText = '';
          byId('count').querySelector('.pg-sub')!.textContent = '0 cliques';
          byId('light').classList.remove('lit');
          byId('light').querySelector('.pg-sub')!.textContent = 'Desligada';
          byId('target').classList.remove('lit');
          byId('target').querySelector('.pg-sub')!.textContent = 'Desativado';
          setAccent('#38bdf8');
          pickNextTarget();
          stats.textContent = 'Contador e testes zerados.';
          return;
      }
      updateStats();
    });
  });

  let fsResolve: (() => void) | null = null;

  const exitFullscreen = () => {
    if (!section.classList.contains('fullscreen')) return;
    section.classList.remove('fullscreen');
    fullBtn.textContent = 'Tela cheia';
    clicker.popScope(section);
    removeEventListener('keydown', onKey);
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    fsResolve?.();
    fsResolve = null;
  };

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') exitFullscreen();
  };

  const openFullscreen = () => {
    if (section.classList.contains('fullscreen')) return Promise.resolve();
    section.hidden = false;
    section.classList.add('fullscreen');
    fullBtn.textContent = 'Sair (Esc)';
    clicker.pushScope(section);
    addEventListener('keydown', onKey);
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    return new Promise<void>((resolve) => {
      fsResolve = resolve;
    });
  };

  fullBtn.addEventListener('click', () => {
    if (section.classList.contains('fullscreen')) exitFullscreen();
    else void openFullscreen();
  });

  return {
    setVisible: (v: boolean) => {
      section.hidden = !v;
    },
    openFullscreen,
  };
}
