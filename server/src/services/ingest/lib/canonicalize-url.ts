const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export interface ResolveCanonicalUrlOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  userAgent?: string;
}

export function canonicalizeUrl(rawUrl: string | null | undefined): string | null {
  const parsed = parseUrl(rawUrl);
  if (!parsed || !isKnownAtsHost(parsed.hostname)) return null;
  return stripQueryHashAndTrailingSlash(parsed);
}

export async function resolveCanonicalUrl(
  rawUrl: string | null | undefined,
  options: ResolveCanonicalUrlOptions = {},
): Promise<string | null> {
  const direct = canonicalizeUrl(rawUrl);
  if (direct) return direct;

  const parsed = parseUrl(rawUrl);
  if (!parsed || !isRedirectWrapper(parsed.hostname)) return null;

  const redirected = await followOneHeadRedirect(parsed.toString(), options);
  return canonicalizeUrl(redirected);
}

function parseUrl(rawUrl: string | null | undefined): URL | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl);
  } catch {
    return null;
  }
}

function isKnownAtsHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "jobs.ashbyhq.com" ||
    host === "jobs.lever.co" ||
    host === "boards.greenhouse.io" ||
    host === "jobs.smartrecruiters.com" ||
    host === "apply.workable.com" ||
    host.endsWith(".recruitee.com") ||
    host.endsWith(".personio.de")
  );
}

function isRedirectWrapper(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return (
    host === "adzuna.com" ||
    host.endsWith(".adzuna.com") ||
    host === "jobicy.com" ||
    host.endsWith(".jobicy.com")
  );
}

function stripQueryHashAndTrailingSlash(url: URL): string {
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

async function followOneHeadRedirect(rawUrl: string, options: ResolveCanonicalUrlOptions): Promise<string | null> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 5000);

  try {
    const res = await fetchImpl(rawUrl, {
      method: "HEAD",
      redirect: "manual",
      headers: options.userAgent ? { "user-agent": options.userAgent } : undefined,
      signal: controller.signal,
    });
    if (!REDIRECT_STATUSES.has(res.status)) return null;

    const location = res.headers.get("location");
    if (!location) return null;
    return new URL(location, rawUrl).toString();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
