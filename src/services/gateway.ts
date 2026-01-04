import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_KEY = 'remotecontrolui:gateway:resolved';

const warmupInFlight = new Map<string, Promise<void>>();

type ResolvedCache = {
  // originalBaseUrl: e.g. http://ir-gateway.local:8088
  originalBaseUrl: string;
  // resolvedBaseUrl: e.g. http://192.168.1.41:8088
  resolvedBaseUrl: string;
  resolvedAt: number;
};

export function normalizeBaseUrl(input: string) {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return withScheme.replace(/\/+$/, '');
}

function isMdnsHost(baseUrl: string) {
  return /\.local(?::\d+)?$/i.test(baseUrl.replace(/^https?:\/\//i, ''));
}

async function loadCache(): Promise<ResolvedCache | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ResolvedCache;
    if (!parsed?.originalBaseUrl || !parsed?.resolvedBaseUrl) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function saveCache(cache: ResolvedCache) {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(cache));
}

export async function getPreferredBaseUrl(originalBaseUrl: string) {
  const base = normalizeBaseUrl(originalBaseUrl);
  if (!base) return '';

  // If not mDNS, just return it.
  if (!isMdnsHost(base)) return base;

  // If we already resolved recently, use the cached IP directly.
  const cache = await loadCache();
  if (cache && cache.originalBaseUrl === base) {
    return cache.resolvedBaseUrl;
  }

  return base;
}

export async function warmupResolveBaseUrl(originalBaseUrl: string) {
  const base = normalizeBaseUrl(originalBaseUrl);
  if (!base || !isMdnsHost(base)) return;

  const existing = warmupInFlight.get(base);
  if (existing) return existing;

  // Resolve by calling /status once (over mDNS) and reading returned ip.
  // This still uses mDNS once, but we avoid paying the cost on every request.
  const task = (async () => {
    try {
      const res = await fetch(`${base}/status`, { method: 'GET' });
      if (!res.ok) return;
      const text = await res.text().catch(() => '');
      let json: any = null;
      try {
        json = text ? JSON.parse(text) : null;
      } catch {
        return;
      }
      const ip = typeof json?.ip === 'string' ? json.ip : '';
      if (!ip) return;

      const port = (() => {
        const m = base.match(/:(\d+)$/);
        return m ? m[1] : '8088';
      })();

      const resolved = `http://${ip}:${port}`;
      await saveCache({ originalBaseUrl: base, resolvedBaseUrl: resolved, resolvedAt: Date.now() });
    } catch {
      // ignore
    } finally {
      warmupInFlight.delete(base);
    }
  })();

  warmupInFlight.set(base, task);
  return task;
}

async function tryFetch(url: string, init?: RequestInit) {
  return fetch(url, init);
}

export async function fetchGateway(
  originalBaseUrl: string,
  path: string,
  init?: RequestInit
) {
  const base = normalizeBaseUrl(originalBaseUrl);
  const p = path.startsWith('/') ? path : `/${path}`;

  const preferred = await getPreferredBaseUrl(base);

  try {
    const res = await tryFetch(`${preferred}${p}`, init);
    if (res.ok) return res;
    // If preferred is cached IP and it failed, fallback to original (mDNS) once.
    if (preferred !== base) {
      const fallbackRes = await tryFetch(`${base}${p}`, init);
      if (fallbackRes.ok) {
        // IP may have changed; refresh cache without blocking UI.
        void warmupResolveBaseUrl(base);
      }
      return fallbackRes;
    }
    return res;
  } catch {
    // If cached IP failed (network change), fall back to mDNS.
    if (preferred !== base) {
      const fallbackRes = await tryFetch(`${base}${p}`, init);
      if (fallbackRes.ok) {
        void warmupResolveBaseUrl(base);
      }
      return fallbackRes;
    }
    throw new Error('Network request failed');
  }
}
