<template>
  <section :class="containerClass || 'flex flex-col h-[60vh] gap-1'">
    <header
      v-if="displayedApps.length > 0 || hasActiveFilters"
      class="flex flex-col gap-3 mb-3"
    >
      <div class="flex items-center justify-between gap-2.5">
        <div class="min-w-[140px] flex-1 max-w-xs">
          <FormControl 
            v-model="query"
            type="text"
            placeholder="Search apps…"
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
        <div class="ml-auto flex shrink-0 items-center gap-2">
          <div class="min-w-[120px] shrink-0 text-xs">
            <FormControl
              v-model="categoryFilter"
              type="select"
              :disabled="state.loading"
              :options="categoryOptions"
            />
          </div>
          <Tooltip text="Refresh App Registry">
            <Button
              variant="ghost"
              size="sm"
              class="shrink-0"
              icon="lucide-refresh-cw"
              aria-label="Refresh App Registry"
              :loading="isSyncing"
              @click="syncCatalog"
            />
          </Tooltip>
        </div>
      </div>
    </header>

    <div
      v-if="(state.error || customAppsError) && displayedApps.length === 0"
      class="flex flex-col items-center gap-3 px-2 py-6 text-xs text-center text-ink-red-7"
    >
      <span>{{ state.error || customAppsError }}</span>
      <Button
        size="sm"
        variant="subtle"
        icon-left="lucide-refresh-cw"
        :loading="isSyncing"
        @click="syncCatalog"
      >
        Retry
      </Button>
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
      <Button
        v-else-if="!hasActiveFilters"
        size="sm"
        variant="subtle"
        icon-left="lucide-refresh-cw"
        :loading="isSyncing"
        @click="syncCatalog"
      >
        Refresh
      </Button>
    </EmptyState>

    <div
      v-else
      :class="containerClass ? 'flex-1 min-h-0 mb-2 w-full' : 'flex-1 min-h-0 mb-2 overflow-y-auto w-full'"
    >
      <div class="space-y-6 pb-4 w-full">
        <div
          v-for="section in appSections"
          :key="section.id"
        >
          <h2 class="mb-2 text-xs-semibold text-ink-gray-6">
            {{ section.title }}
          </h2>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 w-full">
            <div
              v-for="app in section.apps"
              :key="app.appId"
              class="group flex items-center gap-3.5 rounded-7 p-3 -mx-3 transition-colors hover:bg-surface-gray-1"
            >
              <button
                type="button"
                class="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5 text-left"
                :aria-label="`View details for ${app.appName}`"
                @click="openAppDetails(app)"
              >
                <!-- Icon -->
                <img
                  v-if="app.icon && !imageErrors[app.appId]"
                  :src="app.icon"
                  class="size-10 shrink-0 rounded-6 object-cover ring-1 ring-outline-gray-2"
                  @error="imageErrors[app.appId] = true"
                >
                <div
                  v-else
                  class="flex size-10 shrink-0 items-center justify-center rounded-6 bg-surface-gray-2 text-sm-semibold text-ink-gray-6 ring-1 ring-outline-gray-2"
                >
                  {{ (app.appName || '').charAt(0).toUpperCase() }}
                </div>

                <!-- Title & Description -->
                <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                  <h3 class="truncate text-sm-medium text-ink-gray-9 group-hover:underline decoration-outline-gray-4 underline-offset-2">
                    {{ app.appName }}
                  </h3>
                  <p
                    class="truncate text-xs text-ink-gray-5"
                    :title="app.description"
                  >
                    {{ app.description || 'No description provided' }}
                  </p>
                </div>
              </button>

              <!-- Right Actions -->
              <div class="flex shrink-0 items-center gap-1.5">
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
                    :text="app.compatibilityStatus === 'blocked' ? app.supportText : (disabled ? disabledActionReason : 'Get app')"
                    :hover-delay="disabled ? 0 : undefined"
                  >
                    <span class="inline-flex">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="lucide-download"
                        aria-label="Get app"
                        :disabled="disabled || app.compatibilityStatus === 'blocked' || (loadingAppId !== null && loadingAppId !== app.appId)"
                        :loading="loadingAppId === app.appId"
                        @click.stop="emit('add-app', app.appId)"
                      />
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
                    :text="app.compatibilityStatus === 'blocked' ? app.supportText : (disabled ? disabledActionReason : 'Install app')"
                    :hover-delay="disabled ? 0 : undefined"
                  >
                    <span class="inline-flex">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon="lucide-plus"
                        aria-label="Install app"
                        :disabled="disabled || app.compatibilityStatus === 'blocked' || (loadingAppId !== null && loadingAppId !== app.appId)"
                        :loading="loadingAppId === app.appId"
                        @click.stop="emit('install-app', app.appId)"
                      />
                    </span>
                  </Tooltip>
                </template>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <AppDetailsDialog
      v-model:open="detailsDialogOpen"
      :app="selectedAppDetails"
    >
      <template #actions>
        <template v-if="selectedAppItem && selectedAppItem.appId !== 'frappe'">
          <Button
            v-if="context === 'bench'"
            variant="solid"
            :disabled="disabled || selectedAppItem.compatibilityStatus === 'blocked' || loadingAppId !== null"
            :loading="loadingAppId === selectedAppItem.appId"
            @click="onDetailsPrimaryAction('add-app')"
          >
            Get app
          </Button>
          <Button
            v-else-if="context === 'site'"
            variant="solid"
            :disabled="disabled || selectedAppItem.compatibilityStatus === 'blocked' || loadingAppId !== null"
            :loading="loadingAppId === selectedAppItem.appId"
            @click="onDetailsPrimaryAction('install-app')"
          >
            Install app
          </Button>
        </template>
      </template>
    </AppDetailsDialog>
  </section>
