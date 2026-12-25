import { toBenchVersion } from '@frappe-local/shared/core';
import { AppSchema, DEFAULT_BREWERY_URL, type AppCatalogItem } from '@frappe-local/shared/domain';
import fs from 'node:fs';
import { getBinaryPath } from '@frappe-local/main/utils';
import { fetchRemoteIconAsDataUrl } from '../../../scripts/utils/icon-fetcher.js';

export const APP_CATALOG_SEED_VERSION = 15;

/**
 * Matches the Frappe Marketplace & Brewery `index/apps.json` entry schema.
 */
export type BreweryAppItem = {
  name: string;
  title: string;
  description: string;
  repo: string;
  logo_url?: string;
  website?: string;
  documentation?: string;
  category?: string;
  categories?: string[];
  stars?: number;
  releases?: string;
  license?: string;
  demo?: string;
  screenshots?: string[];
  meta?: {
    source?: 'manual' | 'extracted';
    verified?: boolean;
    status?: 'active' | 'deprecated' | 'archived' | 'unmaintained';
    added_at?: string;
    updated_at?: string;
  };
  frappe_versions?: string[];
  min_frappe_version?: string;
  install_branches?: Record<string, string>;
  frappe_core_by_branch?: Record<string, string>;
  latest_by_branch?: Record<string, { version: string; commit: string }>;
  required_apps?: string[];
};

type BreweryResponse = {
  apps: BreweryAppItem[];
};

const mapCategory = (item: BreweryAppItem): string => {
  const candidates = [item.category, ...(item.categories ?? [])].filter(
    (value): value is string => Boolean(value && value.trim()),
  );

  for (const raw of candidates) {
    const normalized = raw.trim().toLowerCase();
    if (['core', 'business', 'productivity', 'learning', 'tools'].includes(normalized)) {
      return normalized;
    }
    if (normalized === 'customer relations' || normalized === 'crm-support' || normalized === 'crm & support') {
      return 'crm-support';
    }
    if (normalized === 'business & operations' || normalized === 'applications') {
      return 'business';
    }
    if (normalized === 'utilities' || normalized === 'developer tools' || normalized === 'integrations' || normalized === 'extensions') {
      return 'tools';
    }
  }

  return 'other';
};

const isValidBreweryApp = (app: unknown): app is BreweryAppItem => {
  if (!app || typeof app !== 'object') return false;
  const candidate = app as Partial<BreweryAppItem>;
  return Boolean(
    typeof candidate.name === 'string' && candidate.name.trim() &&
    typeof candidate.title === 'string' && candidate.title.trim() &&
    typeof candidate.repo === 'string' && candidate.repo.trim()
  );
};

export const normalizeCatalogProviderItem = (item: BreweryAppItem): AppCatalogItem => {
  const supportedBenchVersions = item.frappe_versions
    ? item.frappe_versions.map(toBenchVersion)
    : undefined;

  const installBranches: Record<string, string> = {};
  if (item.install_branches) {
    for (const [key, value] of Object.entries(item.install_branches)) {
      installBranches[toBenchVersion(key)] = value.trim();
    }
  }

  const requiredApps = item.required_apps
    ? item.required_apps.map((dep) => dep.trim().toLowerCase()).filter(Boolean)
    : undefined;

  return AppSchema.parse({
    id: item.name.trim().toLowerCase(),
    name: item.title.trim(),
    description: item.description?.trim() || 'No description available.',
    source: item.repo.trim(),
    installBranches: Object.keys(installBranches).length > 0 ? installBranches : undefined,
    latestByBranch:
      item.latest_by_branch && Object.keys(item.latest_by_branch).length > 0
        ? item.latest_by_branch
        : undefined,
    requiredApps: requiredApps && requiredApps.length > 0 ? requiredApps : undefined,
    version: 'latest',
    category: mapCategory(item),
    categories: item.categories || [],
    website: item.website?.trim() || undefined,
    documentation: item.documentation?.trim() || undefined,
    stars: typeof item.stars === 'number' ? item.stars : undefined,
    releases: item.releases?.trim() || undefined,
    license: item.license?.trim() || undefined,
    verified: item.meta?.verified || false,
    icon: item.logo_url?.trim() || undefined,
    compatibility: {
      minimumFrappeVersion: item.min_frappe_version?.trim(),
      supportedBenchVersions,
      frappeCoreByBranch:
        item.frappe_core_by_branch && Object.keys(item.frappe_core_by_branch).length > 0
          ? item.frappe_core_by_branch
          : undefined,
    },
  });
};

