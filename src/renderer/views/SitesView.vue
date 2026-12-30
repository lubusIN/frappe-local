<template>
  <div class="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-base text-ink-gray-9">
    <PageHeaderBase
      v-if="isEmptyState"
      class="z-10 flex h-12 shrink-0 items-center border-b border-outline-gray-1 bg-surface-base px-4 [-webkit-app-region:drag]"
    >
      <PageHeaderTitle title="Sites" />
    </PageHeaderBase>
    <PageHeaderBase
      v-else
      class="z-10 flex h-12 border-b border-outline-gray-1 bg-surface-base shrink-0 [-webkit-app-region:drag]"
    >
      <!-- List half -->
      <div
        v-show="showList"
        class="flex w-80 sm:w-96 shrink-0 items-center justify-between border-r border-outline-gray-1 px-4"
      >
        <PageHeaderTitle title="Sites" />
        <div class="flex items-center gap-1 [-webkit-app-region:no-drag]">
          <Tooltip :text="loading || creatableBenches.length === 0 ? 'Start or create a bench first' : 'Create site'">
            <span class="inline-flex">
              <Button
                size="sm"
                variant="solid"
                :icon-left="'lucide-plus'"
                label="Create"
                :disabled="loading || creatableBenches.length === 0"
                @click="showCreateSiteModal = true"
              />
            </span>
          </Tooltip>
        </div>
      </div>

      <!-- Reading / Detail half -->
      <div class="flex min-w-0 flex-1 items-center justify-between gap-3 px-5">
        <div class="flex min-w-0 items-center gap-2 [-webkit-app-region:no-drag]">
          <Button
            variant="ghost"
            :icon="showList ? 'lucide-panel-left-close' : 'lucide-panel-left'"
            label="Toggle list"
            @click="showList = !showList"
          />
          <PageHeaderTitle v-if="selectedSite">
            {{ selectedSite.name }}
          </PageHeaderTitle>
          <PageHeaderTitle v-else>
            Site Details
          </PageHeaderTitle>
          <Badge
            v-if="selectedSite"
            variant="subtle"
            size="md"
            :theme="getDisplayTheme(selectedSite)"
            class="shrink-0"
          >
            <template
              v-if="isResourceBusy(selectedSite.id)"
              #prefix
            >
              <i
                class="lucide-loader-circle size-3 animate-spin"
                aria-hidden="true"
              />
            </template>
            {{ getDisplayLabel(selectedSite) }}
          </Badge>
        </div>

        <!-- Site actions -->
        <div
          v-if="selectedSite"
          class="flex shrink-0 items-center gap-2 [-webkit-app-region:no-drag]"
        >
          <Tooltip :text="!isBenchRunning(selectedSite.benchId) ? 'Start the bench first' : (updating || isResourceBusy(selectedSite.id) ? 'Wait for current operation to finish' : (selectedSite.status !== 'ready' && selectedSite.status !== 'failure' ? 'Wait for site to be ready' : 'Open site in browser'))">
            <span class="inline-flex">
              <Button
                variant="subtle"
                size="sm"
                :icon-left="'lucide-external-link'"
                label="Open Site"
                :disabled="!isBenchRunning(selectedSite.benchId) || updating || isResourceBusy(selectedSite.id) || (selectedSite.status !== 'ready' && selectedSite.status !== 'failure')"
                @click="ipc.openSiteExternal(selectedSite.id)"
              />
            </span>
          </Tooltip>
          <Dropdown
            :options="getSiteDetailMoreActions(selectedSite)"
            align="end"
          >
            <Button
              variant="ghost"
              :icon="'lucide-more-horizontal'"
              tooltip="More Actions"
            />
          </Dropdown>
        </div>
      </div>
    </PageHeaderBase>

    <!-- EMPTY STATE -->
    <NoBenchesEmptyState
      v-if="isEmptyState && allBenches.length === 0"
      @create="showCreateBenchModal = true"
    />
    <EmptyState
      v-else-if="isEmptyState"
      class="flex-1 !min-h-0 pb-28"
      title="No sites yet"
      description="Create a site to manage its runtime, logs, and apps."
      :icon="'lucide-app-window'"
    >
      <Button
        v-if="creatableBenches.length > 0"
        variant="solid"
        :icon-left="'lucide-plus'"
        @click="showCreateSiteModal = true"
      >
        Create
      </Button>
      <Button
        v-else
        variant="subtle"
        @click="router.push('/benches')"
      >
        Go to Benches
      </Button>
    </EmptyState>

    <!-- PANE CONTAINER BELOW HEADER -->
    <div
      v-else
      class="flex min-h-0 flex-1 w-full overflow-hidden"
    >
      <!-- Site list pane (Master) -->
      <SiteListPane
        v-show="showList"
        v-model="selectedSiteId"
        v-model:bench-filter="benchFilter"
        :sites="sites"
        :all-benches="allBenches"
        :loading="loading"
        :bench-loading="benchLoading"
        :updating="updating"
        :error="error"
        :is-resource-busy="isResourceBusy"
        @select="selectSite"
        @refresh="refresh"
        @create="showCreateSiteModal = true"
        @open-external="ipc.openSiteExternal"
      />

      <!-- Reading / Detail Pane -->
      <section class="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-surface-base">
        <div
          v-if="!selectedSite"
          class="flex-1 flex items-center justify-center p-8 text-ink-gray-5 text-sm"
        >
          Select a site from the list to inspect details, actions, and apps.
        </div>

        <template v-else>
          <Tabs
            :model-value="activeTab"
            :tabs="siteTabs"
            class="flex-1 min-h-0"
            @update:model-value="activeTab = String($event)"
          >
            <template #tab-panel="{ tab }">
              <SiteOverviewTab
                v-if="tab.value === 'Overview'"
                :site="selectedSite"
                :is-bench-running="isBenchRunning(selectedSite.benchId)"
                :bench-status="selectedBenchForSiteApps?.status"
                :bench-name="selectedBenchForSiteApps?.name"
                :bench-version="selectedBenchForSiteApps?.frappeVersion"
                :bench-http-port="selectedBenchForSiteApps?.httpPort"
                :show-start-bench="showFooterStartBench"
                :tasks="selectedSiteTasks"
                :updating="updating"
                :deleting="deleting"
                :is-busy="isResourceBusy(selectedSite.id)"
                :can-mutate-apps="canActivateSelectedSiteApps"
                @clean-cache="onCleanCache(selectedSite.id, selectedSite.name)"
                @migrate="onMigrate(selectedSite.id, selectedSite.name)"
                @logs="onStatusClick(selectedSite.id)"
                @reset-status="resetSiteStatus(selectedSite)"
                @open-external="ipc.openSiteExternal(selectedSite.id)"
                @open-desk="ipc.openSiteExternal(selectedSite.id, '/app')"
                @open-folder="openFolder(selectedSite.id)"
                @open-shell="openShell(selectedSite.id)"
                @remove-app="onRequestDeactivateSiteApp"
                @go-to-bench="goToParentBench(selectedSite.benchId)"
                @start-bench="onStartBenchForSite(selectedSite.benchId)"
                @manage-apps="activeTab = 'Apps'"
              />

              <SiteAppsTab
                v-else-if="tab.value === 'Apps'"
                :site="selectedSite"
                :bench-id="selectedBenchForSiteApps?.id"
                :bench-status="selectedBenchForSiteApps?.status"
                :frappe-version="selectedBenchForSiteApps?.frappeVersion"
                :can-mutate="canActivateSelectedSiteApps"
                :updating="updating"
                :activating-app-id="activatingSiteApp && activatingSiteApp.siteId === selectedSite.id ? activatingSiteApp.appId : null"
                @add-app="onActivateSiteApp"
                @remove-app="onRequestDeactivateSiteApp"
              />

              <ScrollArea
                v-else-if="tab.value === 'Activity'"
                class="h-full"
              >
                <div class="mx-auto w-full max-w-4xl px-6 py-5">
                  <ActivityList
                    :tasks="selectedSiteTasks"
                    empty-description="Background tasks for this site (creating, migrating, cleaning cache, or managing apps) will appear here."
                    @select-task="selectedTaskId = $event"
                  />
                </div>
              </ScrollArea>
            </template>
          </Tabs>

          <!-- Footer Actions Bar -->
          <footer class="flex shrink-0 items-center justify-between gap-2 border-t border-outline-gray-1 px-5 py-3 bg-surface-base">
            <Button
              variant="subtle"
              size="sm"
              :icon-left="'lucide-boxes'"
              @click="goToParentBench(selectedSite.benchId)"
            >
              Go to Bench
            </Button>
            <Button
              v-if="showFooterStartBench"
              variant="subtle"
              size="sm"
              icon-left="lucide-play"
              :disabled="updating"
              @click="onStartBenchForSite(selectedSite.benchId)"
            >
              Start Bench
            </Button>
          </footer>
        </template>
      </section>
    </div>

    <!-- Modals -->
    <BenchWizardDialog
      v-model:open="showCreateBenchModal"
      @created="onBenchCreated"
    />
    <SiteWizardDialog
      v-model:open="showCreateSiteModal"
      @created="onSiteCreated"
    />
    <ConfirmationDialog
      :open="confirmDeleteSiteOpen"
      title="Delete Site"
      :message="`Are you sure you want to delete site &quot;${deleteSiteName}&quot;? This will remove all data and cannot be undone.`"
      confirm-label="Delete"
      @cancel="confirmDeleteSiteOpen = false"
      @confirm="onConfirmDeleteSite"
    />
    <ConfirmationDialog
      :open="removeSiteAppConfirmOpen"
      title="Uninstall app"
      :message="`Are you sure you want to uninstall &quot;${pendingRemoveSiteAppName}&quot; from site &quot;${selectedSiteForApps?.name}&quot;? This will drop the app's database tables and delete all associated data.`"
      confirm-label="Uninstall"
      @cancel="onCancelDeactivateSiteApp"
      @confirm="onConfirmDeactivateSiteApp"
    />
    <AppUsageDialog
      v-model:open="usageDialogOpen"
      :app-name="usageAppTitle"
      title="App in use"
      :usage="usageData"
    />
  </div>
