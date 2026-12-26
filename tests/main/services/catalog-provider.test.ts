import { describe, expect, it, vi, afterEach } from 'vitest';
import { fetchBreweryCatalog, normalizeCatalogProviderItem, syncAppCatalogFromBrewery } from '../../../src/main/services/catalog-provider';

describe('catalog provider normalization', () => {
  it('normalizes marketplace/brewery schema fields and maps categories properly', () => {
    const normalized = normalizeCatalogProviderItem({
      name: ' ERPNext ',
      title: ' ERPNext ',
      description: ' ERP platform ',
      repo: ' https://github.com/frappe/erpnext ',
      logo_url: ' https://example.com/erpnext.svg ',
      website: ' https://frappe.io/erpnext ',
      documentation: ' https://docs.erpnext.com ',
      stars: 42000,
      releases: 'apps/erpnext.json',
      category: 'Applications',
      categories: ['Accounting & Finance', 'CRM & Support'],
      install_branches: {
        ' 16 ': ' version-16 ',
      },
      required_apps: [' frappe '],
      frappe_versions: [' 16 ', ' develop '],
    });

    expect(normalized.id).toBe('erpnext');
    expect(normalized.name).toBe('ERPNext');
    expect(normalized.source).toBe('https://github.com/frappe/erpnext');
    expect(normalized.icon).toBe('https://example.com/erpnext.svg');
    expect(normalized.website).toBe('https://frappe.io/erpnext');
    expect(normalized.documentation).toBe('https://docs.erpnext.com');
    expect(normalized.stars).toBe(42000);
    expect(normalized.releases).toBe('apps/erpnext.json');
    expect(normalized.installBranches?.['version-16']).toBe('version-16');
    expect(normalized.requiredApps).toEqual(['frappe']);
    expect(normalized.compatibility.supportedBenchVersions).toEqual(['version-16', 'develop']);
    expect(normalized.category).toBe('applications');
    expect(normalized.version).toBe('latest');
  });

  it('handles empty properties gracefully', () => {
    const normalized = normalizeCatalogProviderItem({
      name: 'minimal',
      title: 'Minimal App',
      description: '',
      repo: 'https://github.com/frappe/minimal',
    });

    expect(normalized.id).toBe('minimal');
    expect(normalized.category).toBe('other');
    expect(normalized.description).toBe('No description available.');
    expect(normalized.version).toBe('latest');
  });
});

describe('fetchBreweryCatalog and syncAppCatalogFromBrewery', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('fetchBreweryCatalog tries /index/apps.json and normalizes apps', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        apps: [
          {
            name: 'custom_app',
            title: 'Custom App',
            description: 'Custom app description',
            repo: 'https://github.com/custom/app',
          },
        ],
      }),
    });

    const result = await fetchBreweryCatalog('https://my-custom-brewery.local/');
    expect(result.success).toBe(true);
    expect(result.apps).toHaveLength(1);
    expect(result.apps[0]?.id).toBe('custom_app');
    expect(global.fetch).toHaveBeenCalledWith('https://my-custom-brewery.local/index/apps.json', expect.any(Object));
  });

  it('syncAppCatalogFromBrewery falls back to DEFAULT_BREWERY_URL when custom URL fails', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes('failing-url')) {
        return { ok: false, status: 404, statusText: 'Not Found' };
      }
      return {
        ok: true,
        json: async () => ({
          apps: [
            {
              name: 'fallback_app',
              title: 'Fallback App',
              description: 'Fallback description',
              repo: 'https://github.com/frappe/fallback',
            },
          ],
        }),
      };
    });

    const syncedApps: unknown[] = [];
    const mockRepo = {
      sync: async (apps: unknown[]) => {
        syncedApps.push(...apps);
      },
    };

    const result = await syncAppCatalogFromBrewery('https://failing-url.local', mockRepo as unknown as Parameters<typeof syncAppCatalogFromBrewery>[1]);
    expect(result.success).toBe(true);
    expect(result.apps[0]?.id).toBe('fallback_app');
    expect(syncedApps).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledTimes(4);
  });

  it('cacheCatalogIcons converts remote http/https icon URLs to base64 data URIs', async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      if (url === 'https://example.com/icon.png') {
        return {
          ok: true,
          headers: new Headers({ 'content-type': 'image/png' }),
          arrayBuffer: async () => new Uint8Array([137, 80, 78, 71]).buffer,
        };
      }
      return { ok: false };
    });

    const { cacheCatalogIcons } = await import('../../../src/main/services/catalog-provider');
    const apps = [
      {
        id: 'test-app',
        name: 'Test App',
        description: 'Desc',
        source: 'https://github.com/test/app',
        version: 'latest',
        category: 'utilities' as const,
        categories: [],
        icon: 'https://example.com/icon.png',
        compatibility: {},
      },
    ];

    const cached = await cacheCatalogIcons(apps);
    expect(cached[0]?.icon).toMatch(/^data:image\/png;base64,iVBORw==$/);
  });
});
