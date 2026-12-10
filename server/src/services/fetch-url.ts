import dns from 'node:dns/promises';
import net from 'node:net';
import { config } from '../config.ts';

export class FetchBlockedError extends Error {
  reason: string;
  constructor(reason: string) {
    super(`URL not allowed: ${reason}`);
    this.reason = reason;
  }
}

/** RFC1918 / loopback / link-local / metadata / CGNAT / IPv6 equivalents. */
export function isPrivateAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return true;
    const [a, b] = parts as [number, number, number, number];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local + cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 192 && b === 0) return true;
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fe80') || lower.startsWith('fc') || lower.startsWith('fd')) return true;
    if (lower.startsWith('::ffff:')) {
      const mapped = lower.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) return isPrivateAddress(mapped);
      return true;
    }
    return false;
  }
  return true; // not an IP => treat as unsafe
}

/** Validate protocol, credentials and host shape before any DNS work. */
export function validateUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new FetchBlockedError('that is not a valid absolute URL');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new FetchBlockedError('only http and https URLs can be fetched');
  }
  if (url.username || url.password) throw new FetchBlockedError('URLs with credentials are rejected');
  const host = url.hostname.toLowerCase();
  if (!host) throw new FetchBlockedError('missing hostname');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata' ||
    host === 'metadata.google.internal'
  ) {
    throw new FetchBlockedError('local and internal hostnames are blocked');
  }
  if (net.isIP(host) && isPrivateAddress(host)) {
    throw new FetchBlockedError('private network addresses are blocked');
  }
  if (url.port && !['80', '443', '8080', '8443'].includes(url.port)) {
    throw new FetchBlockedError('unusual ports are blocked');
  }
  return url;
}

async function assertPublicDns(hostname: string): Promise<void> {
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw new FetchBlockedError('private network address');
    return;
  }
  let records: { address: string }[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new FetchBlockedError('hostname could not be resolved');
  }
  if (!records.length) throw new FetchBlockedError('hostname did not resolve');
  for (const record of records) {
    if (isPrivateAddress(record.address)) {
      throw new FetchBlockedError('hostname resolves to a private network address');
    }
  }
}

// ── robots.txt ──────────────────────────────────────────────

interface RobotsGroup {
  agents: string[];
  allow: string[];
  disallow: string[];
}

/** Split a robots.txt document into agent groups (consecutive user-agent lines share a group). */
export function parseRobotsGroups(txt: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of txt.split(/\r?\n/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const sep = line.indexOf(':');
    if (sep === -1) continue;
    const key = line.slice(0, sep).trim().toLowerCase();
    const value = line.slice(sep + 1).trim();
    if (key === 'user-agent') {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    if (!current) continue;
    lastWasAgent = false;
    if (key === 'allow') current.allow.push(value);
    else if (key === 'disallow') current.disallow.push(value);
  }
  return groups;
}

function robotsPatternMatches(pattern: string, path: string): boolean {
  if (!pattern) return false;
  const anchored = pattern.endsWith('$');
  const body = anchored ? pattern.slice(0, -1) : pattern;
  const regex = new RegExp(
    `^${body
      .split('*')
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*')}${anchored ? '$' : ''}`,
  );
  return regex.test(path);
}

/**
 * Evaluate robots.txt for a specific crawler token. The longest matching rule
 * wins and `Allow` wins ties, per the widely implemented convention.
 */
export function robotsAllows(robotsTxt: string, pathWithQuery: string, agentToken = 'opencallbot'): boolean {
  const groups = parseRobotsGroups(robotsTxt);
  const token = agentToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== '*' && a && token.includes(a)));
  const wildcard = groups.filter((g) => g.agents.includes('*'));
  const applicable = specific.length ? specific : wildcard;
  if (!applicable.length) return true;

  let bestLength = -1;
  let bestAllows = true;
  for (const group of applicable) {
    for (const rule of group.allow) {
      if (robotsPatternMatches(rule, pathWithQuery) && rule.length > bestLength) {
        bestLength = rule.length;
        bestAllows = true;
      }
    }
    for (const rule of group.disallow) {
      if (robotsPatternMatches(rule, pathWithQuery) && rule.length > bestLength) {
        bestLength = rule.length;
        bestAllows = false;
      } else if (robotsPatternMatches(rule, pathWithQuery) && rule.length === bestLength && !bestAllows) {
        // tie between rules of equal specificity: Allow wins
        bestAllows = true;
      }
    }
  }
  return bestLength === -1 ? true : bestAllows;
}

const robotsCache = new Map<string, { expiresAt: number; txt: string | null }>();
const ROBOTS_TTL_MS = 10 * 60_000;