</template>

<script setup lang="ts">
import { Badge, Button, Dropdown, PageHeaderBase, PageHeaderTitle, ScrollArea, Tabs, Tooltip, toast } from 'frappe-ui';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import { usePersistedBoolean, usePersistedSelection, trackSiteCreationToast } from '@frappe-local/renderer/composables/ui';

import SiteListPane from '@frappe-local/renderer/components/sites/SiteListPane.vue';
import NoBenchesEmptyState from '@frappe-local/renderer/components/benches/NoBenchesEmptyState.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import BenchWizardDialog from '@frappe-local/renderer/components/dialogs/BenchWizardDialog.vue';
import SiteOverviewTab from '@frappe-local/renderer/components/sites/SiteOverviewTab.vue';
import SiteAppsTab from '@frappe-local/renderer/components/sites/SiteAppsTab.vue';
import ActivityList from '@frappe-local/renderer/components/ui/ActivityList.vue';

import SiteWizardDialog from '@frappe-local/renderer/components/dialogs/SiteWizardDialog.vue';
import { useIpc, useProgressCenter, useResourceTaskState, runAndWaitForTask } from '@frappe-local/renderer/composables/system';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';
import AppUsageDialog from '@frappe-local/renderer/components/dialogs/AppUsageDialog.vue';
import { findAppDependents, useAppCatalog, useBenches, useSites } from '@frappe-local/renderer/composables/data';

