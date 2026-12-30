<template>
  <div class="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-surface-base text-ink-gray-9">
    <PageHeaderBase
      v-if="isEmptyState"
      class="z-10 flex h-12 shrink-0 items-center border-b border-outline-gray-1 bg-surface-base px-4 [-webkit-app-region:drag]"
    >
      <PageHeaderTitle title="Benches" />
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
        <PageHeaderTitle title="Benches" />
        <div class="flex items-center gap-1 [-webkit-app-region:no-drag]">
          <Button
            size="sm"
            variant="solid"
            :icon-left="'lucide-plus'"
            label="Create"
            :disabled="loading"
            @click="showCreateBenchModal = true"
          />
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
          <PageHeaderTitle v-if="selectedBench">
            {{ selectedBench.name }}
          </PageHeaderTitle>
          <PageHeaderTitle v-else>
            Bench Details
          </PageHeaderTitle>
          <Badge
            v-if="selectedBench"
            variant="subtle"
            size="md"
            :theme="getStatusTheme(selectedBench)"
            class="shrink-0"
          >
            <template
              v-if="isResourceBusy(selectedBench.id)"
              #prefix
            >
              <i
                class="lucide-loader-circle size-3 animate-spin"
                aria-hidden="true"
              />
            </template>
            {{ formatStatusLabel(selectedBench) }}
          </Badge>
        </div>

        <!-- Bench actions -->
        <div
          v-if="selectedBench"
          class="flex shrink-0 items-center gap-1 [-webkit-app-region:no-drag]"
        >
          <Button
            v-if="selectedBenchUpdateCount > 0"
            variant="subtle"
            size="sm"
            icon-left="lucide-arrow-up-circle"
            tooltip="View and select updates"
            :disabled="updating || deleting || isResourceBusy(selectedBench.id)"
            @click="showUpdateAppsDialog = true"
          >
            Updates
          </Button>
          <Dropdown
            :options="getBenchMoreActions(selectedBench)"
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
      v-if="isEmptyState"
      @create="showCreateBenchModal = true"
    />

    <!-- PANE CONTAINER BELOW HEADER -->
    <div
      v-else
      class="flex min-h-0 flex-1 w-full overflow-hidden"
    >
      <!-- Bench list pane (Master) -->
      <BenchListPane
        v-show="showList"
        v-model="selectedBenchId"
        :benches="benches"
        :loading="loading"
        :error="error"
        :is-resource-busy="isResourceBusy"
        @select="selectBench"
        @refresh="refresh"
        @create="showCreateBenchModal = true"
      />

      <!-- Reading / Detail Pane -->
      <section class="flex h-full min-h-0 min-w-0 flex-1 flex-col bg-surface-base">
        <div
          v-if="!selectedBench"
          class="flex-1 flex items-center justify-center p-8 text-ink-gray-5 text-sm"
        >
          Select a bench from the list to inspect details, actions, and apps.
        </div>

        <template v-else>
          <Tabs
            :model-value="activeTab"
            :tabs="benchTabs"
            class="flex-1 min-h-0"
            @update:model-value="activeTab = String($event)"
          >
            <template #tab-panel="{ tab }">
              <BenchOverviewTab
                v-if="tab.value === 'Overview'"
                :bench="selectedBench"
                :health="health"
                :sites="selectedBenchSites"
                :tasks="selectedBenchTasks"
                :update-count="selectedBenchUpdateCount"
                :updating="updating"
                :deleting="deleting"
                :opening-folder="openingFolder"
                :is-editor-installed="isEditorInstalled"
                :is-busy="isResourceBusy(selectedBench.id)"
                @start="onSetBenchStatus(selectedBench.id, 'running', selectedBench.status)"
                @restart="onSetBenchStatus(selectedBench.id, 'running', selectedBench.status)"
                @stop="onStopBench(selectedBench.id)"
                @build="onBuildBench(selectedBench.id)"
                @logs="onStatusClick(selectedBench.id)"
                @open-folder="onOpenBenchFolder(selectedBench.id)"
                @open-shell="onOpenBenchShell(selectedBench.id)"
                @open-editor="openInEditor(selectedBench.id, $event)"
                @remove-app="onRequestRemoveBenchApp"
                @add-site="showCreateSiteModal = true"
                @select-site="onInspectSite"
                @open-site="ipc.openSiteExternal($event)"
                @review-updates="showUpdateAppsDialog = true"
                @manage-apps="activeTab = 'Apps'"
              />

              <BenchAppsTab
                v-else-if="tab.value === 'Apps'"
                :bench="selectedBench"
                :can-mutate="canMutateApps"
                :updating="updating"
                :pending-remove-id="pendingRemoveBenchAppId"
                @add-app="onAddBenchApp"
                @remove-app="onRequestRemoveBenchApp"
              />

              <ScrollArea
                v-else-if="tab.value === 'Activity'"
                class="h-full"
              >
                <div class="mx-auto w-full max-w-4xl px-6 py-5">
                  <ActivityList
                    :tasks="selectedBenchTasks"
                    empty-description="Background tasks for this bench (starting, building, updating, or managing apps) will appear here."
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
              :icon-left="'lucide-app-window'"
              @click="onManageBenchSites(selectedBench.id)"
            >
              Go to Sites ({{ getBenchSiteCount(selectedBench.id) }})
            </Button>
          </footer>
        </template>
      </section>
    </div>

    <!-- Modals -->
    <ConfirmationDialog
      :open="confirmDeleteBenchOpen"
      title="Delete Bench"
      :message="`Are you sure you want to delete bench &quot;${deleteBenchName}&quot;? This cannot be undone.`"
      confirm-label="Delete"
      @cancel="cancelDeleteBench"
      @confirm="onConfirmDeleteBench"
    />
    <BenchWizardDialog
      v-model:open="showCreateBenchModal"
      @created="onBenchCreated"
    />
    <SiteWizardDialog
      v-model:open="showCreateSiteModal"
      :fixed-bench-id="selectedBench?.id"
      @created="onSiteCreated"
    />
    <ConfirmationDialog
      :open="removeAppConfirmOpen"
      title="Remove app"
      :message="removeAppConfirmMessage"
      confirm-label="Remove app"
      @cancel="onCancelRemoveBenchApp"
      @confirm="onConfirmRemoveBenchApp"
    />
    <AppUsageDialog
      v-model:open="usageDialogOpen"
      :app-name="usageAppTitle"
      title="App in use"
      :usage="usageData"
    />
    <UpdateAppsDialog
      v-if="selectedBench"
      v-model:open="showUpdateAppsDialog"
      :bench="selectedBench"
      :submitting="updating"
      @confirm="(appIds) => onConfirmSelectedUpdates(selectedBench!, appIds)"
    />
    <Dialog
      v-model="overwriteDialogOpen"
      title="App folder already exists"
      size="md"
    >
      <template #default>
        <p class="text-sm text-ink-gray-6">
          <strong class="text-ink-gray-9">apps/{{ overwriteConflictFolder }}</strong> already exists on bench
          <strong class="text-ink-gray-9">{{ selectedBench?.name }}</strong>.
          Choose whether to keep the existing folder or overwrite it with a fresh clone.
        </p>
      </template>
      <template #actions>
        <div class="flex w-full items-center justify-end gap-2">
          <Button
            variant="subtle"
            @click="onCancelOverwriteDialog"
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            @click="onResolveOverwrite(false)"
          >
            Use existing
          </Button>
          <Button
            variant="outline"
            theme="red"
            @click="onResolveOverwrite(true)"
          >
            Overwrite & Reinstall
          </Button>
        </div>
      </template>
    </Dialog>
  </div>