async function loadRobots(origin: string): Promise<string | null> {
  const cached = robotsCache.get(origin);
  if (cached && cached.expiresAt > Date.now()) return cached.txt;
  let txt: string | null = null;
  try {
    const url = validateUrl(`${origin}/robots.txt`);
    await assertPublicDns(url.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(config.fetch.timeoutMs, 4000));
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'user-agent': config.fetch.userAgent, accept: 'text/plain' },
      });
      if (response.ok) txt = (await response.text()).slice(0, 100_000);
    } finally {
      clearTimeout(timer);
    }
  } catch {
    txt = null; // unreachable robots.txt is treated as "no restrictions"
  }
  robotsCache.set(origin, { expiresAt: Date.now() + ROBOTS_TTL_MS, txt });
  return txt;
}

/** Refuse to fetch a path its own robots.txt disallows for our crawler token. */
export async function assertRobotsAllowed(url: URL): Promise<void> {
  const txt = await loadRobots(url.origin);
  if (!txt) return;
  if (!robotsAllows(txt, `${url.pathname}${url.search}`)) {
    throw new FetchBlockedError('the site’s robots.txt disallows automated retrieval of this page');
  }
}

// ── Per-host politeness ─────────────────────────────────────

const MIN_HOST_INTERVAL_MS = 1000;
const hostQueues = new Map<string, Promise<void>>();
const lastHostFetch = new Map<string, number>();

/** Serialise requests to the same host and keep at least one second between them. */
async function throttleHost(host: string): Promise<void> {
  const previous = hostQueues.get(host) ?? Promise.resolve();
  let release: () => void = () => {};
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  hostQueues.set(host, previous.then(() => current));
  await previous;
  try {
    const since = Date.now() - (lastHostFetch.get(host) ?? 0);
    if (since < MIN_HOST_INTERVAL_MS) {
      await new Promise((resolve) => setTimeout(resolve, MIN_HOST_INTERVAL_MS - since));
    }
    lastHostFetch.set(host, Date.now());
  } finally {
    release();
  }
}

export interface FetchedDocument {
  status: number;
  contentType: string;
  body: string;
  finalUrl: string;
  bytes: number;
}

/**
 * Rate-limited, size-capped, redirect-revalidated retrieval.
 * Never sends credentials or custom auth; identifies itself honestly.
 */
export async function safeFetch(rawUrl: string): Promise<FetchedDocument> {
  let current = validateUrl(rawUrl);
  for (let hop = 0; hop <= config.fetch.maxRedirects; hop++) {
    await assertPublicDns(current.hostname);
    await assertRobotsAllowed(current);
    await throttleHost(current.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.fetch.timeoutMs);
    let response: Response;
    try {
      response = await fetch(current, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': config.fetch.userAgent,
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,application/pdf;q=0.8',
          'accept-language': 'en;q=0.9',
        },
      });
    } catch (err) {
      clearTimeout(timer);
      if ((err as Error).name === 'AbortError') {
        throw new Error('The source took too long to respond.');
      }
      throw new Error('The source could not be reached.');
    }
    clearTimeout(timer);

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get('location');
      if (!location) throw new Error('The source redirected without a destination.');
      current = validateUrl(new URL(location, current).toString());
      continue;
    }

    const contentType = (response.headers.get('content-type') ?? '').toLowerCase();
    const allowed =
      contentType.includes('text/html') ||
      contentType.includes('application/xhtml') ||
      contentType.includes('text/plain') ||
      contentType.includes('application/pdf') ||
      contentType === '';
    if (!allowed) throw new Error(`Unsupported content type: ${contentType.split(';')[0]}`);

    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          bytes += value.byteLength;
          if (bytes > config.fetch.maxBytes) {
            await reader.cancel();
            throw new Error('The source document is too large to process.');
          }
          chunks.push(value);
        }
      }
    }
    const buffer = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return {
      status: response.status,
      contentType,
      body: buffer.toString('utf8'),
      finalUrl: current.toString(),
      bytes,
    };
  }
  throw new Error('Too many redirects.');
}

/** Check a source URL without downloading the whole document. */
export async function checkSourceHealth(rawUrl: string): Promise<{
  ok: boolean;
  status: number | null;
  detail: string;
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  try {
    const url = validateUrl(rawUrl);
    await assertPublicDns(url.hostname);
    await assertRobotsAllowed(url);
    await throttleHost(url.hostname);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.fetch.timeoutMs);
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'user-agent': config.fetch.userAgent, accept: 'text/html,*/*;q=0.8' },
      });
    } finally {
      clearTimeout(timer);
    }
    const ok = response.status >= 200 && response.status < 400;
    return {
      ok,
      status: response.status,
      detail: ok ? 'Source responded successfully.' : `Source responded with HTTP ${response.status}.`,
      checkedAt,
    };
  } catch (err) {
    return {
      ok: false,
      status: null,
      detail: err instanceof FetchBlockedError ? err.reason : (err as Error).message,
      checkedAt,
    };
  }
}
