<template>
  <div class="flex flex-col gap-3">
    <div class="flex items-center gap-2">
      <h3 class="text-base-semibold text-ink-gray-9">
        Installed Apps
      </h3>
      <Badge
        theme="gray"
        variant="subtle"
        class="rounded-full !px-1.5"
      >
        {{ displayAppIds.length }}
      </Badge>
    </div>

    <div
      v-if="displayAppIds.length === 0"
      class="flex flex-col items-start gap-3.5 pt-2 text-sm text-ink-gray-5"
    >
      <span>{{ context === 'site' ? 'No apps installed on this site yet.' : 'No apps added to this bench yet.' }}</span>
      <Button
        v-if="showManageButton"
        variant="subtle"
        size="xs"
        icon-left="lucide-plus"
        label="Add"
        @click="$emit('manage-apps')"
      />
    </div>

    <div
      v-else
      class="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-8 gap-y-1"
    >
      <div
        v-for="appId in displayAppIds"
        :key="appId"
        class="group flex cursor-pointer items-center gap-3.5 rounded-7 px-3 py-2.5 -mx-3 transition-colors hover:bg-surface-gray-1"
        @click="openAppDetails(appId)"
      >
        <img
          v-if="getAppInfo(appId).icon && !imageErrors[appId]"
          :src="getAppInfo(appId).icon"
          alt=""
          class="size-10 shrink-0 rounded-6 object-cover ring-1 ring-outline-gray-2"
          @error="imageErrors[appId] = true"
        >
        <div
          v-else
          class="flex size-10 shrink-0 items-center justify-center rounded-6 bg-surface-gray-2 text-sm-semibold text-ink-gray-6 ring-1 ring-outline-gray-2"
        >
          {{ (getAppInfo(appId).title || getAppInfo(appId).name || appId).charAt(0).toUpperCase() }}
        </div>

        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="truncate text-sm-medium text-ink-gray-9 group-hover:underline decoration-outline-gray-4 underline-offset-2">
            {{ getAppTitle(appId) }}
          </span>
          <div
            v-if="getInstalledMeta(appId)?.version || getUpdateInfo(appId)?.hasUpdate"
            class="flex items-center gap-1.5"
          >
            <Tooltip
              v-if="getInstalledMeta(appId)?.version"
              :text="formatMetaTooltip(appId)"
              :disabled="!formatMetaTooltip(appId)"
            >
              <span class="shrink-0 font-mono text-[11px] text-ink-gray-5">
                v{{ getInstalledMeta(appId)?.version }}
              </span>
            </Tooltip>
            <Tooltip
              v-if="getUpdateInfo(appId)?.hasUpdate"
              :text="formatUpdateTooltip(appId)"
            >
              <Badge
                variant="subtle"
                size="sm"
                :theme="getUpdateInfo(appId)?.blocked ? 'amber' : 'blue'"
                class="shrink-0"
              >
                Update
              </Badge>
            </Tooltip>
          </div>
        </div>

        <Dropdown
          :options="getAppOpenOptions(appId)"
          side="bottom"
          align="end"
        >
          <Button
            size="sm"
            variant="ghost"
            icon="lucide-more-horizontal"
            aria-label="App actions"
            @click.stop
          />
          <template #item-label="{ item }">
            <Tooltip
              v-if="item.disabled && getDisabledItemReason(item)"
              :text="getDisabledItemReason(item)"
              side="left"
              :hover-delay="0"
            >
              <span class="pointer-events-auto block w-full cursor-not-allowed">
                {{ item.label }}
              </span>
            </Tooltip>
            <span v-else>{{ item.label }}</span>
          </template>
        </Dropdown>
      </div>
    </div>

    <AppDetailsDialog
      v-model:open="detailsDialogOpen"
      :app="selectedAppDetails"
    />
  </div>
</template>

