import fs from 'node:fs';
import path from 'node:path';

export const FRAPPE_LOGO_URL =
  'https://raw.githubusercontent.com/frappe/frappe/develop/frappe/public/images/frappe-logo.png';

/**
 * Fetch and cache the official Frappe logo into `src/renderer/public/frappe-logo.png`.
 * Logs a warning instead of failing if offline.
 */
export async function cacheFrappeLogo(rootDir) {
  const target = path.join(rootDir, 'src', 'renderer', 'public', 'frappe-logo.png');
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(FRAPPE_LOGO_URL, { signal: controller.signal });
    clearTimeout(timeoutId);

    if (!res.ok) {
      console.warn(`Could not fetch Frappe logo: HTTP ${res.status} ${res.statusText}`);
      return false;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0) {
      console.warn('Fetched Frappe logo was empty.');
      return false;
    }

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buffer);
    console.log('Successfully cached src/renderer/public/frappe-logo.png!');
    return true;
  } catch (err) {
    console.warn(`Skipping Frappe logo cache: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
