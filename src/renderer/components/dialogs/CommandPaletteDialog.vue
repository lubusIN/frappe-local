<template>
  <Dialog
    v-model:open="isShowing"
    size="lg"
    position="top"
    padding-top="14vh"
    bare
  >
    <Dialog.Title as-child>
      <h2 class="sr-only">
        Command palette
      </h2>
    </Dialog.Title>

    <div
      class="flex flex-col text-left"
      @keydown="onKeydown"
    >
      <!-- Search input -->
      <div class="p-2 pb-1">
        <TextInput
          v-model="query"
          size="md"
          placeholder="Search sites, benches, actions, or type a command…"
          autofocus
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
          <template
            v-if="query"
            #suffix
          >
            <Button
              variant="ghost"
              size="sm"
              icon="lucide-x"
              aria-label="Clear search"
              @click="query = ''"
            />
          </template>
        </TextInput>
      </div>

      <!-- Scrollable results -->
      <div
        v-if="groupedItems.length === 0"
        class="px-3 py-10 text-center text-p-sm text-ink-gray-5"
      >
        No results match "{{ query.trim() }}"
      </div>

      <div
        v-else
        role="listbox"
        class="max-h-80 overflow-y-auto p-2 pt-1 flex flex-col gap-2"
      >
        <div
          v-for="group in groupedItems"
          :key="group.label"
          class="flex flex-col gap-0.5"
        >
          <div class="px-3 pb-1 pt-1.5 text-p-xs font-medium text-ink-gray-5">
            {{ group.label }}
          </div>

          <button
            v-for="item in group.items"
            :key="item.id"
            :ref="(el) => setItemRef(item.flatIndex, el as HTMLElement | null)"
            type="button"
            role="option"
            :aria-selected="activeIndex === item.flatIndex"
            :aria-disabled="item.disabled || undefined"
            class="flex w-full items-center gap-3 rounded-5 px-3 py-2 text-left text-base transition-colors"
            :class="[
              item.disabled
                ? 'cursor-not-allowed opacity-50 text-ink-gray-5'
                : activeIndex === item.flatIndex
                  ? 'cursor-pointer bg-surface-gray-2 text-ink-gray-9'
                  : 'cursor-pointer text-ink-gray-7 hover:bg-surface-gray-2',
            ]"
            @mouseenter="activeIndex = item.flatIndex"
            @click="executeItem(item)"
          >
            <span
              :class="[item.icon, 'size-4 shrink-0 text-ink-gray-6']"
              aria-hidden="true"
            />
            <span class="flex-1 truncate text-sm">
              {{ item.label }}
            </span>
            <span
              v-if="item.hint"
              class="shrink-0 truncate text-p-xs text-ink-gray-5"
            >
              {{ item.hint }}
            </span>
            <Badge
              v-if="item.badge"
              size="sm"
              variant="subtle"
              :theme="item.badgeTheme || 'gray'"
              class="shrink-0"
            >
              {{ item.badge }}
            </Badge>
          </button>
        </div>
      </div>

      <!-- Footer hints -->
      <div class="flex items-center gap-4 border-t border-outline-elevation-2 px-4 py-2 text-p-xs text-ink-gray-5">
        <span class="flex items-center gap-1.5">
          <KeyboardShortcut
            combo="ArrowUp"
            bg
          />
          <KeyboardShortcut
            combo="ArrowDown"
            bg
          />
          Navigate
        </span>
        <span class="flex items-center gap-1.5">
          <KeyboardShortcut
            combo="Enter"
            bg
          />
          Select
        </span>
        <span class="ml-auto flex items-center gap-1.5">
          <KeyboardShortcut
            combo="Escape"
            bg
          />
          Close
        </span>
      </div>
    </div>
  </Dialog>
</template>

<script setup lang="ts">
import { Badge, Button, Dialog, KeyboardShortcut, TextInput } from 'frappe-ui';
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { useBenches, useSites } from '@frappe-local/renderer/composables/data';
import { useCommandPalette, useSettingsDialog } from '@frappe-local/renderer/composables/ui';
import { navigationIconMap, navigationItems } from '@frappe-local/renderer/router/navigation';
import { isAppRepoUrl, matchesQuery } from '@frappe-local/renderer/utils/command-palette';
import type { BenchListItem, SiteListItem } from '@frappe-local/shared/core';

type PaletteItem = {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  badge?: string;
  badgeTheme?: 'gray' | 'blue' | 'green' | 'amber' | 'red';
  disabled?: boolean;
  action: () => void | Promise<void>;
};

type IndexedPaletteItem = PaletteItem & { flatIndex: number };

type PaletteGroup = {
  label: string;
  items: IndexedPaletteItem[];
};

