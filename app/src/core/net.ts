import Peer, { type DataConnection } from 'peerjs';
import type { GazeFeatures } from './features';
import type { NeuralStatus } from './tracker';

/** Mensagens trocadas entre o celular (sensor) e o PC (tela). Só números — nenhuma imagem trafega. */
export type SensorMsg =
  | {
      t: 'f';
      v: number[] | null;
      h?: number[];
      n?: boolean;
      nb?: NeuralStatus;
      nm?: number;
      b: number;
      bl?: number;
      br?: number;
      ok: boolean;
      fps: number;
    }
  | { t: 'pong'; ts: number }
  | { t: 'hello'; ua: string };

export type ScreenMsg =
  | { t: 'ping'; ts: number }
  | { t: 'state'; text: string };

const PREFIX = 'olhar-et-';

function randomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

/** Lado PC: cria um código de pareamento e aguarda o celular. */
export function hostScreen(handlers: {
  onCode: (code: string) => void;
  onConnect: (conn: DataConnection) => void;
  onData: (msg: SensorMsg) => void;
  onDisconnect: () => void;
  onError: (err: Error) => void;
}): { peer: Peer; send: (m: ScreenMsg) => void } {
  const code = randomCode();
  const peer = new Peer(PREFIX + code, { debug: 1 });
  let current: DataConnection | null = null;
  peer.on('open', () => handlers.onCode(code));
  peer.on('error', (e) => handlers.onError(e as Error));
  peer.on('disconnected', () => peer.reconnect());
  peer.on('connection', (conn) => {
    current?.close();
    current = conn;
    conn.on('open', () => handlers.onConnect(conn));
    conn.on('data', (d) => handlers.onData(d as SensorMsg));
    conn.on('close', () => {
      if (current === conn) {
        current = null;
        handlers.onDisconnect();
      }
    });
  });
  return { peer, send: (m) => current?.open && current.send(m) };
}

/** Lado celular: conecta ao PC pelo código. */
export function joinScreen(
  code: string,
  handlers: {
    onOpen: () => void;
    onData: (msg: ScreenMsg) => void;
    onClose: () => void;
    onError: (err: Error) => void;
  },
): {
  peer: Peer;
  sendFeatures: (f: GazeFeatures | null, fps: number, nb?: NeuralStatus, nm?: number) => void;
  send: (m: SensorMsg) => void;
} {
  const peer = new Peer({ debug: 1 });
  let conn: DataConnection | null = null;
  peer.on('error', (e) => handlers.onError(e as Error));
  peer.on('open', () => {
    conn = peer.connect(PREFIX + code.trim().toLowerCase(), { serialization: 'json', reliable: false });
    conn.on('open', () => {
      conn!.send({ t: 'hello', ua: navigator.userAgent } satisfies SensorMsg);
      handlers.onOpen();
    });
    conn.on('data', (d) => handlers.onData(d as ScreenMsg));
    conn.on('close', handlers.onClose);
    conn.on('error', (e) => handlers.onError(e as Error));
  });
  const send = (m: SensorMsg) => {
    if (conn?.open) conn.send(m);
  };
  const sendFeatures = (f: GazeFeatures | null, fps: number, nb?: NeuralStatus, nm?: number) =>
    send({
      t: 'f',
      v: f ? f.v.map((x) => +x.toFixed(5)) : null,
      h: f ? f.head.map((x) => +x.toFixed(4)) : undefined,
      n: !!f?.neural,
      nb,
      nm: nm ? Math.round(nm) : 0,
      b: f ? +f.blink.toFixed(3) : 1,
      bl: f ? +f.blinkL.toFixed(3) : 1,
      br: f ? +f.blinkR.toFixed(3) : 1,
      ok: !!f?.ok,
      fps: Math.round(fps),
    });
  return { peer, sendFeatures, send };
}