<script setup lang="ts">
import { Badge, Button, Dropdown, Tooltip, toast } from 'frappe-ui';
import type { DropdownItem } from 'frappe-ui';
import { ref, computed } from 'vue';
import AppDetailsDialog, { type AppDetailsData } from '@frappe-local/renderer/components/dialogs/AppDetailsDialog.vue';
import { useAppCatalog, useBenches } from '@frappe-local/renderer/composables/data';
import {
  getBenchAppUpdateInfo,
  resolveInstalledAppMeta,
  type AppUpdateSourceInfo,
} from '@frappe-local/renderer/utils/catalog/app-updates';
import { useEditorStatus, useIpc, useProgressCenter, useResourceTaskState, runAndWaitForTask } from '@frappe-local/renderer/composables/system';
import { useAppHealth } from '@frappe-local/renderer/composables/system/useAppHealth';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';

const props = withDefaults(defineProps<{
  appIds: string[];
  benchId: string;
  benchStatus?: string;
  context: 'bench' | 'site';
  canRemove?: boolean;
  showManageButton?: boolean;
}>(), {
  benchStatus: undefined,
  canRemove: true,
  showManageButton: false,
});

const displayAppIds = computed(() => {
  const resolvedNames = new Set<string>();
  const uniqueIds: string[] = [];

  for (const id of props.appIds) {
    if (id === 'frappe') continue;
    
    const info = getAppInfo(id);
    const appName = info.name || id;
    
    if (!resolvedNames.has(appName)) {
      resolvedNames.add(appName);
      uniqueIds.push(id);
    }
  }

  return uniqueIds;
});

const emit = defineEmits<{
  (e: 'remove-app', appId: string): void;
  (e: 'manage-apps'): void;
}>();

const { getAppInfo, getAppTitle } = useAppCatalog();
const { isEditorInstalled } = useEditorStatus();
const { benches, openAppInEditor, refresh, error: openError } = useBenches();
const { tasks, activeLogTaskId: selectedTaskId } = useProgressCenter();
const { getLatestRelevantTaskId } = useResourceTaskState('bench', computed(() => tasks.value || []));

const detailsDialogOpen = ref(false);
const selectedAppDetails = ref<AppDetailsData | null>(null);

const openAppDetails = (appId: string) => {
  const info = getAppInfo(appId);
  const meta = getInstalledMeta(appId);
  selectedAppDetails.value = {
    id: info.id || appId,
    name: getAppTitle(appId),
    slug: info.slug || info.name || appId,
    description: info.description,
    icon: info.icon,
    source: info.source,
    type: info.type,
    verified: info.verified,
    license: info.license,
    stars: info.stars,
    website: info.website,
    documentation: info.documentation,
    categories: info.categories,
    requiredApps: info.requiredApps,
    installBranches: info.installBranches,
    latestByBranch: info.latestByBranch,
    supportedBenchVersions: info.compatibility?.supportedBenchVersions,
    minimumFrappeVersion: info.compatibility?.minimumFrappeVersion,
    installedVersion: meta?.version,
    installedBranch: meta?.branch,
    installedCommit: meta?.commit,
  };
  detailsDialogOpen.value = true;
};

const getInstalledMeta = (appId: string) => {
  const bench = benches.value.find((b) => b.id === props.benchId);
  return resolveInstalledAppMeta(bench?.installedAppMeta, appId, getAppInfo(appId) as AppUpdateSourceInfo);
};

const formatMetaTooltip = (appId: string) => {
  const meta = getInstalledMeta(appId);
  if (!meta) return '';
  const parts: string[] = [];
  if (meta.branch) parts.push(`branch: ${meta.branch}`);
  if (meta.commit) parts.push(`commit: ${meta.commit.slice(0, 7)}`);
  return parts.join(' • ');
};

const getUpdateInfo = (appId: string) => {
  const bench = benches.value.find((b) => b.id === props.benchId);
  if (!bench) return undefined;
  return getBenchAppUpdateInfo(bench, appId, getAppInfo(appId) as AppUpdateSourceInfo);
};