</template>

<script setup lang="ts">
import { Badge, Button, Dialog, Dropdown, PageHeaderBase, PageHeaderTitle, ScrollArea, Tabs, toast } from 'frappe-ui';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import UpdateAppsDialog from '@frappe-local/renderer/components/dialogs/UpdateAppsDialog.vue';
import BenchListPane from '@frappe-local/renderer/components/benches/BenchListPane.vue';
import NoBenchesEmptyState from '@frappe-local/renderer/components/benches/NoBenchesEmptyState.vue';
import BenchOverviewTab from '@frappe-local/renderer/components/benches/BenchOverviewTab.vue';
import BenchAppsTab from '@frappe-local/renderer/components/benches/BenchAppsTab.vue';
import ActivityList from '@frappe-local/renderer/components/ui/ActivityList.vue';
import { useConfirmAction, usePersistedBoolean, usePersistedSelection, trackSiteCreationToast } from '@frappe-local/renderer/composables/ui';
import { useIpc, useProgressCenter, useResourceTaskState, runAndWaitForTask, useEditorStatus, useDiagnostics } from '@frappe-local/renderer/composables/system';
import { findAppDependents, useAppCatalog, useBenches, useSites } from '@frappe-local/renderer/composables/data';
import { countBenchUpdates, type AppUpdateSourceInfo } from '@frappe-local/renderer/utils/catalog/app-updates';
import { useAppHealth } from '@frappe-local/renderer/composables/system/useAppHealth';
import BenchWizardDialog from '@frappe-local/renderer/components/dialogs/BenchWizardDialog.vue';
import SiteWizardDialog from '@frappe-local/renderer/components/dialogs/SiteWizardDialog.vue';
import AppUsageDialog from '@frappe-local/renderer/components/dialogs/AppUsageDialog.vue';
import type { BenchListItem } from '@frappe-local/shared/core';

