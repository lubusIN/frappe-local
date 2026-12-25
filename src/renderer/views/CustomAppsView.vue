<template>
  <section class="flex flex-col gap-6">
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
          variant="outline"
          :disabled="loading || importing"
          :icon-left="'lucide-upload'"
          @click="triggerImport"
        >
          Import
        </Button>
        <Button
          variant="outline"
          :disabled="loading || customApps.length === 0"
          :icon-left="'lucide-download'"
          @click="onExportApps"
        >
          Export
        </Button>
        <Button
          v-if="customApps.length > 0"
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
      v-if="error && customApps.length === 0"
      kind="error"
      title="Unable to load custom apps"
      :body="error"
      action-label="Retry"
      @action="refresh"
    />

    <StatePanel
      v-if="!error && loading && customApps.length === 0"
      kind="loading"
      title="Loading custom apps"
      body="Fetching your registered custom applications."
    />

    <ResourceListView
      v-if="!error && customApps.length > 0"
      :columns="appColumns"
      :rows="customApps"
      row-key="id"
      empty-title="No custom apps"
      empty-description="No custom apps are available."
    >
      <template #cell="{ column, row }">
        <template v-if="column.key === 'name'">
          <div class="flex min-w-0 items-center gap-3">
            <div class="flex size-8 items-center justify-center overflow-hidden rounded-4 bg-ink-gray-1 border border-ink-gray-2 text-ink-gray-5 flex-shrink-0">
              <img
                v-if="row.icon && !imageErrors[row.id]"
                :src="row.icon"
                class="size-full object-contain"
                @error="imageErrors[row.id] = true"
              >
              <div
                v-else-if="imageErrors[row.id]"
                class="flex size-full items-center justify-center text-xs font-semibold"
              >
                {{ (row.title || row.name).charAt(0).toUpperCase() }}
              </div>
              <i
                v-else
                class="lucide-package size-4"
              />
            </div>
            <div class="flex h-full min-w-0 flex-col justify-center gap-0.5 group">
              <div class="truncate text-sm-medium transition-colors text-ink-gray-9">
                {{ row.title || row.name }}
              </div>
              <div
                class="truncate text-xs text-ink-gray-5"
                :title="row.description || 'No description'"
              >
                {{ row.description || 'No description' }}
              </div>
            </div>
          </div>
        </template>

        <template v-else-if="column.key === 'source'">
          <div class="flex min-w-0 flex-col items-start justify-center gap-1">
            <Badge
              size="sm"
              variant="subtle"
              theme="gray"
            >
              {{ row.type === 'github' ? 'GitHub' : 'Local' }}
            </Badge>
            <button
              type="button"
              class="w-full min-w-0 truncate text-left text-xs text-ink-gray-6 hover:text-ink-gray-9 hover:underline cursor-pointer"
              :title="row.type === 'github' ? `Open ${toGithubWebUrl(row.source)}` : `Open folder ${row.source}`"
              @click.stop="onOpenSource(row)"
            >
              {{ formatSource(row.source) }}
            </button>
          </div>
        </template>

        <template v-else-if="column.key === 'actions'">
          <div
            class="flex h-full items-center justify-end"
            @click.stop
          >
            <Dropdown
              :options="getAppActions(row)"
              side="bottom"
              align="end"
            >
              <template #default>
                <Button
                  size="md"
                  variant="subtle"
                  :icon="'lucide-more-horizontal'"
                />
              </template>
            </Dropdown>
          </div>
        </template>
      </template>
    </ResourceListView>

    <EmptyState
      v-if="!error && !loading && customApps.length === 0"
      title="No custom apps found"
      description="Register a custom app from GitHub or a local directory to install it on your benches."
      :icon="'lucide-package'"
    >
      <Button
        variant="solid"
        @click="showAddModal = true"
      >
        Add Custom App
      </Button>
    </EmptyState>

    <AddCustomAppModal
      v-if="showAddModal"
      @close="showAddModal = false"
      @added="onAppAdded"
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
import { Badge, Button, Dialog, Dropdown, toast, PageHeader } from 'frappe-ui';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';
import type { DropdownItem } from 'frappe-ui';
import { onMounted, ref } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import ResourceListView from '@frappe-local/renderer/components/ui/ResourceListView.vue';
import AddCustomAppModal from '@frappe-local/renderer/components/dialogs/AddCustomAppModal.vue';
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
  loading,
  error,
  refresh,
  update: updateApp,
  remove: deleteApp,
  checkAppUsage,
  openInEditor,
} = useCustomApps();

onMounted(() => {
  void refresh(true);
});

const showAddModal = ref(false);
const imageErrors = ref<Record<string, boolean>>({});
const refreshingIds = ref<Record<string, boolean>>({});

const appColumns = [
  { label: 'App', key: 'name', width: 'minmax(200px, 1fr)' },
  { label: 'Source', key: 'source', width: 'minmax(180px, 280px)' },
  { label: '', key: 'actions', width: '48px', align: 'right' },
] satisfies object[];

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
      loading: `Refreshing metadata for ${appLabel}...`,
      success: `Refreshed metadata for ${appLabel}`,
      error: `Failed to refresh metadata for ${appLabel}`,
    });
    await task;
  } catch {
    // handled by toast
  } finally {
    refreshingIds.value[app.id] = false;
  }
};

const getAppActions = (app: CustomAppListItem) => {
  const actions: DropdownItem[] = [];

  if (app.type === 'local') {
    actions.push({
      label: 'Open in VS Code',
      icon: 'lucide-code',
      disabled: !isEditorInstalled.value,
      onClick: () => openInEditor(app.name || app.title || app.id, false),
    });
  }

  actions.push({
    label: 'Refresh metadata',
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

const onAppAdded = () => {
  showAddModal.value = false;
  refresh(true);
};

const formatSource = (path: string) => {
  if (!path) return '';
  return path.replace(/^\/Users\/[^/]+/, '~');
};

const toGithubWebUrl = (source: string): string => {
  const trimmed = source.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('git@github.com:')) {
    return `https://github.com/${trimmed.slice('git@github.com:'.length).replace(/\.git$/, '')}`;
  }
  return trimmed.replace(/\.git$/, '');
};

const onOpenSource = async (app: CustomAppListItem) => {
  try {
    if (app.type === 'github') {
      const opened = await ipc.openExternal(toGithubWebUrl(app.source));
      if (!opened) {
        toast.error('Failed to open GitHub repository.');
      }
      return;
    }

    const opened = await ipc.openCustomAppFolder(app.id);
    if (!opened) {
      toast.error('Failed to open local folder.');
    }
  } catch {
    toast.error(app.type === 'github' ? 'Failed to open GitHub repository.' : 'Failed to open local folder.');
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

    await refresh(true);
    const total = analysis.newApps.length + analysis.conflicts.length;
    const verb = mode === 'replace' ? 'Replaced list with' : 'Imported';
    toast.success(`${verb} ${total} ${total === 1 ? 'app' : 'apps'}.`);
    onCancelImportDialog();
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Failed to import custom apps.');
  } finally {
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
