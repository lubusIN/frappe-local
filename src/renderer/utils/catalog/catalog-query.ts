import type { CatalogAppItem } from '@frappe-local/shared/core';

export type CatalogSort = 'name-asc' | 'name-desc' | 'version-desc';

export type CatalogFilters = {
  readonly query: string;
  readonly sourceHost: string;
  readonly category: string;
  readonly sort: CatalogSort;
};

const CATEGORY_ORDER = [
  'applications',
  'compliance',
  'developer-tools',
  'extensions',
  'integrations',
  'utilities',
  'other',
] as const;

const CATEGORY_LABELS: Record<(typeof CATEGORY_ORDER)[number], string> = {
  applications: 'Applications',
  compliance: 'Compliance',
  'developer-tools': 'Developer Tools',
  extensions: 'Extensions',
  integrations: 'Integrations',
  utilities: 'Utilities',
  other: 'Other',
};

const KNOWN_CATEGORIES = new Set<string>(CATEGORY_ORDER);

const normalizeCategoryId = (value: string): string =>
  value.trim().toLowerCase().replace(/\s+/g, '-');

const getItemCategories = (item: CatalogAppItem): string[] => {
  if (item.category) {
    const normalized = normalizeCategoryId(item.category);
    if (KNOWN_CATEGORIES.has(normalized)) {
      return [normalized];
    }
  }

  if (item.categories && item.categories.length > 0) {
    const mapped = Array.from(
      new Set(
        item.categories
          .map(normalizeCategoryId)
          .filter((cat) => KNOWN_CATEGORIES.has(cat))
      )
    );
    if (mapped.length > 0) {
      return mapped;
    }
  }

  return ['other'];
};

const sourceHostFromUrl = (url: string): string => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

const compareVersions = (left: string, right: string): number => {
  const parseParts = (value: string) =>
    value.trim().replace(/^v/i, '').split(/[.-]/).map((part) => (/^\d+$/.test(part) ? Number(part) : part.toLowerCase()));
  const a = parseParts(left);
  const b = parseParts(right);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const partA = a[i];
    const partB = b[i];
    if (partA === undefined) return -1;
    if (partB === undefined) return 1;
    if (typeof partA === 'number' && typeof partB === 'number') {
      if (partA !== partB) return partA - partB;
      continue;
    }
    const cmp = String(partA).localeCompare(String(partB));
    if (cmp !== 0) return cmp;
  }
  return 0;
};

export const filterAndSortCatalog = (
  items: readonly CatalogAppItem[],
  filters: CatalogFilters
): CatalogAppItem[] => {
  const normalizedQuery = filters.query.trim().toLowerCase();
  const normalizedSourceHost = filters.sourceHost.trim().toLowerCase();
  const normalizedCategory = filters.category.trim().toLowerCase();

  const filtered = items.filter((item) => {
    const matchesQuery =
      !normalizedQuery ||
      `${item.name} ${item.description} ${item.id}`.toLowerCase().includes(normalizedQuery);

    if (!matchesQuery) {
      return false;
    }

    if (normalizedCategory) {
      const itemCats = getItemCategories(item).map((c) => c.toLowerCase());
      if (!itemCats.includes(normalizedCategory)) {
        return false;
      }
    }

    if (!normalizedSourceHost) {
      return true;
    }

    return sourceHostFromUrl(item.source).toLowerCase() === normalizedSourceHost;
  });

  const sorted = [...filtered];
  if (filters.sort === 'name-asc') {
    sorted.sort((a, b) => a.name.localeCompare(b.name));
  } else if (filters.sort === 'name-desc') {
    sorted.sort((a, b) => b.name.localeCompare(a.name));
  } else {
    sorted.sort((a, b) => compareVersions(b.version, a.version));
  }

  return sorted;
};

export const getCatalogSourceHosts = (items: readonly CatalogAppItem[]): string[] => {
  const hosts = items
    .map((item) => sourceHostFromUrl(item.source))
    .filter(Boolean)
    .map((host) => host.toLowerCase());

  return Array.from(new Set(hosts)).sort((a, b) => a.localeCompare(b));
};

export type CategoryInfo = {
  readonly id: string;
  readonly label: string;
};

export const getCatalogCategories = (): CategoryInfo[] =>
  CATEGORY_ORDER.map((key) => ({
    id: key,
    label: CATEGORY_LABELS[key],
  }));

/**
 * Group items by category, preserving a deterministic ordering of groups.
 */
export const groupCatalogByCategory = (
  items: readonly CatalogAppItem[]
): Array<{ category: CategoryInfo; items: CatalogAppItem[] }> => {
  const categories = getCatalogCategories();
  const grouped: Array<{ category: CategoryInfo; items: CatalogAppItem[] }> = [];

  for (const cat of categories) {
    const group = items.filter((item) => getItemCategories(item).includes(cat.id));
    if (group.length > 0) {
      grouped.push({ category: cat, items: group });
    }
  }

  return grouped;
};
