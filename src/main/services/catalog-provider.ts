import { toBenchVersion } from '@frappe-local/shared/core';
import { AppSchema, DEFAULT_BREWERY_URL, type AppCatalogItem } from '@frappe-local/shared/domain';
import fs from 'node:fs';
import { getBinaryPath } from '@frappe-local/main/utils';
import { fetchRemoteIconAsDataUrl } from '../../../scripts/utils/icon-fetcher.js';

export const APP_CATALOG_SEED_VERSION = 16;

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
    if (normalized === 'applications') {
      return 'applications';
    }
    if (normalized === 'compliance') {
      return 'compliance';
    }
    if (normalized === 'developer tools' || normalized === 'developer-tools') {
      return 'developer-tools';
    }
    if (normalized === 'extensions') {
      return 'extensions';
    }
    if (normalized === 'integrations') {
      return 'integrations';
    }
    if (normalized === 'utilities') {
      return 'utilities';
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
      minimumFrappeVersion: item.min_frappe_version?.trim() || undefined,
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
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const parsed = new URL(fetchUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        lastError = `Unsupported protocol: ${parsed.protocol}`;
        continue;
      }

      const controller = new AbortController();
      timeoutId = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(parsed.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });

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

      if (!rawApps || rawApps.length === 0) {
        lastError = 'Invalid catalog JSON format or empty apps list';
        continue;
      }

      const validApps: AppCatalogItem[] = [];
      for (const candidate of rawApps) {
        if (!isValidBreweryApp(candidate)) continue;
        try {
          validApps.push(normalizeCatalogProviderItem(candidate));
        } catch {
          // Skip malformed individual catalog entry instead of aborting the whole sync
        }
      }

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
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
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
  const isDefaultUrl = (() => {
    if (!normalizedInput) return true;
    try {
      const parsedInput = new URL(normalizedInput);
      const parsedDefault = new URL(normalizedDefault);
      return parsedInput.origin === parsedDefault.origin;
    } catch {
      return false;
    }
  })();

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