const emit = defineEmits<{
  (e: 'create-site'): void;
  (e: 'create-bench'): void;
  (e: 'add-custom-app', url?: string): void;
  (e: 'reset-environment'): void;
}>();

const router = useRouter();
const { isOpen, close } = useCommandPalette();
const { open: openSettings } = useSettingsDialog();
const { sites, refresh: refreshSites } = useSites();
const { benches, refresh: refreshBenches } = useBenches();

const query = ref('');
const activeIndex = ref(0);
const itemRefs = new Map<number, HTMLElement>();

const isShowing = computed({
  get: () => isOpen.value,
  set: (val: boolean) => {
    if (!val) close();
  },
});

const resetState = () => {
  query.value = '';
  activeIndex.value = 0;
  itemRefs.clear();
};

watch(isOpen, (open) => {
  if (open) {
    resetState();
    void refreshSites(true);
    void refreshBenches(true);
  }
});

watch(query, () => {
  activeIndex.value = 0;
});

const creatableBenches = computed(() =>
  benches.value.filter((bench) => bench.status === 'running' || bench.status === 'success')
);

const getBenchForSite = (site: SiteListItem): BenchListItem | undefined =>
  benches.value.find((bench) => bench.id === site.benchId);

const getBenchBadge = (bench: BenchListItem): { label: string; theme: 'gray' | 'blue' | 'green' | 'amber' | 'red' } => {
  switch (bench.status) {
    case 'running':
      return { label: 'Running', theme: 'green' };
    case 'success':
      return { label: 'Ready', theme: 'green' };
    case 'stopped':
      return { label: 'Stopped', theme: 'gray' };
    case 'queued':
    case 'creating':
    case 'starting':
    case 'building':
      return { label: bench.status, theme: 'blue' };
    case 'failure':
      return { label: 'Failed', theme: 'red' };
    default:
      return { label: bench.status, theme: 'gray' };
  }
};

const pageKeywordMap: Record<string, string> = {
  '/sites': 'sites domains local urls',
  '/custom-apps': 'my apps custom github local repositories',
  '/benches': 'benches containers versions runtime',
  '/activity': 'activity tasks logs jobs progress',
  '/diagnostics': 'diagnostics health podman wsl system doctor',
};

