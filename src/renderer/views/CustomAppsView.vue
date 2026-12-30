<template>
  <section class="flex flex-1 flex-col gap-6">
    <PageHeader class="[-webkit-app-region:drag]">
      <h1 class="text-lg-medium truncate text-ink-gray-9">
        My Apps
      </h1>
      <div class="flex items-center gap-2 [-webkit-app-region:no-drag]">
        <input
          ref="importFileInput"
          type="file"
          accept="application/json,.json"
          class="hidden"
          @change="onImportFileSelected"
        >
        <Button
          v-if="hasAnyApps"
          variant="ghost"
          :disabled="loading || importing"
          :icon-left="'lucide-upload'"
          @click="triggerImport"
        >
          Import
        </Button>
        <Button
          v-if="hasAnyApps"
          variant="ghost"
          :disabled="loading || customApps.length === 0"
          :icon-left="'lucide-download'"
          @click="onExportApps"
        >
          Export
        </Button>
        <Button
          v-if="hasAnyApps"
          variant="solid"
          :disabled="loading || importing"
          :icon-left="'lucide-plus'"
          @click="showAddModal = true"
        >
          Add
        </Button>
      </div>
    </PageHeader>

    <StatePanel
      v-if="error"
      kind="error"
      title="Unable to load custom apps"
      :body="error"
      action-label="Retry"
      @action="refresh"
    />

    <StatePanel
      v-if="!error && loading && !hasAnyApps"
      kind="loading"
      title="Loading custom apps"
      body="Fetching your registered custom applications."
    />

    <div
      v-if="hasAnyApps"
      class="mx-auto flex w-full max-w-4xl flex-col gap-5"
    >
      <div class="flex flex-wrap items-center justify-between gap-2.5">
        <div class="w-64 max-w-full flex-none">
          <FormControl
            v-model="searchQuery"
            type="text"
            placeholder="Search custom apps…"
          >
            <template #prefix>
              <span
                class="lucide-search w-4 text-ink-gray-6"
                aria-hidden="true"
              />
            </template>
          </FormControl>
        </div>
        <TabButtons
          v-model="sourceFilter"
          class="ml-auto shrink-0"
          :options="sourceFilterOptions"
        />
      </div>

      <EmptyState
        v-if="filteredPendingApps.length === 0 && filteredApps.length === 0"
        title="No matching apps"
        description="No custom apps match your current search or filter."
        icon="lucide-search"
      >
        <Button
          size="sm"
          variant="subtle"
          @click="clearFilters"
        >
          Clear filters
        </Button>
      </EmptyState>

      <div
        v-else
        class="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2"
      >
        <div
          v-for="pending in filteredPendingApps"
          :key="pending.id"
          class="flex items-center gap-3.5 rounded-7 p-3 -mx-3 transition-colors hover:bg-surface-gray-1"
        >
          <div class="flex size-10 shrink-0 items-center justify-center rounded-6 bg-surface-gray-2 ring-1 ring-outline-gray-2">
            <span
              v-if="pending.status === 'extracting'"
              class="lucide-loader-2 size-4 animate-spin text-ink-gray-6"
              aria-hidden="true"
            />
            <span
              v-else
              class="lucide-alert-circle size-4 text-ink-red-7"
              aria-hidden="true"
            />
          </div>

          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-sm-medium text-ink-gray-9">
              {{ pending.title }}
            </span>
            <p
              class="truncate text-xs"
              :class="pending.status === 'failed' ? 'text-ink-red-7' : 'text-ink-gray-5'"
              :title="pending.error || pending.description"
            >
              {{ pending.status === 'failed' ? (pending.error || 'Failed to fetch app details') : pending.description }}
            </p>
          </div>

          <div
            v-if="pending.status === 'failed'"
            class="flex shrink-0 items-center gap-1"
            @click.stop
          >
            <Tooltip text="Retry">
              <Button
                size="sm"
                variant="outline"
                @click="retryPending(pending.id)"
              >
                Retry
              </Button>
            </Tooltip>
            <Tooltip text="Dismiss">
              <Button
                size="sm"
                variant="ghost"
                icon="lucide-x"
                aria-label="Dismiss"
                @click="dismissPending(pending.id)"
              />
            </Tooltip>
          </div>
        </div>

        <div
          v-for="row in filteredApps"
          :key="row.id"
          class="group flex cursor-pointer items-center gap-3.5 rounded-7 p-3 -mx-3 transition-colors hover:bg-surface-gray-1"
          @click="openAppDetails(row)"
        >
          <div class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-6 bg-surface-gray-2 text-sm-semibold text-ink-gray-6 ring-1 ring-outline-gray-2">
            <img
              v-if="row.icon && !imageErrors[row.id]"
              :src="row.icon"
              alt=""
              class="size-full object-cover"
              @error="imageErrors[row.id] = true"
            >
            <span v-else>
              {{ (row.title || row.name).charAt(0).toUpperCase() }}
            </span>
          </div>

          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <span class="truncate text-sm-medium text-ink-gray-9 group-hover:underline decoration-outline-gray-4 underline-offset-2">
              {{ row.title || row.name }}
            </span>
            <p
              class="truncate text-xs text-ink-gray-5"
              :title="row.description || 'No description'"
            >
              {{ row.description || 'No description' }}
            </p>
          </div>

          <div
            class="flex shrink-0 items-center gap-1"
            @click.stop
          >
            <Dropdown
              :options="getAppActions(row)"
              side="bottom"
              align="end"
            >
              <template #default>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="lucide-more-horizontal"
                  aria-label="App actions"
                />
              </template>
            </Dropdown>
          </div>
        </div>
      </div>
    </div>

    <EmptyState
      v-if="!error && !loading && !hasAnyApps"
      class="flex-1 !min-h-0 pb-28"
      title="No apps yet"
      description="Add from GitHub or a local folder to install on your benches."
      :icon="'lucide-package'"
    >
      <div class="flex items-center justify-center gap-2">
        <Button
          variant="solid"
          :disabled="importing"
          :icon-left="'lucide-plus'"
          @click="showAddModal = true"
        >
          Add
        </Button>
        <Button
          variant="outline"
          :disabled="importing"
          :icon-left="'lucide-upload'"
          @click="triggerImport"
        >
          Import
        </Button>
      </div>
    </EmptyState>

    <AddCustomAppModal
      v-if="showAddModal"
      @close="showAddModal = false"
    />

    <ConfirmationDialog
      :open="confirmDeleteOpen"
      title="Delete Custom App"
      :message="`Are you sure you want to remove &quot;${deleteAppName}&quot; from your custom apps? It will not be uninstalled from benches.`"
      confirm-label="Delete"
      @cancel="cancelDelete"
      @confirm="onConfirmDelete"
    />

    <AppUsageDialog
      v-model:open="usageDialogOpen"
      :app-name="usageAppTitle"
      title="App in use"
      :usage="usageData"
    />

    <AppDetailsDialog
      v-model:open="detailsDialogOpen"
      :app="selectedAppDetails"
    />

    <Dialog
      v-model="importDialogOpen"
      title="Import custom apps"
      size="md"
    >
      <template #default>
        <div class="space-y-3 text-sm text-ink-gray-6">
          <p>
            Found
            <strong class="text-ink-gray-9">{{ pendingImport.conflicts.length }}</strong>
            existing {{ pendingImport.conflicts.length === 1 ? 'app' : 'apps' }} matching entries in this file<template v-if="pendingImport.newApps.length > 0">
              and <strong class="text-ink-gray-9">{{ pendingImport.newApps.length }}</strong>
              new {{ pendingImport.newApps.length === 1 ? 'app' : 'apps' }}
            </template>.
          </p>
          <ul class="max-h-40 overflow-y-auto rounded-6 border border-outline-gray-1 bg-surface-gray-1 px-3 py-2 space-y-1 text-xs text-ink-gray-8">
            <li
              v-for="conflict in pendingImport.conflicts"
              :key="conflict.existing.id"
              class="flex items-center justify-between gap-2"
            >
              <span class="truncate font-medium">{{ conflict.existing.title || conflict.existing.name }}</span>
              <span class="shrink-0 text-ink-gray-5">Matched by {{ conflict.reason }}</span>
            </li>
          </ul>
          <p class="text-xs text-ink-gray-5">
            Choose <strong class="text-ink-gray-8">Update</strong> to keep other apps and update matching ones with imported metadata, or <strong class="text-ink-gray-8">Replace all</strong> to replace the entire list with this file.
          </p>
        </div>
      </template>
      <template #actions>
        <div class="flex w-full items-center justify-end gap-2">
          <Button
            variant="subtle"
            :disabled="importing"
            @click="onCancelImportDialog"
          >
            Cancel
          </Button>
          <Button
            variant="outline"
            :loading="importing && importMode === 'update'"
            :disabled="importing"
            @click="onApplyPendingImport('update')"
          >
            Update
          </Button>
          <Button
            variant="outline"
            theme="red"
            :loading="importing && importMode === 'replace'"
            :disabled="importing"
            @click="onApplyPendingImport('replace')"
          >
            Replace all
          </Button>
        </div>
      </template>
    </Dialog>
  </section>
