import { describe, expect, it } from 'vitest';
import { resolveRequiredAppsOrder } from '../../../src/main/services/bench-orchestration/apps';
import type { AppCatalogItem, CustomAppItem } from '@frappe-local/shared/domain';

const makeCatalogItem = (id: string, requiredApps?: string[]): AppCatalogItem => ({
  id,
  name: id,
  description: '',
  source: `https://github.com/frappe/${id}`,
  version: 'latest',
  category: 'business',
  requiredApps,
  compatibility: {},
});

const makeCustomApp = (id: string, name: string, requiredApps?: string[]): CustomAppItem => ({
  id,
  name,
  type: 'github',
  source: `https://github.com/example/${name}`,
  requiredApps,
  timestamps: {
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
});

describe('resolveRequiredAppsOrder', () => {
  it('orders requiredApps dependencies before dependents', async () => {
    const catalog: Record<string, AppCatalogItem> = {
      hrms: makeCatalogItem('hrms', ['frappe', 'erpnext']),
      erpnext: makeCatalogItem('erpnext', ['frappe']),
    };

    const result = await resolveRequiredAppsOrder({
      requestedApps: ['hrms'],
      installedApps: [],
      appCatalogRepo: { findById: async (id) => catalog[id] ?? null },
      customAppsList: [],
    });

    expect(result).toEqual(['erpnext', 'hrms']);
  });

  it('skips dependencies that are already installed on the bench', async () => {
    const catalog: Record<string, AppCatalogItem> = {
      hrms: makeCatalogItem('hrms', ['frappe', 'erpnext']),
      erpnext: makeCatalogItem('erpnext', ['frappe']),
    };

    const result = await resolveRequiredAppsOrder({
      requestedApps: ['hrms'],
      installedApps: ['erpnext'],
      appCatalogRepo: { findById: async (id) => catalog[id] ?? null },
      customAppsList: [],
    });

    expect(result).toEqual(['hrms']);
  });

  it('resolves dependencies from custom apps (My Apps)', async () => {
    const customApps = [
      makeCustomApp('custom-dep-id', 'telephony', ['frappe']),
      makeCustomApp('custom-main-id', 'helpdesk', ['frappe', 'telephony']),
    ];

    const result = await resolveRequiredAppsOrder({
      requestedApps: ['custom-main-id'],
      installedApps: [],
      appCatalogRepo: { findById: async () => null },
      customAppsList: customApps,
    });

    expect(result).toEqual(['custom-dep-id', 'custom-main-id']);
  });

  it('auto-adds a missing required app via callback before ordering it', async () => {
    const customApps = [
      makeCustomApp('custom-main-id', 'my_app', ['frappe', 'telephony']),
    ];
    const addedApp = makeCustomApp('auto-telephony-id', 'telephony', ['frappe']);

    const result = await resolveRequiredAppsOrder({
      requestedApps: ['custom-main-id'],
      installedApps: [],
      appCatalogRepo: { findById: async () => null },
      customAppsList: customApps,
      onMissingRequiredApp: async (dep) => (dep === 'telephony' ? addedApp : null),
    });

    expect(result).toEqual(['auto-telephony-id', 'custom-main-id']);
  });

  it('throws a clear error telling the user to add missing required apps to My Apps', async () => {
    const customApps = [
      makeCustomApp('custom-main-id', 'my_app', ['frappe', 'missing_dep']),
    ];

    await expect(
      resolveRequiredAppsOrder({
        requestedApps: ['custom-main-id'],
        installedApps: [],
        appCatalogRepo: { findById: async () => null },
        customAppsList: customApps,
      })
    ).rejects.toThrow(/Missing required app "missing_dep".*add "missing_dep" to My Apps first/i);
  });

  it('handles circular dependencies without infinite recursion', async () => {
    const catalog: Record<string, AppCatalogItem> = {
      app_a: makeCatalogItem('app_a', ['app_b']),
      app_b: makeCatalogItem('app_b', ['app_a']),
    };

    const result = await resolveRequiredAppsOrder({
      requestedApps: ['app_a'],
      installedApps: [],
      appCatalogRepo: { findById: async (id) => catalog[id] ?? null },
      customAppsList: [],
    });

    expect(result).toEqual(['app_b', 'app_a']);
  });

  it('normalizes owner/repo required apps against installed, catalog, and custom apps', async () => {
    const catalog: Record<string, AppCatalogItem> = {
      lms: makeCatalogItem('lms', ['frappe/payments']),
      payments: makeCatalogItem('payments', ['frappe']),
    };

    let autoAddCalls = 0;
    const onMissingRequiredApp = async () => {
      autoAddCalls++;
      return null;
    };

    const whenInstalled = await resolveRequiredAppsOrder({
      requestedApps: ['lms'],
      installedApps: ['payments'],
      appCatalogRepo: { findById: async (id) => catalog[id] ?? null },
      customAppsList: [],
      onMissingRequiredApp,
    });
    expect(whenInstalled).toEqual(['lms']);
    expect(autoAddCalls).toBe(0);

    const whenInCatalog = await resolveRequiredAppsOrder({
      requestedApps: ['lms'],
      installedApps: [],
      appCatalogRepo: { findById: async (id) => catalog[id] ?? null },
      customAppsList: [],
      onMissingRequiredApp,
    });
    expect(whenInCatalog).toEqual(['payments', 'lms']);
    expect(autoAddCalls).toBe(0);

    const whenInCustomApps = await resolveRequiredAppsOrder({
      requestedApps: ['lms'],
      installedApps: [],
      appCatalogRepo: { findById: async (id) => (id === 'lms' ? (catalog.lms ?? null) : null) },
      customAppsList: [makeCustomApp('custom-payments-id', 'payments', ['frappe'])],
      onMissingRequiredApp,
    });
    expect(whenInCustomApps).toEqual(['custom-payments-id', 'lms']);
    expect(autoAddCalls).toBe(0);
  });
});