import type { BenchListItem, SiteListItem } from '@frappe-local/shared/core';

const ipc = useIpc();
const route = useRoute();
const router = useRouter();

const {
  sites,
  loading,
  updating,
  deleting,
  error,
  successMessage,
  cleanCache,
  migrate,
  update,
  remove,
  refresh: load,
  openFolder,
  openShell,
} = useSites();

const { tasks, activeLogTaskId: selectedTaskId } = useProgressCenter();

const activatingSiteApp = ref<{ siteId: string; appId: string } | null>(null);

const refresh = async (force = false) => {
  await load(force);
};

const {
  isResourceBusy,
  formatStatusLabel,
  getStatusTheme,
  getLatestRelevantTaskId,
} = useResourceTaskState('site', computed(() => tasks.value || []));

const onSiteCreated = (site: SiteListItem) => {
  if (benchFilter.value && benchFilter.value !== site.benchId) {
    benchFilter.value = site.benchId;
  }
  selectedSiteId.value = site.id;
  trackSiteCreationToast(site, {
    refreshSites: refresh,
    selectedTaskId,
    getLatestRelevantTaskId
  });
};

watch(successMessage, (msg) => {
  if (msg) {
    toast.success(msg);
    successMessage.value = null;
  }
});

watch(error, (err) => {
  if (err) {
    toast.error(err);
    error.value = null;
  }
});

