import type { AppCatalogItem, BenchRecord, CustomAppRecord, Settings, Site } from '@frappe-local/shared/domain';

export const CURRENT_STORAGE_SCHEMA_VERSION = 1;

export const DEFAULT_APP_CATALOG_SEED_VERSION = 1;

export type StorageMetadata = {
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly appCatalogSeedVersion: number;
  readonly appCatalogSeedHash?: string;
  readonly lastMigratedAt: string | null;
};

export type StorageSnapshot = {
  readonly schemaVersion: number;
  readonly metadata: StorageMetadata;
  readonly benches: BenchRecord[];
  readonly sites: Site[];

  readonly settings: Settings | null;
  readonly appCatalog: AppCatalogItem[];
  readonly customApps: CustomAppRecord[];
};

export const createDefaultStorageSnapshot = (
  appCatalogSeed: AppCatalogItem[],
  appCatalogSeedVersion = DEFAULT_APP_CATALOG_SEED_VERSION,
  appCatalogSeedHash?: string
): StorageSnapshot => {
  const timestamp = new Date().toISOString();

  return {
    schemaVersion: CURRENT_STORAGE_SCHEMA_VERSION,
    metadata: {
      createdAt: timestamp,
      updatedAt: timestamp,
      appCatalogSeedVersion: appCatalogSeedVersion,
      ...(appCatalogSeedHash ? { appCatalogSeedHash } : {}),
      lastMigratedAt: null,
    },
    benches: [],
    sites: [],

    settings: null,
    appCatalog: appCatalogSeed,
    customApps: [],
  };
};