const rawGroups = computed<Array<{ label: string; items: PaletteItem[] }>>(() => {
  const q = query.value.trim();
  const isUrl = isAppRepoUrl(q);
  const groups: Array<{ label: string; items: PaletteItem[] }> = [];

  // Quick URL action when user pastes a git / GitHub URL
  if (isUrl) {
    groups.push({
      label: 'Quick Action',
      items: [
        {
          id: 'action:add-app-url-direct',
          label: `Add custom app from "${q}"`,
          hint: 'My Apps',
          icon: 'lucide-plus-circle',
          action: () => {
            close();
            emit('add-custom-app', q);
          },
        },
      ],
    });
  }

  // Sites
  const matchingSites: PaletteItem[] = sites.value
    .filter((site) => {
      const bench = getBenchForSite(site);
      return matchesQuery(q, site.name, bench?.name, bench?.frappeVersion, site.status);
    })
    .slice(0, q ? 12 : 5)
    .map((site) => {
      const bench = getBenchForSite(site);
      const isOnline = site.status === 'ready' && bench?.status === 'running';
      return {
        id: `site:${site.id}`,
        label: site.name,
        hint: bench ? `${bench.name} · ${bench.frappeVersion}` : undefined,
        icon: 'lucide-app-window',
        badge: isOnline ? 'Running' : site.status === 'ready' ? 'Offline' : site.status,
        badgeTheme: isOnline ? 'green' : site.status === 'failure' ? 'red' : 'gray',
        action: () => {
          close();
          void router.push({ path: '/sites', query: { siteId: site.id } });
        },
      };
    });
  if (matchingSites.length) {
    groups.push({ label: 'Sites', items: matchingSites });
  }

  // Benches
  const matchingBenches: PaletteItem[] = benches.value
    .filter((bench) => matchesQuery(q, bench.name, bench.frappeVersion, bench.status))
    .slice(0, q ? 12 : 5)
    .map((bench) => {
      const badge = getBenchBadge(bench);
      return {
        id: `bench:${bench.id}`,
        label: bench.name,
        hint: bench.frappeVersion,
        icon: 'lucide-boxes',
        badge: badge.label,
        badgeTheme: badge.theme,
        action: () => {
          close();
          void router.push({ path: '/benches', query: { benchId: bench.id } });
        },
      };
    });
  if (matchingBenches.length) {
    groups.push({ label: 'Benches', items: matchingBenches });
  }

  // Actions
  const hasCreatableBench = creatableBenches.value.length > 0;
  const actionCandidates: Array<PaletteItem & { keywords: string }> = [
    {
      id: 'action:create-site',
      label: 'Create Site',
      hint: hasCreatableBench ? undefined : 'No running bench',
      icon: 'lucide-plus',
      disabled: !hasCreatableBench,
      keywords: 'new add site create',
      action: () => {
        close();
        emit('create-site');
      },
    },
    {
      id: 'action:create-bench',
      label: 'Create Bench',
      icon: 'lucide-boxes',
      keywords: 'new add bench create container',
      action: () => {
        close();
        emit('create-bench');
      },
    },
    ...(isUrl
      ? []
      : [
          {
            id: 'action:add-custom-app',
            label: 'Register Custom App',
            icon: 'lucide-link',
            keywords: 'add custom app url github repo import my apps',
            action: () => {
              close();
              emit('add-custom-app');
            },
          },
        ]),
  ];

  const matchingActions = actionCandidates.filter((item) =>
    matchesQuery(q, item.label, item.hint, item.keywords)
  );
  if (matchingActions.length) {
    groups.push({ label: 'Actions', items: matchingActions });
  }

  // Pages
  const pageCandidates: Array<PaletteItem & { keywords: string }> = [
    ...navigationItems.map((nav) => ({
      id: `page:${nav.path}`,
      label: nav.label,
      icon: navigationIconMap[nav.path] || 'lucide-globe',
      keywords: `${nav.description} ${pageKeywordMap[nav.path] || ''}`,
      action: () => {
        close();
        void router.push(nav.path);
      },
    })),
    {
      id: 'page:/settings',
      label: 'Settings',
      icon: 'lucide-settings',
      keywords: 'settings preferences theme appearance dark light memory ssh updates storage terminal',
      action: () => {
        close();
        openSettings();
      },
    },
  ];
  const matchingPages = pageCandidates.filter((item) =>
    matchesQuery(q, item.label, item.keywords)
  );
  if (matchingPages.length) {
    groups.push({ label: 'Jump to', items: matchingPages });
  }

  // System (destructive actions kept away from the top hot zone)
  const systemCandidates: Array<PaletteItem & { keywords: string }> = [
    {
      id: 'action:reset-environment',
      label: 'Reset Environment',
      icon: 'lucide-rotate-ccw',
      keywords: 'reset environment clear data containers podman vm',
      action: () => {
        close();
        emit('reset-environment');
      },
    },
  ];
  const matchingSystem = systemCandidates.filter((item) =>
    matchesQuery(q, item.label, item.keywords)
  );
  if (matchingSystem.length) {
    groups.push({ label: 'System', items: matchingSystem });
  }

  return groups;
});

const groupedItems = computed<PaletteGroup[]>(() => {
  let index = 0;
  return rawGroups.value.map((group) => ({
    label: group.label,
    items: group.items.map((item) => ({
      ...item,
      flatIndex: index++,
    })),
  }));
});

const flatItems = computed<IndexedPaletteItem[]>(() =>
  groupedItems.value.flatMap((group) => group.items)
);

watch(flatItems, (items) => {
  if (items.length === 0) {
    activeIndex.value = 0;
    return;
  }
  const firstEnabled = items.findIndex((item) => !item.disabled);
  if (activeIndex.value >= items.length || items[activeIndex.value]?.disabled) {
    activeIndex.value = firstEnabled >= 0 ? firstEnabled : 0;
  }
});

const setItemRef = (index: number, el: HTMLElement | null) => {
  if (el) {
    itemRefs.set(index, el);
  } else {
    itemRefs.delete(index);
  }
};

const scrollActiveIntoView = () => {
  void nextTick(() => {
    itemRefs.get(activeIndex.value)?.scrollIntoView?.({ block: 'nearest' });
  });
};

const moveSelection = (delta: 1 | -1) => {
  const items = flatItems.value;
  if (items.length === 0) return;

  let next = activeIndex.value;
  for (let i = 0; i < items.length; i++) {
    next = (next + delta + items.length) % items.length;
    if (!items[next]?.disabled) {
      activeIndex.value = next;
      scrollActiveIntoView();
      return;
    }
  }
};

const executeItem = (item: IndexedPaletteItem) => {
  if (item.disabled) return;
  void item.action();
};

const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveSelection(1);
    return;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveSelection(-1);
    return;
  }
  if (event.key === 'Enter') {
    const active = flatItems.value[activeIndex.value];
    if (active && !active.disabled) {
      event.preventDefault();
      executeItem(active);
    }
  }
};
</script>