const { isEditorInstalled } = useEditorStatus();
const { health } = useAppHealth();

const route = useRoute();
const router = useRouter();

const {
  benches,
  loading,
  updating,
  deleting,
  openingFolder,
  error,
  successMessage,
  update,
  build,
  remove: deleteBench,
  checkAppUsage,
  openFolder,
  openShell,
  openInEditor,
  refresh,
} = useBenches();

const isEmptyState = computed(() => !loading.value && !error.value && benches.value.length === 0);

const { sites, refresh: refreshSites } = useSites();

onMounted(() => {
  void refresh(true);
  void refreshSites(true);
});

const showCreateSiteModal = ref(false);

const { tasks, activeLogTaskId: selectedTaskId } = useProgressCenter();
const { run: runDiagnostics } = useDiagnostics();

const {
  setPendingAction: setPendingBenchAction,
  clearPendingAction: clearPendingBenchAction,
  isResourceBusy,
  formatStatusLabel,
  getStatusTheme,
  getLatestRelevantTaskId,
} = useResourceTaskState('bench', computed(() => tasks.value || []));

const {
  getLatestRelevantTaskId: getLatestRelevantSiteTaskId,
} = useResourceTaskState('site', computed(() => tasks.value || []));

const onSiteCreated = (site: { id: string, name: string }) => {
  trackSiteCreationToast(site, {
    refreshSites,
    selectedTaskId,
    getLatestRelevantTaskId: getLatestRelevantSiteTaskId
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

const { getAppInfo, getAppTitle } = useAppCatalog();
const removeAppConfirmOpen = ref(false);
const pendingRemoveBenchAppId = ref<string | null>(null);
const pendingRemoveBenchAppName = ref('');

const usageDialogOpen = ref(false);
const usageAppTitle = ref('');
const usageData = ref<{ benches: string[]; sites: string[]; apps?: string[] }>({ benches: [], sites: [], apps: [] });

const selectedBenchId = usePersistedSelection('frappeLocal:selectedBenchId');
const showList = usePersistedBoolean('frappeLocal:benchesShowList', true);
const activeTab = usePersistedSelection('frappeLocal:benchesActiveTab');

const selectBench = (id: string) => {
  selectedBenchId.value = id;
};

const selectedBench = computed(() => {
  if (selectedBenchId.value) {
    const found = benches.value.find((b) => b.id === selectedBenchId.value);
    if (found) return found;
  }
  return benches.value[0] ?? null;
});

watch(
  () => benches.value,
  (list) => {
    if (list.length > 0 && (!selectedBenchId.value || !benches.value.some((b) => b.id === selectedBenchId.value))) {
      selectedBenchId.value = list[0]?.id;
    }
  },
  { immediate: true }
);

const lastHandledCreatedBenchId = ref<string | null>(null);

watch(
  () => [route.query.benchId, route.query.created, route.query.benchName, benches.value.length] as const,
  ([benchId, created, benchName]) => {
    if (typeof benchId === 'string' && benchId && benches.value.some((b) => b.id === benchId)) {
      selectedBenchId.value = benchId;
    }

    if (created === '1' && typeof benchId === 'string' && benchId && lastHandledCreatedBenchId.value !== benchId) {
      lastHandledCreatedBenchId.value = benchId;
      const resolvedName = benches.value.find((b) => b.id === benchId)?.name
        || (typeof benchName === 'string' && benchName ? benchName : benchId);
      void router.replace({ path: '/benches', query: { benchId } });
      queueMicrotask(() => {
        void onBenchCreated({ id: benchId, name: resolvedName });
      });
    }
  },
  { immediate: true }
);

const selectedBenchForApps = computed(() => selectedBench.value);

const canMutateApps = computed(() => {
  const bench = selectedBenchForApps.value;
  if (!bench) return false;
  return bench.status === 'running' && !isResourceBusy(bench.id);
});

const normalizeSelection = (selectedIds: readonly string[]): string[] =>
  Array.from(new Set(selectedIds.map((id) => id.trim()).filter(Boolean)));

const queueBenchAppsUpdate = async (nextApps: readonly string[]) => {
  const bench = selectedBenchForApps.value;
  if (!bench) {
    return false;
  }

  const normalizedNextApps = normalizeSelection(nextApps);
  const currentApps = normalizeSelection(bench.apps);
  const sameApps = normalizedNextApps.length === currentApps.length && normalizedNextApps.every((appId, index) => appId === currentApps[index]);
  if (sameApps) {
    return false;
  }

  return update(bench.id, { apps: normalizedNextApps });
};

const overwriteDialogOpen = ref(false);
const overwritePendingAppId = ref<string | null>(null);
const overwriteConflictFolder = ref('');

const executeAddBenchApp = async (appId: string, overwrite: boolean) => {
  const bench = selectedBenchForApps.value;
  if (!bench || !canMutateApps.value) {
    return;
  }

  const nextApps = normalizeSelection([...bench.apps, appId]);

  const promise = runAndWaitForTask(
    () => update(bench.id, {
      apps: normalizeSelection(nextApps),
      ...(overwrite ? { overwriteApps: [appId] } : {}),
    }),
    'bench', bench.id, /^(Get) app .* on /i
  ).then(async (res) => {
    await Promise.all([refresh(true), refreshSites(true)]);
    return res;
  });

  const appTitle = getAppTitle(appId);
  toastTask(promise, {
    loading: `${overwrite ? 'Reinstalling' : 'Getting'} app ${appTitle} for bench ${bench.name}`,
    success: `${overwrite ? 'Reinstalled' : 'Got'} app ${appTitle} on bench ${bench.name}`,
    error: `Failed to get app ${appTitle}`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(bench.id);
      },
    },
  });
};

const onCancelOverwriteDialog = () => {
  overwriteDialogOpen.value = false;
  overwritePendingAppId.value = null;
  overwriteConflictFolder.value = '';
};

const onResolveOverwrite = async (overwrite: boolean) => {
  const appId = overwritePendingAppId.value;
  onCancelOverwriteDialog();
  if (!appId) return;
  await executeAddBenchApp(appId, overwrite);
};

const onAddBenchApp = async (appId: string) => {
  const bench = selectedBenchForApps.value;
  if (!bench || !canMutateApps.value) {
    return;
  }

  try {
    const existingFolder = await ipc.checkExistingAppFolder(bench.id, appId);
    if (existingFolder) {
      overwritePendingAppId.value = appId;
      overwriteConflictFolder.value = existingFolder;
      overwriteDialogOpen.value = true;
      return;
    }
  } catch {
    // Proceed with safe default (skip if folder exists)
  }

  await executeAddBenchApp(appId, false);
};

const onRequestRemoveBenchApp = async (appId: string) => {
  const bench = selectedBenchForApps.value;
  if (!bench || !canMutateApps.value) {
    return;
  }

  const appTitle = getAppTitle(appId) || appId;

  const info = getAppInfo(appId);
  
  const identifiers = [appId];
  if (info.id && !identifiers.includes(info.id)) identifiers.push(info.id);
  if (info.name && !identifiers.includes(info.name)) identifiers.push(info.name);
  if (info.title && !identifiers.includes(info.title)) identifiers.push(info.title);

  try {
    const dependentApps = findAppDependents(appId, bench.apps || [], getAppInfo);
    const usage = await checkAppUsage(bench.id, identifiers);
    if (usage.inUse || dependentApps.length > 0) {
      usageAppTitle.value = appTitle;
      usageData.value = { benches: usage.benches, sites: usage.sites, apps: dependentApps };
      usageDialogOpen.value = true;
      return;
    }

    pendingRemoveBenchAppId.value = appId;
    pendingRemoveBenchAppName.value = appTitle;
    removeAppConfirmOpen.value = true;
  } catch {
    toast.error('Failed to check app usage');
  }
};

const onCancelRemoveBenchApp = () => {
  removeAppConfirmOpen.value = false;
  pendingRemoveBenchAppId.value = null;
  pendingRemoveBenchAppName.value = '';
};

const removeAppConfirmMessage = computed(() => {
  const bench = selectedBenchForApps.value;
  if (!bench) {
    return 'Remove this app from the bench?';
  }

  return `Remove ${pendingRemoveBenchAppName.value} from bench "${bench.name}"? This will update the bench app list and remove the app from the bench.`;
});

const onConfirmRemoveBenchApp = async () => {
  const bench = selectedBenchForApps.value;
  const appId = pendingRemoveBenchAppId.value;
  if (!bench || !appId || !canMutateApps.value) {
    onCancelRemoveBenchApp();
    return;
  }
  
  const appTitle = pendingRemoveBenchAppName.value || appId;

  removeAppConfirmOpen.value = false;
  pendingRemoveBenchAppId.value = null;
  pendingRemoveBenchAppName.value = '';

  const info = getAppInfo(appId);
  const identifiers = new Set([appId, info.id, info.name, info.title].filter((v): v is string => Boolean(v)));

  const nextApps = bench.apps.filter((existingAppId) => !identifiers.has(existingAppId));

  const promise = runAndWaitForTask(
    () => queueBenchAppsUpdate(nextApps),
    'bench', bench.id, /^(Remove) app .* on /i
  ).then(async (res) => {
    await Promise.all([refresh(true), refreshSites(true)]);
    return res;
  });

  toastTask(promise, {
    loading: `Removing app ${appTitle} from bench ${bench.name}`,
    success: `Removed app ${appTitle} from bench ${bench.name}`,
    error: `Failed to remove app ${appTitle}`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(bench.id);
      },
    },
  });
};