</template>

<script setup lang="ts">
import { FormControl, Button, Dropdown, Badge, Tooltip, toast } from 'frappe-ui';
import AppDetailsDialog, { type AppDetailsData } from '@frappe-local/renderer/components/dialogs/AppDetailsDialog.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import { computed, ref} from 'vue';
import { checkAppFrappeCompatibility, type CatalogAppItem } from '@frappe-local/shared/core';
import { useAppCatalogFilters, useBenches, useCustomApps } from '@frappe-local/renderer/composables/data';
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
      categories: item.categories || [],
    };
  })
);

const customAppItems = computed(() =>
  visibleCustomApps.value.map((item) => {
    const isActive = props.activeAppIds.includes(item.id) || props.activeAppIds.includes(item.name);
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
      categories: [] as string[],
    };
  })
);

const allApps = computed(() => [...catalogAppItems.value, ...customAppItems.value].filter(app => app.appId !== 'frappe'));
const displayedApps = computed(() => allApps.value.filter((app) => !app.isActive));
const displayedCustomApps = computed(() =>
  customAppItems.value.filter((app) => app.appId !== 'frappe' && !app.isActive)
);
const displayedCatalogApps = computed(() =>
  catalogAppItems.value.filter((app) => app.appId !== 'frappe' && !app.isActive)
);
const appSections = computed(() =>
  [
    { id: 'custom', title: 'Your custom apps', apps: displayedCustomApps.value },
    { id: 'registry', title: 'From Registry', apps: displayedCatalogApps.value },
  ].filter((section) => section.apps.length > 0)
);

const detailsDialogOpen = ref(false);
const selectedAppDetails = ref<AppDetailsData | null>(null);
const selectedAppItem = ref<{
  appId: string;
  compatibilityStatus?: 'ok' | 'warning' | 'blocked';
} | null>(null);

const openAppDetails = (app: (typeof displayedApps.value)[number]) => {
  selectedAppItem.value = {
    appId: app.appId,
    compatibilityStatus: app.compatibilityStatus,
  };
  selectedAppDetails.value = {
    id: app.appId,
    name: app.appName,
    slug: app.name,
    description: app.description,
    icon: app.icon,
    source: app.source,
    type: 'type' in app ? String(app.type) : 'registry',
    verified: 'verified' in app ? Boolean(app.verified) : false,
    license: app.license,
    stars: 'stars' in app && typeof app.stars === 'number' ? app.stars : undefined,
    branch: 'branch' in app && typeof app.branch === 'string' ? app.branch : undefined,
    website: 'website' in app && typeof app.website === 'string' ? app.website : undefined,
    documentation: 'documentation' in app && typeof app.documentation === 'string' ? app.documentation : undefined,
    categories: app.categories,
    requiredApps: 'requiredApps' in app && Array.isArray(app.requiredApps) ? app.requiredApps : undefined,
    installBranches: 'installBranches' in app ? app.installBranches : undefined,
    latestByBranch: 'latestByBranch' in app ? app.latestByBranch : undefined,
    supportedBenchVersions: app.compatibility?.supportedBenchVersions,
    minimumFrappeVersion: app.compatibility?.minimumFrappeVersion,
    compatibilityStatus: app.compatibilityStatus,
    compatibilityMessage: app.supportText,
  };
  detailsDialogOpen.value = true;
};

const onDetailsPrimaryAction = (eventName: 'add-app' | 'install-app') => {
  if (!selectedAppItem.value) return;
  const appId = selectedAppItem.value.appId;
  detailsDialogOpen.value = false;
  emit(eventName, appId);
};

const disabledActionReason = computed(() => {
  if (props.benchStatus && props.benchStatus !== 'running' && props.benchStatus !== 'success') {
    return 'Start the bench first';
  }
  return 'Wait for current operation to finish';
});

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
