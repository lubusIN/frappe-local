import { Buffer } from 'node:buffer';
import net from 'node:net';

const DEFAULT_TIMEOUT_MS = 5000;
const MAX_ICON_BYTES = 2 * 1024 * 1024; // 2 MB cap
const MAX_REDIRECTS = 3;

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/svg+xml',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/avif',
]);

const isPrivateOrLocalHost = (hostname: string): boolean => {
  const lower = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === '0.0.0.0' ||
    lower === '::1'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const parts = lower.split('.').map((part) => Number.parseInt(part, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
    const [a, b] = parts as [number, number, number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }

  if (ipVersion === 6) {
    return lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:') || lower.startsWith('::ffff:127.');
  }

  return false;
};

const inferContentType = (url: URL, headerValue: string | null): string | null => {
  const raw = (headerValue || '').split(';')[0]?.trim().toLowerCase() ?? '';
  if (raw && ALLOWED_IMAGE_MIME_TYPES.has(raw)) {
    return raw;
  }
  if (!raw || raw === 'application/octet-stream') {
    const pathname = url.pathname.toLowerCase();
    if (pathname.endsWith('.svg')) return 'image/svg+xml';
    if (pathname.endsWith('.jpg') || pathname.endsWith('.jpeg')) return 'image/jpeg';
    if (pathname.endsWith('.webp')) return 'image/webp';
    if (pathname.endsWith('.gif')) return 'image/gif';
    if (pathname.endsWith('.ico')) return 'image/x-icon';
    if (pathname.endsWith('.png')) return 'image/png';
  }
  return null;
};

export async function fetchRemoteIconAsDataUrl(
  rawUrl: string,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<string | undefined> {
  if (!rawUrl || typeof rawUrl !== 'string') {
    return undefined;
  }

  let currentUrl: URL;
  try {
    currentUrl = new URL(rawUrl.trim());
  } catch {
    return undefined;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    for (let redirectsLeft = MAX_REDIRECTS; redirectsLeft >= 0; redirectsLeft--) {
      if (currentUrl.protocol !== 'http:' && currentUrl.protocol !== 'https:') {
        return undefined;
      }
      if (isPrivateOrLocalHost(currentUrl.hostname)) {
        return undefined;
      }

      const res = await globalThis.fetch(currentUrl.toString(), {
        signal: controller.signal,
        redirect: 'manual',
      });

      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || redirectsLeft === 0) {
          return undefined;
        }
        try {
          currentUrl = new URL(location, currentUrl);
        } catch {
          return undefined;
        }
        continue;
      }

      if (!res.ok) {
        return undefined;
      }

      const declaredLength = Number.parseInt(res.headers.get('content-length') || '', 10);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_ICON_BYTES) {
        return undefined;
      }

      const contentType = inferContentType(currentUrl, res.headers.get('content-type'));
      if (!contentType) {
        return undefined;
      }

      const arrayBuffer = await res.arrayBuffer();
      if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > MAX_ICON_BYTES) {
        return undefined;
      }

      const base64 = Buffer.from(arrayBuffer).toString('base64');
      return `data:${contentType};base64,${base64}`;
    }
    return undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeoutId);
  }
}