const onManageBenchSites = (id: string) => {
  router.push({ name: 'sites', query: { benchId: id } });
};

const getBenchSiteCount = (benchId: string) => {
  return sites.value.filter((s) => s.benchId === benchId).length;
};


const {
  isOpen: confirmDeleteBenchOpen,
  pendingId: deleteBenchId,
  pendingName: deleteBenchName,
  open: confirmDeleteBench,
  cancel: cancelDeleteBench,
} = useConfirmAction();

const ipc = useIpc();

const selectedBenchUpdateCount = computed(() => {
  const bench = selectedBench.value;
  if (!bench) return 0;
  return countBenchUpdates(bench, (appId) => getAppInfo(appId) as AppUpdateSourceInfo);
});

const selectedBenchSites = computed(() => {
  const bench = selectedBench.value;
  if (!bench) return [];
  return sites.value.filter((s) => s.benchId === bench.id);
});

const selectedBenchTasks = computed(() => {
  const bench = selectedBench.value;
  if (!bench) return [];
  return (tasks.value || []).filter((t) => t.resource === 'bench' && t.resourceId === bench.id);
});

const benchTabs = [
  { label: 'Overview', value: 'Overview' },
  { label: 'Apps', value: 'Apps' },
  { label: 'Activity', value: 'Activity' },
];

