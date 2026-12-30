import { getCurrentInstance, onMounted, ref } from 'vue';
import type { CatalogAppItem } from '@frappe-local/shared/core';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';
import { useCustomApps } from '@frappe-local/renderer/composables/data/useCustomApps';

export type AsyncState<T> = {
  data: T | null;
  loading: boolean;
  error: string | null;
};

export interface ResolvedAppInfo {
  id?: string;
  name: string;
  title?: string;
  slug?: string;
  description?: string;
  icon?: string;
  source?: string;
  type?: string;
  verified?: boolean;
  license?: string;
  stars?: number;
  version?: string;
  website?: string;
  documentation?: string;
  categories?: string[];
  requiredApps?: string[];
  installBranches?: Record<string, string>;
  latestByBranch?: Record<string, { version: string; commit: string }>;
  compatibility?: {
    minimumFrappeVersion?: string;
    maximumFrappeVersion?: string;
    supportedBenchVersions?: string[];
    frappeCoreByBranch?: Record<string, string>;
  };
  sourceBadgeLabel?: string;
  sourceBadgeTheme?: 'blue' | 'amber' | 'gray';
}

const normalizeDepSlug = (value: string): string => {
  const trimmed = value.trim().toLowerCase().replace(/\/+$/, '').replace(/\.git$/i, '');
  if (trimmed.includes('/') || trimmed.includes(':')) {
    const parts = trimmed.split(/[/:]/).filter(Boolean);
    return parts[parts.length - 1] || trimmed;
  }
  return trimmed;
};

export const findAppDependents = (
  targetAppId: string,
  installedAppIds: readonly string[],
  getAppInfo: (appId: string) => ResolvedAppInfo
): string[] => {
  const getAliasSlugs = (appId: string, info: ResolvedAppInfo): string[] => {
    const isRegistry = info.type === 'registry' || (!info.type && !info.slug);
    const candidates = isRegistry
      ? [appId, info.id, info.slug]
      : [appId, info.id, info.name, info.slug];
    return candidates
      .filter((value): value is string => Boolean(value && value.trim()))
      .map(normalizeDepSlug);
  };

  const targetInfo = getAppInfo(targetAppId);
  const targetSlugs = new Set(getAliasSlugs(targetAppId, targetInfo));
  if (targetSlugs.has('frappe')) return [];

  const dependents: string[] = [];
  for (const appId of installedAppIds) {
    if (appId === targetAppId || normalizeDepSlug(appId) === 'frappe') continue;
    const info = getAppInfo(appId);
    const infoSlugs = getAliasSlugs(appId, info);
    if (infoSlugs.some((slug) => targetSlugs.has(slug))) continue;

    const required = (info.requiredApps ?? []).map(normalizeDepSlug);
    if (required.some((dep) => targetSlugs.has(dep))) {
      dependents.push(info.title || info.name || appId);
    }
  }

  return Array.from(new Set(dependents));
};

export const getAppPresentationMeta = (type?: string) => {
  if (type === 'github') return { sourceBadgeLabel: 'GitHub', sourceBadgeTheme: 'blue' as const };
  if (type === 'local') return { sourceBadgeLabel: 'Local', sourceBadgeTheme: 'amber' as const };
  return { sourceBadgeLabel: 'Registry', sourceBadgeTheme: 'gray' as const };
};

const catalogState = ref<AsyncState<CatalogAppItem[]>>({ data: null, loading: false, error: null });
let latestCatalogRequestId = 0;
let initialCatalogLoadStarted = false;

export const useAppCatalog = () => {
  const state = catalogState;
  const { customApps, refresh: refreshCustomApps } = useCustomApps();

  const load = async (query = '') => {
    const requestId = ++latestCatalogRequestId;
    state.value = { data: state.value.data, loading: true, error: null };
    try {
      const ipc = useIpc();
      const [items] = await Promise.all([
        query ? ipc.searchCatalog(query) : ipc.listCatalog(),
        refreshCustomApps(true),
      ]);
      if (requestId !== latestCatalogRequestId) return;
      state.value = { data: items, loading: false, error: null };
    } catch (err) {
      if (requestId !== latestCatalogRequestId) return;
      state.value = { data: state.value.data, loading: false, error: String(err) };
    }
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      if (!initialCatalogLoadStarted) {
        initialCatalogLoadStarted = true;
        void load();
      }
    });
  }

  const getAppInfo = (appId: string): ResolvedAppInfo => {
    const catalogApp = state.value.data?.find((app) => app.id === appId || app.name === appId);
    if (catalogApp) {
      return { 
        ...catalogApp, 
        type: 'registry',
        ...getAppPresentationMeta('registry')
      };
    }

    const customApp = customApps.value.find((app) => app.id === appId || app.name === appId);
    if (customApp) {
      return {
        ...customApp,
        id: customApp.id,
        name: customApp.name,
        title: customApp.title || customApp.name,
        slug: customApp.name,
        ...getAppPresentationMeta(customApp.type)
      };
    }

    return { 
      name: appId,
      ...getAppPresentationMeta('registry')
    };
  };

  const getAppTitle = (appId: string): string => {
    const info = getAppInfo(appId);
    return info.title || info.name || appId;
  };

  const formatTaskTitle = (taskName?: string | null): string => {
    if (!taskName) return '';
    return taskName.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, (match) => {
      const title = getAppTitle(match);
      return title !== match ? title : match;
    });
  };

  return { state, reload: load, getAppInfo, getAppTitle, formatTaskTitle };
};