const onStatusClick = (resourceId: string) => {
  selectedTaskId.value = getLatestRelevantTaskId(resourceId);
};

const {
  benches: allBenches,
  loading: benchLoading,
  refresh: refreshBenches,
  update: updateBench,
} = useBenches();

const isEmptyState = computed(
  () => !loading.value && !benchLoading.value && !error.value && sites.value.length === 0
);
const showCreateBenchModal = ref(false);

const onBenchCreated = (bench: BenchListItem) => {
  void refreshBenches(true);
  void router.push({ path: '/benches', query: { benchId: bench.id, created: '1', benchName: bench.name } });
};

onMounted(() => {
  void refresh(true);
  void refreshBenches(true);
});

const getDisplayTheme = (row: SiteListItem) => {
  if (row.status === 'ready') {
    const benchStatus = allBenches.value.find((b) => b.id === row.benchId)?.status;
    if (benchStatus !== 'running') {
      return 'gray';
    }
  }
  return getStatusTheme(row);
};

const getDisplayLabel = (row: SiteListItem) => {
  if (row.status === 'ready') {
    const benchStatus = allBenches.value.find((b) => b.id === row.benchId)?.status;
    if (benchStatus !== 'running') {
      return 'Offline';
    }
  }
  return formatStatusLabel(row);
};

const selectedSiteId = usePersistedSelection('frappeLocal:selectedSiteId');
const benchFilter = ref(typeof route.query.benchId === 'string' ? route.query.benchId : '');
const showList = usePersistedBoolean('frappeLocal:sitesShowList', true);
const activeTab = usePersistedSelection('frappeLocal:sitesActiveTab');

const selectSite = (id: string) => {
  selectedSiteId.value = id;
};

const isBenchRunning = (benchId: string) => {
  return allBenches.value.find((b) => b.id === benchId)?.status === 'running';
};

const resetSiteStatus = async (site: SiteListItem) => {
  const ok = await update(site.id, { status: 'ready' });
  if (ok) {
    toast.success(`Site "${site.name}" status reset to ready.`);
  }
};

const onCleanCache = async (id: string, name: string) => {
  const promise = runAndWaitForTask(
    () => cleanCache(id),
    'site', id, /^Clean Cache/i
  );
  
  toastTask(promise, {
    loading: `Cleaning cache for ${name}...`,
    success: `Cache cleaned for ${name}.`,
    error: `Failed to clean cache for ${name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(id);
      }
    }
  });
};

const onMigrate = async (id: string, name: string) => {
  const promise = runAndWaitForTask(
    () => migrate(id),
    'site', id, /^Migrate/i
  );
  
  toastTask(promise, {
    loading: `Migrating site ${name}...`,
    success: `Site ${name} migrated successfully.`,
    error: `Failed to migrate site ${name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(id);
      }
    },
  });
};