const formatUpdateTooltip = (appId: string) => {
  const update = getUpdateInfo(appId);
  if (!update?.hasUpdate) return '';
  const range = update.currentVersion && update.latestVersion
    ? `${update.currentVersion} → ${update.latestVersion}`
    : `Update to ${update.latestVersion ?? 'latest'}`;
  if (update.blocked && update.blockReason) {
    return `${range} (${update.blockReason})`;
  }
  return range;
};
const { health } = useAppHealth();
const ipc = useIpc();
const isWindows = computed(() => health.value?.platform === 'win32');

const imageErrors = ref<Record<string, boolean>>({});

const onUpdateApp = async (appId: string) => {
  const title = getAppTitle(appId);
  const promise = runAndWaitForTask(
    () => ipc.updateBenchApps(props.benchId, [appId]),
    'bench',
    props.benchId,
    /^Update /i,
  ).then(async (res) => {
    await refresh(true);
    return res;
  });

  toastTask(promise, {
    loading: `Updating ${title}...`,
    success: `Updated ${title}.`,
    error: `Failed to update ${title}.`,
    action: {
      label: 'View logs',
      onClick: (e?: Event) => {
        e?.preventDefault();
        selectedTaskId.value = getLatestRelevantTaskId(props.benchId);
      },
    },
  });
};

const getDisabledItemReason = (item: { label?: string; disabled?: boolean }): string => {
  if (!item.disabled) return '';
  const devContainerLabel = isWindows.value ? 'VS Code' : 'Dev Container';
  if (item.label === 'VS Code' && !isEditorInstalled.value) {
    return 'VS Code is not installed';
  }
  if (item.label === devContainerLabel) {
    if (!isEditorInstalled.value) return 'VS Code is not installed';
    if (props.benchStatus !== 'running') return 'Start the bench first';
  }
  if (item.label === 'Remove' || item.label === 'Uninstall') {
    return props.benchStatus !== 'running'
      ? 'Start the bench first'
      : 'Wait for current operation to finish';
  }
  return '';
};

const getAppOpenOptions = (appId: string) => {
  const editorOptions: Exclude<DropdownItem, { group: string }>[] = [
    {
      label: 'Details',
      icon: 'lucide-info',
      onClick: () => openAppDetails(appId),
    },
  ];

  if (props.context === 'bench') {
    const updateInfo = getUpdateInfo(appId);
    if (updateInfo?.hasUpdate) {
      editorOptions.push({
        label: updateInfo.blocked && updateInfo.blockReason
          ? `Update (${updateInfo.blockReason})`
          : 'Update',
        icon: 'lucide-arrow-up-circle',
        disabled: Boolean(updateInfo.blocked),
        onClick: () => void onUpdateApp(appId),
      });
    }
  }

  if (!isWindows.value) {
    editorOptions.push({
      label: 'VS Code',
      icon: 'lucide-code',
      disabled: !isEditorInstalled.value,
      onClick: async () => {
        await openAppInEditor(props.benchId, appId, false);
        if (openError.value) {
          toast.error(openError.value);
        }
      },
    });
  }

  editorOptions.push({
    label: isWindows.value ? 'VS Code' : 'Dev Container',
    icon: 'lucide-box',
    disabled: !isEditorInstalled.value || props.benchStatus !== 'running',
    onClick: async () => {
      await openAppInEditor(props.benchId, appId, true);
      if (openError.value) {
        toast.error(openError.value);
      }
    },
  });

  const isRemoveDisabled = !props.canRemove || props.benchStatus !== 'running';

  return [
    {
      group: 'Open in',
      options: editorOptions,
    },
    {
      group: 'Manage',
      options: [
        {
          label: props.context === 'bench' ? 'Remove' : 'Uninstall',
          icon: 'lucide-trash-2',
          theme: 'red' as const,
          disabled: isRemoveDisabled,
          onClick: () => {
            emit('remove-app', appId);
          },
        },
      ],
    },
  ];
};
</script>
