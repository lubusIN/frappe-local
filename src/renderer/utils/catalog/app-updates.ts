import {
  getAppUpdateInfo,
  type AppUpdateInfo,
  type BenchListItem,
  type InstalledAppMeta,
} from '@frappe-local/shared/core';

export type AppUpdateSourceInfo = {
  name?: string;
  slug?: string;
  icon?: string;
  latestByBranch?: Record<string, { version: string; commit: string }>;
  releases?: Array<{ version: string; branch: string; commit: string }>;
  compatibility?: { frappeCoreByBranch?: Record<string, string> };
};

export const resolveInstalledAppMeta = (
  metaMap: Record<string, InstalledAppMeta> | undefined,
  appId: string,
  info: AppUpdateSourceInfo,
): InstalledAppMeta | undefined => {
  if (!metaMap) return undefined;
  return metaMap[appId] ?? metaMap[info.name ?? ''] ?? metaMap[info.slug ?? ''];
};

export const resolveLatestByBranch = (
  bench: Pick<BenchListItem, 'frappeLatestByBranch'>,
  appId: string,
  info: AppUpdateSourceInfo,
): Record<string, { version: string; commit: string }> | undefined => {
  if (appId === 'frappe') return bench.frappeLatestByBranch;
  if (info.latestByBranch) return info.latestByBranch;
  if (!info.releases?.length) return undefined;

  const map: Record<string, { version: string; commit: string }> = {};
  for (const rel of info.releases) {
    if (!map[rel.branch]) {
      map[rel.branch] = { version: rel.version, commit: rel.commit };
    }
  }
  return map;
};

export const getBenchAppUpdateInfo = (
  bench: Pick<BenchListItem, 'frappeVersion' | 'installedAppMeta' | 'frappeLatestByBranch'>,
  appId: string,
  info: AppUpdateSourceInfo,
): AppUpdateInfo | undefined => {
  const installed = resolveInstalledAppMeta(bench.installedAppMeta, appId, info);
  if (!installed) return undefined;

  return getAppUpdateInfo({
    installed,
    latestByBranch: resolveLatestByBranch(bench, appId, info),
    benchFrappeVersion: bench.frappeVersion,
    frappeCoreByBranch: appId === 'frappe' ? undefined : info.compatibility?.frappeCoreByBranch,
  });
};

export const getOrderedUniqueBenchAppIds = (
  bench: Pick<BenchListItem, 'apps'>,
  getAppInfo: (appId: string) => AppUpdateSourceInfo,
): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];
  const appIds = ['frappe', ...(bench.apps ?? []).filter((id) => id !== 'frappe')];

  for (const appId of appIds) {
    const info = getAppInfo(appId);
    const key = (info.name || appId).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(appId);
  }

  return result;
};

export const countBenchUpdates = (
  bench: Pick<BenchListItem, 'apps' | 'frappeVersion' | 'installedAppMeta' | 'frappeLatestByBranch'>,
  getAppInfo: (appId: string) => AppUpdateSourceInfo,
): number => {
  if (!bench.installedAppMeta) return 0;

  return getOrderedUniqueBenchAppIds(bench, getAppInfo).reduce(
    (count, appId) => count + (getBenchAppUpdateInfo(bench, appId, getAppInfo(appId))?.hasUpdate ? 1 : 0),
    0,
  );
};
