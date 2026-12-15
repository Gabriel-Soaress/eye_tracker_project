/** Abre a câmera frontal em até 1080p e conecta ao elemento <video>. */
export async function openFrontCamera(video: HTMLVideoElement): Promise<MediaStream> {
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new Error('A câmera só funciona em conexão segura (HTTPS) e em navegador compatível (ex.: Chrome).');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: 'user',
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: 30 },
      },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    if (name === 'NotAllowedError') throw new Error('Permissão da câmera negada. Libere a câmera nas configurações do navegador e recarregue.');
    if (name === 'NotFoundError' || name === 'OverconstrainedError') throw new Error('Nenhuma câmera encontrada neste aparelho.');
    if (name === 'NotReadableError') throw new Error('A câmera está em uso por outro aplicativo. Feche-o e recarregue.');
    throw e;
  }
  video.srcObject = stream;
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  await video.play();
  return stream;
}

export interface ZoomRange {
  min: number;
  max: number;
  step: number;
  current: number;
}

/** Verifica se a câmera suporta controle de zoom (óptico ou digital). */
export function getZoomRange(stream: MediaStream): ZoomRange | null {
  try {
    const track = stream.getVideoTracks()[0];
    if (!track || typeof track.getCapabilities !== 'function') return null;
    const caps = track.getCapabilities() as MediaTrackCapabilities & {
      zoom?: { min: number; max: number; step?: number };
    };
    if (!caps.zoom || caps.zoom.max <= caps.zoom.min) return null;
    const settings = track.getSettings() as MediaTrackSettings & { zoom?: number };
    return {
      min: caps.zoom.min,
      max: caps.zoom.max,
      step: caps.zoom.step || 0.1,
      current: settings.zoom ?? caps.zoom.min,
    };
  } catch {
    return null;
  }
}

export async function setCameraZoom(stream: MediaStream, zoom: number): Promise<boolean> {
  try {
    const track = stream.getVideoTracks()[0];
    if (!track) return false;
    await track.applyConstraints({ advanced: [{ zoom }] } as unknown as MediaTrackConstraints);
    return true;
  } catch {
    return false;
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

/** Mantém a tela ligada (útil no celular usado como sensor). */
export async function keepScreenAwake(): Promise<() => void> {
  let lock: WakeLockSentinel | null = null;
  const request = async () => {
    try {
      lock = await navigator.wakeLock?.request('screen');
    } catch {
      /* sem suporte ou negado: segue sem bloqueio */
    }
  };
  await request();
  const onVisible = () => {
    if (document.visibilityState === 'visible') void request();
  };
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    void lock?.release();
  };
}
