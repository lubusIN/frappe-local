import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchRemoteIconAsDataUrl } from './utils/icon-fetcher.js';
import { cacheFrappeLogo } from './utils/frappe-logo.js';
import { cacheFrappeReleases } from './utils/frappe-releases.js';

const DEFAULT_URL = 'https://frappe-brewery.lubus.in/index/apps.json';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TARGET = path.join(ROOT, 'bin', 'apps.json');

async function loadCatalog(source) {
  if (/^https?:\/\//i.test(source)) {
    const res = await fetch(source, { headers: { Accept: 'application/json' } });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${source}: HTTP ${res.status} ${res.statusText}`);
    }
    return res.json();
  }
  const resolved = path.resolve(ROOT, source);
  return JSON.parse(fs.readFileSync(resolved, 'utf8'));
}

async function main() {
  const source = process.argv[2] || DEFAULT_URL;
  console.log(`Syncing catalog from ${source}...`);
  const appsData = await loadCatalog(source);

  if (!appsData || !Array.isArray(appsData.apps)) {
    throw new Error('Invalid catalog JSON: expected an object with an "apps" array');
  }

  let imagesCached = 0;
  for (const app of appsData.apps) {
    if (app.logo_url && app.logo_url.startsWith('http')) {
      const dataUrl = await fetchRemoteIconAsDataUrl(app.logo_url, 10000);
      if (dataUrl && typeof dataUrl === 'string') {
        app.logo_url = dataUrl;
        imagesCached++;
      }
    }
  }

  fs.mkdirSync(path.dirname(TARGET), { recursive: true });
  fs.writeFileSync(TARGET, `${JSON.stringify(appsData, null, 2)}\n`, 'utf8');
  console.log(`Updated bin/apps.json (${appsData.apps.length} apps, ${imagesCached} icons cached).`);

  await cacheFrappeLogo(ROOT);
  await cacheFrappeReleases(ROOT);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