const onInspectSite = (siteId: string) => {
  router.push({ name: 'sites', query: { siteId } });
};

const showUpdateAppsDialog = ref(false);

const onConfirmSelectedUpdates = async (bench: BenchListItem, appIds: string[]) => {
  showUpdateAppsDialog.value = false;
  await onUpdateBenchApps(bench, appIds);
};

const onUpdateBenchApps = async (bench: BenchListItem, apps?: string[]) => {
  const label = apps?.length ? apps.join(', ') : 'Frappe and all apps';
  const promise = runAndWaitForTask(
    () => ipc.updateBenchApps(bench.id, apps),
    'bench',
    bench.id,
    /^Update /i,
  ).then(async (res) => {
    await Promise.all([refresh(true), refreshSites(true)]);
    return res;
  });

  toastTask(promise, {
    loading: `Updating ${label} on ${bench.name}...`,
    success: `Updated ${label} on ${bench.name}.`,
    error: `Failed to update ${label} on ${bench.name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(bench.id);
      },
    },
  });
};

const getBenchMoreActions = (bench: BenchListItem) => {
  const actions = [
    {
      group: 'Manage',
      options: [
        {
          label: 'Delete',
          icon: 'lucide-trash-2',
          theme: 'red' as const,
          disabled: updating.value || deleting.value || bench.status === 'running' || isResourceBusy(bench.id),
          onClick: () => confirmDeleteBench(bench.id, bench.name),
        },
      ],
    },
  ];
  return actions;
};

const onStatusClick = (resourceId: string) => {
  selectedTaskId.value = getLatestRelevantTaskId(resourceId);
};

const showCreateBenchModal = ref(false);

const onStopBench = async (id: string) => {
  await onSetBenchStatus(id, 'stopped');
};

const onBuildBench = async (id: string) => {
  const bench = benches.value.find((b) => b.id === id);
  const name = bench ? bench.name : '';

  const promise = runAndWaitForTask(
    () => build(id),
    'bench',
    id,
    /^Build bench/i
  ).then(() => refresh(true));

  toastTask(promise, {
    loading: `Building bench ${name}...`,
    success: `Bench ${name} build complete.`,
    error: `Failed to build bench ${name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(id);
      }
    },
  });
};

