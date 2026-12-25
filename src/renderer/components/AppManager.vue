<template>
  <section :class="containerClass || 'flex flex-col h-[60vh] gap-1'">
    <header class="flex flex-col gap-3 mb-3">
      <div class="flex items-center gap-2.5">
        <div class="min-w-[140px] flex-1">
          <FormControl 
            v-model="query"
            type="text"
            placeholder="Search apps…"
            :disabled="disabled"
            @update:model-value="onSearch"
          >
            <template #prefix>
              <span
                class="lucide-search w-4 text-ink-gray-6"
                aria-hidden="true"
              />
            </template>
          </FormControl>
        </div>
        <div class="min-w-[120px] shrink-0 text-xs">
          <FormControl
            v-model="categoryFilter"
            type="select"
            :disabled="disabled || state.loading"
            :options="categoryOptions"
          />
        </div>
        <Button
          variant="ghost"
          size="sm"
          class="shrink-0"
          :loading="isSyncing"
          @click="syncCatalog"
        >
          <template #prefix>
            <span
              class="lucide-refresh-cw w-4 text-ink-gray-6"
              aria-hidden="true"
            />
          </template>
          Sync
        </Button>
      </div>
    </header>

    <div
      v-if="(state.error || customAppsError) && displayedApps.length === 0"
      class="px-2 py-3 text-xs text-center text-ink-red-7"
    >
      {{ state.error || customAppsError }}
    </div>
    <div
      v-else-if="(state.loading || customAppsLoading) && displayedApps.length === 0"
      class="px-2 py-3 text-xs text-center text-ink-gray-6"
    >
      Loading apps…
    </div>
    <EmptyState
      v-else-if="displayedApps.length === 0"
      :icon="emptyState.icon"
      :title="emptyState.title"
      :description="emptyState.description"
    >
      <Button
        v-if="emptyState.showClearFilters"
        size="sm"
        variant="subtle"
        @click="clearFilters"
      >
        Clear filters
      </Button>
    </EmptyState>

    <div
      v-else
      :class="containerClass ? 'flex-1 min-h-0 mb-2 w-full' : 'flex-1 min-h-0 mb-2 overflow-y-auto w-full'"
    >
      <div class="grid grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4 pb-4 px-1 w-full">
        <div
          v-for="app in displayedApps"
          :key="app.appId"
          class="flex flex-col relative bg-surface-base border rounded-7 p-4 transition-all duration-200 h-[190px]"
          :class="[
            app.disabled ? 'opacity-60 cursor-not-allowed border-outline-gray-2' : 'border-outline-gray-2 hover:border-outline-gray-4'
          ]"
        >
          <!-- Header: Icon & Verified Badge -->
          <div class="flex items-start justify-between mb-3">
            <img
              v-if="app.icon && !imageErrors[app.appId]"
              :src="app.icon"
              class="w-10 h-10 shrink-0 rounded-6 object-cover shadow-sm ring-1 ring-outline-gray-2"
              @error="imageErrors[app.appId] = true"
            >
            <div
              v-else
              class="flex w-10 h-10 shrink-0 items-center justify-center rounded-6 bg-surface-gray-2 text-sm-semibold text-ink-gray-5 shadow-sm ring-1 ring-outline-gray-2"
            >
              {{ (app.appName || '').charAt(0).toUpperCase() }}
            </div>

            <!-- Top Right area -->
            <div class="flex items-center gap-2">
              <Dropdown
                v-if="context === 'bench' && (app.isActive || app.appId === 'frappe')"
                :options="getAppOpenOptions(app)"
              >
                <Button
                  variant="outline"
                  size="sm"
                  :disabled="getAppOpenOptions(app).every(o => Boolean(o.disabled))"
                >
                  Open In
                </Button>
              </Dropdown>

              <!-- Action Buttons -->
              <template v-if="app.appId === 'frappe'">
                <Badge
                  theme="gray"
                  variant="subtle"
                >
                  Core App
                </Badge>
              </template>
              <template v-else-if="context === 'bench'">
                <Button
                  v-if="app.isActive"
                  variant="outline"
                  theme="red"
                  size="sm"
                  :disabled="disabled || (loadingAppId !== null && loadingAppId !== app.appId)"
                  :loading="loadingAppId === app.appId"
                  @click.stop="emit('remove-app', app.appId)"
                >
                  Remove
                </Button>
                <Tooltip
                  v-else
                  :text="app.supportText"
                  :disabled="app.compatibilityStatus !== 'blocked'"
                >
                  <span class="inline-flex">
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="disabled || app.compatibilityStatus === 'blocked' || (loadingAppId !== null && loadingAppId !== app.appId)"
                      :loading="loadingAppId === app.appId"
                      @click.stop="emit('add-app', app.appId)"
                    >
                      Get
                    </Button>
                  </span>
                </Tooltip>
              </template>
              <template v-else-if="context === 'site'">
                <Button
                  v-if="app.isActive"
                  variant="outline"
                  theme="red"
                  size="sm"
                  :disabled="disabled || (loadingAppId !== null && loadingAppId !== app.appId)"
                  :loading="loadingAppId === app.appId"
                  @click.stop="emit('uninstall-app', app.appId)"
                >
                  Uninstall
                </Button>
                <Tooltip
                  v-else
                  :text="app.supportText"
                  :disabled="app.compatibilityStatus !== 'blocked'"
                >
                  <span class="inline-flex">
                    <Button
                      variant="outline"
                      size="sm"
                      :disabled="disabled || app.compatibilityStatus === 'blocked' || (loadingAppId !== null && loadingAppId !== app.appId)"
                      :loading="loadingAppId === app.appId"
                      @click.stop="emit('install-app', app.appId)"
                    >
                      Install
                    </Button>
                  </span>
                </Tooltip>
              </template>
            </div>
          </div>

          <!-- Title & Description -->
          <div class="flex flex-col min-h-0 flex-1">
            <div class="flex items-center gap-2 mb-1">
              <h3 class="text-sm-semibold text-ink-gray-9 truncate">
                {{ app.appName }}
              </h3>
            </div>
            <p
              class="text-xs text-ink-gray-5 leading-relaxed line-clamp-2"
              :title="app.description"
            >
              {{ app.description || 'No description provided' }}
            </p>
          </div>

          <!-- Footer: Source Badge & Source/License Text -->
          <div class="flex items-center justify-between shrink-0 mt-auto">
            <!-- Source Badge -->
            <div class="flex items-center gap-1.5 flex-wrap overflow-hidden h-5">
              <Badge
                :theme="app.sourceBadgeTheme"
                size="sm"
              >
                {{ app.sourceBadgeLabel }}
              </Badge>
            </div>

            <!-- Bottom Right -->
            <div class="flex items-center gap-2 shrink-0 max-w-[45%]">
              <span
                class="text-[10px] uppercase text-ink-gray-4 font-medium tracking-wide truncate"
                :title="app.sourceTitle"
              >
                {{ app.sourceText }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { FormControl, Button, Dropdown, Badge, Tooltip, toast } from 'frappe-ui';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import { computed, ref} from 'vue';
import { checkAppFrappeCompatibility, type CatalogAppItem } from '@frappe-local/shared/core';
import { useAppCatalogFilters, useBenches, useCustomApps, getAppPresentationMeta } from '@frappe-local/renderer/composables/data';
import { useEditorStatus, useIpc } from '@frappe-local/renderer/composables/system';
import { useAppHealth } from '@frappe-local/renderer/composables/system/useAppHealth';

const { isEditorInstalled } = useEditorStatus();
const { health } = useAppHealth();
const isWindows = computed(() => health.value?.platform === 'win32');

const props = withDefaults(
  defineProps<{
    disabled?: boolean;
    resourceId?: string;
    benchStatus?: string;
    frappeVersion?: string;
    allowedAppIds?: readonly string[];
    
    context?: 'bench' | 'site';
    activeAppIds?: readonly string[];
    loadingAppId?: string | null;
    containerClass?: string;
  }>(),
  {
    disabled: false,
    resourceId: undefined,
    benchStatus: undefined,
    activeAppIds: () => [],
    frappeVersion: '',
    allowedAppIds: undefined,
    context: 'bench',
    loadingAppId: null,
    containerClass: undefined,
  }
);

const emit = defineEmits<{
  (e: 'add-app', appId: string): void;
  (e: 'remove-app', appId: string): void;
  (e: 'install-app', appId: string): void;
  (e: 'uninstall-app', appId: string): void;
}>();

const { openAppInEditor, error: openError } = useBenches();

interface AppItem {
  appId: string;
  appName: string;
  sourceBadgeLabel?: string;
}

interface DropdownOption {
  label: string;
  icon?: string;
  disabled?: boolean;
  onClick?: () => void | Promise<void>;
}

const getAppOpenOptions = (app: AppItem): DropdownOption[] => {
  const options: DropdownOption[] = [];

  if (!isWindows.value) {
    options.push({
      label: 'VS Code',
      icon: 'lucide-code',
      disabled: !isEditorInstalled.value,
      onClick: async () => {
        await openAppInEditor(props.resourceId ?? null, app.appId, false);
        if (openError.value) {
          toast.error(openError.value);
        }
      },
    });
  }

  options.push({
    label: isWindows.value ? 'VS Code' : 'Dev Container',
    icon: 'lucide-box',
    disabled: !isEditorInstalled.value || props.benchStatus !== 'running',
    onClick: async () => {
      await openAppInEditor(props.resourceId ?? null, app.appId, true);
      if (openError.value) {
        toast.error(openError.value);
      }
    },
  });

  return options;
};

const frappeVersionRef = computed(() => props.frappeVersion);

const {
  query,
  categoryFilter,
  state,
  categoryOptions,
  items,
  evaluateCompatibility,
  onSearch,
  reload,
} = useAppCatalogFilters({ frappeVersion: frappeVersionRef });

const { customApps, loading: customAppsLoading, error: customAppsError } = useCustomApps();
const ipc = useIpc();
const isSyncing = ref(false);

const syncCatalog = async () => {
  isSyncing.value = true;
  try {
    const res = await ipc.syncBreweryCatalog();
    if (res.success) {
      toast.success('App catalog synced successfully');
      await reload(query.value);
    } else {
      toast.error(res.error || 'Failed to sync app catalog');
    }
  } catch (err) {
    toast.error(String(err));
  } finally {
    isSyncing.value = false;
  }
};

const imageErrors = ref<Record<string, boolean>>({});
const allowedAppIds = computed(() => {
  if (props.context === 'site' || !props.allowedAppIds) {
    return null;
  }
  return new Set(props.allowedAppIds.map((appId) => appId.trim()).filter(Boolean));
});

const visibleItems = computed(() =>
  items.value.filter((item) => {
    if (allowedAppIds.value && !allowedAppIds.value.has(item.id)) {
      return false;
    }

    const compatibility = evaluateCompatibility(item as CatalogAppItem);
    if (!compatibility.isCompatible) {
      return false;
    }

    return true;
  })
);

const visibleCustomApps = computed(() => {
  if (categoryFilter.value) {
    return [];
  }
  return customApps.value.filter((item) => {
    if (allowedAppIds.value && !allowedAppIds.value.has(item.name) && !allowedAppIds.value.has(item.id)) {
      return false;
    }

    if (query.value) {
      const q = query.value.toLowerCase();
      if (!item.name.toLowerCase().includes(q) && !(item.description || '').toLowerCase().includes(q) && !(item.title || '').toLowerCase().includes(q)) {
        return false;
      }
    }

    return true;
  });
});

const resolveBenchBranchKey = (frappeVersion?: string): string => {
  const normalized = (frappeVersion ?? '').trim().toLowerCase();
  if (normalized === 'develop') return 'develop';
  const match = normalized.match(/^(?:version-|v)?(\d+)/);
  return match?.[1] ? `version-${match[1]}` : normalized;
};

const getCoreCompatibility = (item: {
  installBranches?: Record<string, string>;
  branch?: string;
  compatibility?: { frappeCoreByBranch?: Record<string, string> };
}) => {
  const benchVersion = props.frappeVersion?.trim();
  if (!benchVersion) return { compatible: true as const, reason: '' };
  const branchKey = resolveBenchBranchKey(benchVersion);
  const targetBranch =
    item.installBranches?.[branchKey] ??
    item.installBranches?.[benchVersion.toLowerCase()] ??
    item.branch ??
    branchKey;
  const result = checkAppFrappeCompatibility({
    benchFrappeVersion: benchVersion,
    targetBranch,
    frappeCoreByBranch: item.compatibility?.frappeCoreByBranch,
  });
  return { compatible: result.compatible, reason: result.reason ?? '' };
};

const catalogAppItems = computed(() =>
  visibleItems.value.map((item) => {
    const compatibility = evaluateCompatibility(item as CatalogAppItem);
    const coreCompat = getCoreCompatibility(item as CatalogAppItem);
    const isActive = props.activeAppIds.includes(item.id) || (props.context === 'site' && item.id === 'frappe');
    const compatibilityStatus = !coreCompat.compatible ? 'blocked' as const : compatibility.status;
    const supportText = !coreCompat.compatible
      ? coreCompat.reason
      : (compatibility.status === 'ok' ? '' : compatibility.message);

    return {
      ...item,
      appId: item.id,
      appName: item.name,
      name: item.id,
      disabled: props.disabled,
      isActive,
      compatibilityStatus,
      supportText,
      ...getAppPresentationMeta('registry'),
      sourceText: item.license || 'Unknown',
      sourceTitle: item.license || 'Unknown',
      categories: item.categories || [],
    };
  })
);

const customAppItems = computed(() =>
  visibleCustomApps.value.map((item) => {
    const isActive = props.activeAppIds.includes(item.id) || props.activeAppIds.includes(item.name);
    const catalogMatch = (state.value.data || []).find((app) => app.id === item.name || app.name === item.name);
    const licenseText = item.license || catalogMatch?.license || 'Unknown';
    const coreCompat = getCoreCompatibility(item);

    return {
      ...item,
      appId: item.id,
      appName: item.title || item.name,
      name: item.name,
      disabled: props.disabled,
      isActive,
      compatibilityStatus: coreCompat.compatible ? 'ok' as const : 'blocked' as const,
      supportText: coreCompat.compatible ? '' : coreCompat.reason,
      ...getAppPresentationMeta(item.type),
      sourceText: licenseText,
      sourceTitle: licenseText,
      categories: [] as string[],
    };
  })
);

const allApps = computed(() => [...catalogAppItems.value, ...customAppItems.value].filter(app => app.appId !== 'frappe'));
const displayedApps = computed(() => allApps.value.filter((app) => !app.isActive));

const hasActiveFilters = computed(() => Boolean(query.value.trim() || categoryFilter.value));

const clearFilters = () => {
  query.value = '';
  categoryFilter.value = '';
  void reload('');
};

const emptyState = computed(() => {
  const targetLabel = props.context === 'site' ? 'site' : 'bench';

  if (allApps.value.length > 0) {
    return {
      icon: 'lucide-check-circle-2',
      title: 'All apps installed',
      description: hasActiveFilters.value
        ? `Every matching app is already installed on this ${targetLabel}.`
        : `All available apps are already installed on this ${targetLabel}.`,
      showClearFilters: hasActiveFilters.value,
    };
  }

  if (hasActiveFilters.value) {
    return {
      icon: 'lucide-search',
      title: 'No matching apps',
      description: 'No apps match your current search or category filter.',
      showClearFilters: true,
    };
  }

  return {
    icon: 'lucide-package',
    title: 'No apps available',
    description: `There are no compatible apps available to install on this ${targetLabel}.`,
    showClearFilters: false,
  };
});
</script>