</template>

<script setup lang="ts">
import { Button, Dialog, Dropdown, FormControl, PageHeader, TabButtons, Tooltip, toast } from 'frappe-ui';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';
import type { DropdownItem } from 'frappe-ui';
import { computed, onMounted, ref } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import AddCustomAppModal from '@frappe-local/renderer/components/dialogs/AddCustomAppModal.vue';
import AppDetailsDialog, { type AppDetailsData } from '@frappe-local/renderer/components/dialogs/AppDetailsDialog.vue';
import AppUsageDialog from '@frappe-local/renderer/components/dialogs/AppUsageDialog.vue';

import { useConfirmAction } from '@frappe-local/renderer/composables/ui';

import { useCustomApps } from '@frappe-local/renderer/composables/data';
import { useEditorStatus, useIpc } from '@frappe-local/renderer/composables/system';
import {
  analyzeCustomAppsImport,
  parseAndValidateCustomAppsImport,
  serializeCustomAppsExport,
  type CustomAppImportAnalysis,
} from '@frappe-local/renderer/utils/custom-apps/transfer';
import type { CustomAppListItem } from '@frappe-local/shared/core';
import type { CreateCustomAppInput, UpdateCustomAppInput } from '@frappe-local/shared/domain';

const ipc = useIpc();

