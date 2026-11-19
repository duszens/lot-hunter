/**
 * Wątek w tle: wczytuje dane i liczy okazje (static-engine.ts), żeby strona nie zamierała.
 * Przy szybkim przeklikiwaniu filtrów liczymy tylko najnowsze zapytanie o okazje — starsze dostają „superseded”.
 */
import * as engine from './static-engine';

type Msg = { id: number; kind: keyof typeof engine; args: unknown[] };
const queue: Msg[] = [];
let running = false;

self.onmessage = (e: MessageEvent<Msg>) => {
  queue.push(e.data);
  if (!running) {
    running = true;
    // najpierw odbieramy wszystkie oczekujące wiadomości, potem liczymy
    setTimeout(drain, 0);
  }
};

async function drain() {
  while (queue.length) {
    const msg = queue.shift()!;
    // nowsze zapytanie tego samego rodzaju czeka w kolejce — to pomijamy
    if ((msg.kind === 'deals' || msg.kind === 'weekends') && queue.some((m) => m.kind === msg.kind)) {
      self.postMessage({ id: msg.id, ok: false, error: 'superseded' });
      continue;
    }
    try {
      const value = await (engine[msg.kind] as (...a: unknown[]) => Promise<unknown>)(...msg.args);
      self.postMessage({ id: msg.id, ok: true, value });
    } catch (err) {
      self.postMessage({ id: msg.id, ok: false, error: (err as Error).message });
    }
  }
  running = false;
}
