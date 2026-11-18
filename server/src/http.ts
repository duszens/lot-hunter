const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';

export class HttpError extends Error {
  status: number;
  constructor(status: number, url: string) {
    super(`HTTP ${status} dla ${url.split('?')[0]}`);
    this.status = status;
  }
}

/** GET JSON z timeoutem i ponawianiem przy 429/5xx/błędach sieci. */
export async function getJson<T>(url: string, opts: { retries?: number; timeoutMs?: number; headers?: Record<string, string> } = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': UA, accept: 'application/json', 'accept-language': 'pl-PL,pl;q=0.9', ...opts.headers },
        signal: AbortSignal.timeout(opts.timeoutMs ?? 20_000),
      });
      if (res.ok) return (await res.json()) as T;
      lastErr = new HttpError(res.status, url);
      if (res.status !== 429 && res.status < 500) throw lastErr;
    } catch (e) {
      if (e instanceof HttpError && e.status !== 429 && e.status < 500) throw e;
      lastErr = e;
    }
    await new Promise((r) => setTimeout(r, 800 * 2 ** attempt + Math.random() * 400));
  }
  throw lastErr;
}