const { isEditorInstalled } = useEditorStatus();

const {
  customApps,
  pendingCustomApps,
  loading,
  error,
  refresh,
  update: updateApp,
  remove: deleteApp,
  retryPending,
  dismissPending,
  checkAppUsage,
  openInEditor,
} = useCustomApps();

const hasAnyApps = computed(() => customApps.value.length > 0 || pendingCustomApps.value.length > 0);

onMounted(() => {
  void refresh(true);
});

const showAddModal = ref(false);
const imageErrors = ref<Record<string, boolean>>({});
const refreshingIds = ref<Record<string, boolean>>({});
const searchQuery = ref('');
const sourceFilter = ref<'all' | 'github' | 'local'>('all');

const sourceFilterOptions: Array<{ label: string; value: 'all' | 'github' | 'local' }> = [
  { label: 'All', value: 'all' },
  { label: 'GitHub', value: 'github' },
  { label: 'Local', value: 'local' },
];

const filteredPendingApps = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return pendingCustomApps.value.filter((app) => {
    if (sourceFilter.value !== 'all' && app.type !== sourceFilter.value) {
      return false;
    }
    if (!q) return true;
    const title = (app.title || app.name || '').toLowerCase();
    const source = (app.source || '').toLowerCase();
    return title.includes(q) || source.includes(q);
  });
});