const confirmDeleteSiteOpen = ref(false);
const deleteSiteId = ref<string | null>(null);
const deleteSiteName = ref('');

const confirmDeleteSite = (id: string, name: string) => {
  deleteSiteId.value = id;
  deleteSiteName.value = name;
  confirmDeleteSiteOpen.value = true;
};

const onConfirmDeleteSite = async () => {
  if (!deleteSiteId.value) return;
  
  const id = deleteSiteId.value;
  const name = deleteSiteName.value;
  
  confirmDeleteSiteOpen.value = false;
  
  try {
    const promise = runAndWaitForTask(
      () => remove(id),
      'site', id, /^Delete site/i
    );
    
    toastTask(promise, {
      loading: `Deleting site ${name}...`,
      success: `Site ${name} deleted successfully.`,
      error: `Failed to delete site ${name}.`,
      action: {
        label: 'View logs',
        onClick: (e?: Event) => {
          e?.preventDefault();
          selectedTaskId.value = getLatestRelevantTaskId(id);
        }
      },
    });
    
    await promise;
    await Promise.all([refresh(true), refreshBenches(true)]);
  } catch {
    // Error is handled by toast
  }
};

const getSiteDetailMoreActions = (site: SiteListItem) => {
  return [
    {
      group: 'Manage',
      options: [
        {
          label: 'Delete',
          icon: 'lucide-trash-2',
          theme: 'red' as const,
          disabled: !isBenchRunning(site.benchId) || updating.value || deleting.value || isResourceBusy(site.id),
          onClick: () => confirmDeleteSite(site.id, site.name),
        },
      ],
    }
  ];
};

const goToParentBench = (benchId: string) => {
  void router.push({ path: '/benches', query: { benchId } });
};

const showCreateSiteModal = ref(false);
const creatableBenches = computed(() => allBenches.value.filter((bench) => bench.status === 'running' || bench.status === 'success'));

const selectedSite = computed(() => {
  const candidates = benchFilter.value
    ? sites.value.filter((s) => s.benchId === benchFilter.value)
    : sites.value;
  if (candidates.length === 0) return null;
  if (selectedSiteId.value) {
    const found = candidates.find((s) => s.id === selectedSiteId.value);
    if (found) return found;
  }
  return candidates[0] ?? null;
});

watch(
  () => sites.value,
  (list) => {
    if (list.length > 0 && (!selectedSiteId.value || !sites.value.some((s) => s.id === selectedSiteId.value))) {
      selectedSiteId.value = list[0]?.id;
    }
  },
  { immediate: true }
);

const selectFirstSiteForBench = (benchId: string, list: SiteListItem[] = sites.value) => {
  if (!benchId) return;
  const benchSites = list.filter((s) => s.benchId === benchId);
  if (benchSites.length > 0 && !benchSites.some((s) => s.id === selectedSiteId.value)) {
    selectedSiteId.value = benchSites[0]?.id;
  }
};

watch(
  () => route.query.benchId,
  (benchId) => {
    const nextBenchId = typeof benchId === 'string' ? benchId : '';
    benchFilter.value = nextBenchId;
    selectFirstSiteForBench(nextBenchId);
  },
  { immediate: true }
);

