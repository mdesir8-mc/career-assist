export interface FetchWithBackoffOptions {
  baseDelayMs?: number;
  fetchImpl?: typeof fetch;
  maxRetries?: number;
  retryableStatus?: (status: number) => boolean;
}

const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_MAX_RETRIES = 5;

export async function fetchWithBackoff(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: FetchWithBackoffOptions = {},
): Promise<Response> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const retryableStatus = options.retryableStatus ?? defaultRetryableStatus;

  for (let attempt = 0; ; attempt++) {
    const res = await fetchImpl(input, init);
    if (!retryableStatus(res.status) || attempt >= maxRetries) return res;

    const waitMs = retryAfterMs(res.headers) ?? 2 ** attempt * baseDelayMs;
    await drainBody(res);
    await sleep(waitMs);
  }
}

function defaultRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function retryAfterMs(headers: Headers): number | null {
  const retryAfter = headers.get("retry-after");
  if (!retryAfter) return null;

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000;

  const dateMs = Date.parse(retryAfter);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }

  return null;
}

async function drainBody(res: Response): Promise<void> {
  try {
    await res.text();
  } catch {
    // Best-effort drain before retrying.
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