export const getDefaultAppCatalogSeed = (): AppCatalogItem[] => {
  try {
    const appsJsonPath = getBinaryPath('apps.json');
    if (!fs.existsSync(appsJsonPath)) {
      console.warn('apps.json not found in bin directory at', appsJsonPath);
      return [];
    }
    const appsJsonContent = fs.readFileSync(appsJsonPath, 'utf8');
    const breweryResponse: BreweryResponse = JSON.parse(appsJsonContent);
    return (breweryResponse.apps || [])
      .filter(isValidBreweryApp)
      .map(normalizeCatalogProviderItem);
  } catch (error) {
    console.error('Failed to load apps.json catalog seed:', error);
    return [];
  }
};

export const fetchBreweryCatalog = async (
  inputUrl?: string
): Promise<{ success: boolean; apps: AppCatalogItem[]; url?: string; error?: string }> => {
  const targetUrl = (inputUrl || DEFAULT_BREWERY_URL).trim();
  const urlsToTry: string[] = [];

  if (targetUrl.endsWith('.json')) {
    urlsToTry.push(targetUrl);
  } else {
    const baseUrl = targetUrl.replace(/\/+$/, '');
    urlsToTry.push(`${baseUrl}/index/apps.json`);
    urlsToTry.push(`${baseUrl}/apps.json`);
    urlsToTry.push(`${baseUrl}`);
  }

  let lastError = 'No URL attempted';

  for (const fetchUrl of urlsToTry) {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(fetchUrl, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      clearTimeout(timeoutId);

      if (!res.ok) {
        lastError = `HTTP ${res.status}: ${res.statusText}`;
        continue;
      }

      const json = await res.json();
      const rawApps: unknown[] | null = Array.isArray(json)
        ? json
        : (json && typeof json === 'object' && Array.isArray((json as BreweryResponse).apps)
            ? (json as BreweryResponse).apps
            : null);

      if (!rawApps || !Array.isArray(rawApps) || rawApps.length === 0) {
        lastError = 'Invalid catalog JSON format or empty apps list';
        continue;
      }

      const validApps = rawApps
        .filter(isValidBreweryApp)
        .map(normalizeCatalogProviderItem);

      if (validApps.length === 0) {
        lastError = 'Catalog JSON did not contain any valid app definitions';
        continue;
      }

      return {
        success: true,
        apps: validApps,
        url: fetchUrl,
      };
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
  }

  return {
    success: false,
    apps: [],
    error: lastError,
  };
};

export const cacheCatalogIcons = async (apps: AppCatalogItem[]): Promise<AppCatalogItem[]> => {
  return Promise.all(
    apps.map(async (app) => {
      if (app.icon && (app.icon.startsWith('http://') || app.icon.startsWith('https://'))) {
        const dataUrl = await fetchRemoteIconAsDataUrl(app.icon, 5000);
        if (dataUrl && typeof dataUrl === 'string') {
          return { ...app, icon: dataUrl };
        }
      }
      return app;
    })
  );
};

export const syncAppCatalogFromBrewery = async (
  breweryUrl: string | undefined,
  appCatalogRepo: { sync?: (apps: AppCatalogItem[]) => Promise<void> }
): Promise<{ success: boolean; apps: AppCatalogItem[]; error?: string }> => {
  const primaryResult = await fetchBreweryCatalog(breweryUrl);
  if (primaryResult.success) {
    const cachedApps = await cacheCatalogIcons(primaryResult.apps);
    if (appCatalogRepo.sync) await appCatalogRepo.sync(cachedApps);
    return { ...primaryResult, apps: cachedApps };
  }

  const normalizedInput = (breweryUrl || '').trim().replace(/\/+$/, '');
  const normalizedDefault = DEFAULT_BREWERY_URL.replace(/\/+$/, '');
  const isDefaultUrl = !normalizedInput ||
    normalizedInput === normalizedDefault ||
    normalizedInput === `${normalizedDefault}/index/apps.json` ||
    normalizedInput === `${normalizedDefault}/apps.json` ||
    normalizedInput.includes('frappe-brewery.lubus.in');

  if (!isDefaultUrl) {
    const fallbackResult = await fetchBreweryCatalog(DEFAULT_BREWERY_URL);
    if (fallbackResult.success) {
      const cachedApps = await cacheCatalogIcons(fallbackResult.apps);
      if (appCatalogRepo.sync) await appCatalogRepo.sync(cachedApps);
      return { ...fallbackResult, apps: cachedApps };
    }
  }

  return {
    success: false,
    apps: [],
    error: primaryResult.error || 'Failed to fetch catalog',
  };
};