watch(benchFilter, (nextBenchId) => {
  const currentQueryBenchId = typeof route.query.benchId === 'string' ? route.query.benchId : '';
  const currentQuerySiteId = typeof route.query.siteId === 'string' ? route.query.siteId : '';
  const siteMatchesBench = !nextBenchId || !currentQuerySiteId || sites.value.some((s) => s.id === currentQuerySiteId && s.benchId === nextBenchId);
  if (nextBenchId === currentQueryBenchId && siteMatchesBench) return;
  const nextQuery = { ...route.query };
  if (nextBenchId) {
    nextQuery.benchId = nextBenchId;
  } else {
    delete nextQuery.benchId;
  }
  if (!siteMatchesBench) {
    delete nextQuery.siteId;
  }
  void router.replace({ query: nextQuery });
});

watch(
  () => sites.value,
  (list) => {
    selectFirstSiteForBench(benchFilter.value, list);
  },
  { immediate: true }
);

watch(
  () => [route.query.siteId, sites.value.length] as const,
  ([siteId]) => {
    if (typeof siteId === 'string' && siteId && sites.value.some((s) => s.id === siteId)) {
      selectedSiteId.value = siteId;
    }
  },
  { immediate: true }
);

const selectedSiteForApps = computed(() => selectedSite.value);

const selectedBenchForSiteApps = computed(() => {
  if (!selectedSiteForApps.value) return null;
  return allBenches.value.find((bench) => bench.id === selectedSiteForApps.value?.benchId) ?? null;
});

const selectedSiteTasks = computed(() => {
  const site = selectedSite.value;
  if (!site) return [];
  return (tasks.value || []).filter((t) => t.resource === 'site' && t.resourceId === site.id);
});

const siteTabs = [
  { label: 'Overview', value: 'Overview' },
  { label: 'Apps', value: 'Apps' },
  { label: 'Activity', value: 'Activity' },
];

const activeParentBenchTask = computed(() => {
  const site = selectedSiteForApps.value;
  if (!site) return null;
  return tasks.value.find(
    (t) => t.resource === 'bench' && t.resourceId === site.benchId && (t.status === 'queued' || t.status === 'running')
  ) ?? null;
});

const canActivateSelectedSiteApps = computed(() => {
  const site = selectedSiteForApps.value;
  const bench = selectedBenchForSiteApps.value;
  if (!site || !bench) return false;
  const siteReady = site.status === 'ready' || site.status === 'failure';
  const benchReady = bench.status === 'running' || bench.status === 'success';
  return siteReady && benchReady && !isResourceBusy(site.id) && !activeParentBenchTask.value;
});

const showFooterStartBench = computed(() => {
  const bench = selectedBenchForSiteApps.value;
  if (!bench) return false;
  return bench.status !== 'running' && bench.status !== 'success' && bench.status !== 'queued' && !activeParentBenchTask.value;
});