const filteredApps = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  return customApps.value.filter((app) => {
    if (sourceFilter.value !== 'all' && app.type !== sourceFilter.value) {
      return false;
    }
    if (!q) return true;
    const title = (app.title || app.name || '').toLowerCase();
    const description = (app.description || '').toLowerCase();
    const source = (app.source || '').toLowerCase();
    return title.includes(q) || description.includes(q) || source.includes(q);
  });
});

const clearFilters = () => {
  searchQuery.value = '';
  sourceFilter.value = 'all';
};

const {
  isOpen: confirmDeleteOpen,
  pendingId: deleteAppId,
  pendingName: deleteAppName,
  open: confirmDelete,
  cancel: cancelDelete,
} = useConfirmAction();

const onRefreshMetadata = async (app: CustomAppListItem) => {
  if (refreshingIds.value[app.id]) return;
  const appLabel = app.title || app.name;
  refreshingIds.value[app.id] = true;

  const task = (async () => {
    const metadata = await window.frappeLocal?.extractCustomApp(app.type, app.source);
    if (!metadata) {
      throw new Error('Failed to extract app metadata');
    }
    await updateApp(app.id, {
      name: metadata.name,
      title: metadata.title,
      description: metadata.description || '',
      branch: metadata.branch,
      license: metadata.license,
      requiredApps: metadata.requiredApps,
      installBranches: metadata.installBranches,
      releases: metadata.releases,
      compatibility: metadata.compatibility,
      icon: metadata.icon,
    });
    delete imageErrors.value[app.id];
  })();

  try {
    toastTask(task, {
      loading: `Refreshing ${appLabel}...`,
      success: `Refreshed ${appLabel}`,
      error: `Failed to refresh ${appLabel}`,
    });
    await task;
  } catch {
    // handled by toast
  } finally {
    refreshingIds.value[app.id] = false;
  }
};

const getAppActions = (app: CustomAppListItem) => {
  const actions: DropdownItem[] = [
    {
      label: 'Details',
      icon: 'lucide-info',
      onClick: () => openAppDetails(app),
    },
  ];

  if (app.type === 'local') {
    actions.push({
      label: 'Open in VS Code',
      icon: 'lucide-code',
      disabled: !isEditorInstalled.value,
      onClick: () => openInEditor(app.name || app.title || app.id, false),
    });
  }

  actions.push({
    label: 'Refresh',
    icon: 'lucide-refresh-cw',
    disabled: Boolean(refreshingIds.value[app.id]),
    onClick: () => onRefreshMetadata(app),
  });

  actions.push({
    label: 'Delete',
    icon: 'lucide-trash-2',
    theme: 'red' as const,
    onClick: () => onDeleteClick(app.id, app.title || app.name),
  });

  return actions;
};

const detailsDialogOpen = ref(false);
const selectedAppDetails = ref<AppDetailsData | null>(null);

const openAppDetails = (row: CustomAppListItem) => {
  selectedAppDetails.value = {
    id: row.id,
    name: row.title || row.name,
    slug: row.name,
    description: row.description,
    icon: row.icon,
    source: row.source,
    type: row.type,
    branch: row.branch,
    license: row.license,
    requiredApps: row.requiredApps,
    installBranches: row.installBranches,
    supportedBenchVersions: row.compatibility?.supportedBenchVersions,
    minimumFrappeVersion: row.compatibility?.minimumFrappeVersion,
  };
  detailsDialogOpen.value = true;
};

const usageDialogOpen = ref(false);
const usageAppTitle = ref('');
const usageData = ref({ benches: [] as string[], sites: [] as string[] });