const onSetBenchStatus = async (id: string, status: 'running' | 'stopped', currentStatus?: string) => {
  const bench = benches.value.find(b => b.id === id);
  const name = bench ? bench.name : '';

  let loadingMsg = '';
  let successMsg = '';
  let errorMsg = '';
  let actionMatch: RegExp;

  if (status === 'running') {
    if (currentStatus === 'running') {
      loadingMsg = `Restarting bench ${name}`;
      successMsg = `Bench ${name} restarted.`;
      errorMsg = `Failed to restart bench ${name}.`;
      actionMatch = /^(Start|Restart) bench/i;
      setPendingBenchAction(id, 'restarting');
    } else {
      loadingMsg = `Starting bench ${name}`;
      successMsg = `Bench ${name} started.`;
      errorMsg = `Failed to start bench ${name}.`;
      actionMatch = /^(Start|Restart) bench/i;
      setPendingBenchAction(id, 'starting');
    }
  } else {
    loadingMsg = `Stopping bench ${name}`;
    successMsg = `Bench ${name} stopped.`;
    errorMsg = `Failed to stop bench ${name}.`;
    actionMatch = /^Stop bench/i;
    setPendingBenchAction(id, 'stopping');
  }

  const promise = runAndWaitForTask(
    () => update(id, { status }),
    'bench', id, actionMatch
  );
  toastTask(promise, {
    loading: loadingMsg,
    success: successMsg,
    error: errorMsg,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(id);
      }
    },
  });

  try {
    await promise;
    if (status === 'running') {
      runDiagnostics();
    }
  } catch {
    clearPendingBenchAction(id);
  }
};

const onConfirmDeleteBench = async () => {
  if (!deleteBenchId.value) return;
  const id = deleteBenchId.value;
  const name = deleteBenchName.value;
  cancelDeleteBench();
  try {
    const promise = runAndWaitForTask(
      () => deleteBench(id),
      'bench', id, /^Delete bench/i
    );
    toastTask(promise, {
      loading: `Deleting bench ${name}`,
      success: `Bench ${name} deleted.`,
      error: `Failed to delete bench ${name}.`,
      action: {
        label: 'View logs',
        onClick: (e?: Event) => {
          e?.preventDefault();
          selectedTaskId.value = getLatestRelevantTaskId(id);
        }
      },
    });
    await promise;
    void refreshSites(true);
  } catch {
    // handled by toast
  }
};

const onOpenBenchFolder = async (id: string) => {
  await openFolder(id);
};

const onBenchCreated = async (bench: Pick<BenchListItem, 'id' | 'name'>) => {
  selectedBenchId.value = bench.id;
  const benchStartTime = Date.now();
  void refresh(true);
  
  const benchPromise = runAndWaitForTask(() => Promise.resolve(), 'bench', bench.id, /^Create bench/i, { startTime: benchStartTime }).then(() => refresh(true));
  
  const benchToast = toastTask(benchPromise, {
    loading: `Creating bench ${bench.name}...`,
    success: `Bench ${bench.name} created.`,
    error: `Failed to create bench ${bench.name}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(bench.id);
      }
    }
  });

  benchPromise.then(async () => {
    await refreshSites(true);
    const initialSite = sites.value.find(s => s.benchId === bench.id && s.status === 'queued');
    if (initialSite) {
      const sitePromise = runAndWaitForTask(() => Promise.resolve(), 'site', initialSite.id, /^Create Site/i, { startTime: benchStartTime }).then(() => refreshSites(true));
      
      toastTask(sitePromise, {
        id: benchToast.toastId, // Chain to the existing toast
        loading: `Bench ${bench.name} created. Creating initial site ${initialSite.name}...`,
        success: `Bench and site created successfully.`,
        error: `Failed to create site ${initialSite.name}.`,
        action: {
          label: 'View logs',
          onClick: (e?: Event) => {
            e?.preventDefault();
            selectedTaskId.value = getLatestRelevantSiteTaskId(initialSite.id);
          }
        }
      });
    }
  }).catch(() => {
    // Error is already handled by the first toastTask
  });
};

const onOpenBenchShell = async (id: string) => {
  await openShell(id);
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