const onStartBenchForSite = (benchId: string) => {
  const bench = allBenches.value.find((b) => b.id === benchId);
  if (!bench) return;

  const promise = runAndWaitForTask(
    () => updateBench(bench.id, { status: 'running' }),
    'bench',
    bench.id,
    /^(Start|Restart) bench/i
  ).then(async (res) => {
    await Promise.all([refreshBenches(true), refresh(true)]);
    return res;
  });

  toastTask(promise, {
    loading: `Starting bench ${bench.name}`,
    success: `Bench ${bench.name} started.`,
    error: `Failed to start bench ${bench.name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        const benchTask = tasks.value.find(
          (t) => t.resource === 'bench' && t.resourceId === bench.id && (t.status === 'queued' || t.status === 'running')
        ) ?? tasks.value.find((t) => t.resource === 'bench' && t.resourceId === bench.id);
        selectedTaskId.value = benchTask?.taskId ?? null;
      },
    },
  });
};

const { getAppInfo, getAppTitle } = useAppCatalog();
const usageDialogOpen = ref(false);
const usageAppTitle = ref('');
const usageData = ref<{ benches: string[]; sites: string[]; apps?: string[] }>({ benches: [], sites: [], apps: [] });

const removeSiteAppConfirmOpen = ref(false);
const pendingRemoveSiteAppId = ref<string | null>(null);
const pendingRemoveSiteAppName = ref('');

const onActivateSiteApp = async (appId: string) => {
  const site = selectedSiteForApps.value;
  if (!site) return;

  if (site.status !== 'ready' && site.status !== 'failure') {
    toast.error('Wait for site to be ready or in failure state before installing apps.');
    return;
  }

  const bench = selectedBenchForSiteApps.value;
  if (!bench || (bench.status !== 'running' && bench.status !== 'success')) {
    toast.error('Bench must be running before managing site apps.');
    return;
  }

  const appTitle = getAppTitle(appId);

  const existingApps = site.apps ?? [];
  if (existingApps.includes(appId)) {
    return;
  }

  activatingSiteApp.value = { siteId: site.id, appId };
  const nextApps = Array.from(new Set([...existingApps, appId]));

  const promise = runAndWaitForTask(
    () => update(site.id, { apps: nextApps }),
    'site', site.id, /^Install app/i
  ).then(async (res) => {
    await Promise.all([load(true), refreshBenches(true)]);
    return res;
  });

  toastTask(promise, {
    loading: `Installing app ${appTitle} on site ${site.name}`,
    success: `Installed app ${appTitle} on site ${site.name}`,
    error: `Failed to install app ${appTitle}`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(site.id);
      }
    }
  });

  try {
    await promise;
  } catch {
    // Error handled by toast
  } finally {
    if (activatingSiteApp.value?.siteId === site.id && activatingSiteApp.value?.appId === appId) {
      activatingSiteApp.value = null;
    }
  }
};

const onRequestDeactivateSiteApp = (appId: string) => {
  const site = selectedSiteForApps.value;
  if (!site) return;

  const appTitle = getAppTitle(appId);
  const dependentApps = findAppDependents(appId, site.apps || [], getAppInfo);
  if (dependentApps.length > 0) {
    usageAppTitle.value = appTitle;
    usageData.value = { benches: [], sites: [], apps: dependentApps };
    usageDialogOpen.value = true;
    return;
  }

  pendingRemoveSiteAppId.value = appId;
  pendingRemoveSiteAppName.value = appTitle;
  removeSiteAppConfirmOpen.value = true;
};

const onCancelDeactivateSiteApp = () => {
  removeSiteAppConfirmOpen.value = false;
  pendingRemoveSiteAppId.value = null;
  pendingRemoveSiteAppName.value = '';
};

const onConfirmDeactivateSiteApp = async () => {
  const site = selectedSiteForApps.value;
  const appId = pendingRemoveSiteAppId.value;
  
  if (!site || !appId) {
    onCancelDeactivateSiteApp();
    return;
  }

  const appTitle = pendingRemoveSiteAppName.value || appId;

  const bench = selectedBenchForSiteApps.value;
  if (!bench || (bench.status !== 'running' && bench.status !== 'success')) {
    toast.error('Bench must be running before managing site apps.');
    onCancelDeactivateSiteApp();
    return;
  }

  removeSiteAppConfirmOpen.value = false;

  const existingApps = site.apps ?? [];
  const nextApps = existingApps.filter(id => id !== appId);

  const promise = runAndWaitForTask(
    () => update(site.id, { apps: nextApps }),
    'site', site.id, /^Uninstall app/i
  ).then(async (res) => {
    await Promise.all([load(true), refreshBenches(true)]);
    return res;
  });

  toastTask(promise, {
    loading: `Uninstalling app ${appTitle} from site ${site.name}`,
    success: `Uninstalled app ${appTitle} from site ${site.name}`,
    error: `Failed to uninstall app ${appTitle}`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(site.id);
      }
    }
  });
};
</script>

<style scoped>
:deep([data-slot="tab-list"]) {
  padding-left: 1.5rem;
  padding-right: 1.5rem;
  padding-top: 0.5rem;
  padding-bottom: 0.5rem;
}
:deep([data-slot="tab-panel"]) {
  flex: 1 1 0%;
  min-height: 0;
}
</style>