const onDeleteClick = async (appId: string, appName: string) => {
  try {
    const usage = await checkAppUsage(appId);
    if (usage.inUse) {
      usageAppTitle.value = appName;
      usageData.value = { benches: usage.benches, sites: usage.sites };
      usageDialogOpen.value = true;
      return;
    }
    
    // Not in use, safe to confirm deletion
    confirmDelete(appId, appName);
  } catch {
    toast.error('Failed to check app usage');
  }
};

const onConfirmDelete = async () => {
  if (!deleteAppId.value) return;
  const id = deleteAppId.value;
  const name = deleteAppName.value;
  cancelDelete();
  try {
    const promise = deleteApp(id);
    toastTask(promise, {
      loading: `Removing app ${name}...`,
      success: `Removed app ${name}`,
      error: `Failed to remove app ${name}`
    });
    await promise;
  } catch {
    // handled by toast
  }
};

const importFileInput = ref<HTMLInputElement | null>(null);
const importDialogOpen = ref(false);
const importing = ref(false);
const importMode = ref<'update' | 'replace' | null>(null);
const pendingImport = ref<CustomAppImportAnalysis>({ newApps: [], conflicts: [] });

const toUpdatePayload = (app: CreateCustomAppInput): UpdateCustomAppInput => {
  const { id: _id, ...rest } = app;
  void _id;
  return rest;
};

const onExportApps = async () => {
  if (customApps.value.length === 0) return;

  try {
    const json = serializeCustomAppsExport(customApps.value);
    const result = await ipc.exportCustomApps(json);
    if (result.canceled) return;

    toast.success(`Exported ${customApps.value.length} ${customApps.value.length === 1 ? 'app' : 'apps'}.`);
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Failed to export custom apps.');
  }
};

const triggerImport = () => {
  importFileInput.value?.click();
};

const onCancelImportDialog = () => {
  importDialogOpen.value = false;
  pendingImport.value = { newApps: [], conflicts: [] };
  importMode.value = null;
};

const applyImport = async (analysis: CustomAppImportAnalysis, mode: 'update' | 'replace') => {
  importing.value = true;
  importMode.value = mode;
  try {
    if (mode === 'replace') {
      const matchedIds = new Set(analysis.conflicts.map((conflict) => conflict.existing.id));
      for (const existing of customApps.value) {
        if (!matchedIds.has(existing.id)) {
          await ipc.deleteCustomApp(existing.id);
        }
      }
    }

    for (const conflict of analysis.conflicts) {
      await ipc.updateCustomApp(conflict.existing.id, toUpdatePayload(conflict.incoming));
    }

    for (const app of analysis.newApps) {
      await ipc.createCustomApp(app);
    }

    const total = analysis.newApps.length + analysis.conflicts.length;
    const verb = mode === 'replace' ? 'Replaced list with' : 'Imported';
    toast.success(`${verb} ${total} ${total === 1 ? 'app' : 'apps'}.`);
    onCancelImportDialog();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Failed to import custom apps.');
  } finally {
    await refresh(true).catch(() => {});
    importing.value = false;
    importMode.value = null;
  }
};

const onApplyPendingImport = async (mode: 'update' | 'replace') => {
  await applyImport(pendingImport.value, mode);
};

const onImportFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement | null;
  const file = input?.files?.[0];
  if (input) {
    input.value = '';
  }
  if (!file) return;

  try {
    const raw = await file.text();
    const parsed = parseAndValidateCustomAppsImport(raw);
    if (!parsed.ok) {
      toast.error(parsed.error);
      return;
    }

    const analysis = analyzeCustomAppsImport(parsed.apps, customApps.value);
    if (analysis.conflicts.length > 0) {
      pendingImport.value = analysis;
      importDialogOpen.value = true;
      return;
    }

    await applyImport(analysis, 'update');
  } catch {
    toast.error('Failed to read the selected file.');
  }
};
</script>
