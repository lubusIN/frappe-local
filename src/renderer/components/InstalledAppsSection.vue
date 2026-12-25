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
      class="text-sm text-ink-gray-5"
    >
      No apps installed.
    </div>

    <div
      v-else
      class="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3"
    >
      <div
        v-for="appId in displayAppIds"
        :key="appId"
        class="flex items-center gap-3 p-2 bg-surface-base border border-outline-gray-2 hover:border-outline-gray-3 transition-colors rounded-5"
      >
        <img
          v-if="getAppInfo(appId).icon && !imageErrors[appId]"
          :src="getAppInfo(appId).icon"
          class="w-10 h-10 shrink-0 rounded-5 object-cover shadow-sm ring-1 ring-outline-gray-2"
          @error="imageErrors[appId] = true"
        >
        <div
          v-else
          class="flex w-8 h-8 shrink-0 items-center justify-center rounded-5 bg-surface-gray-2 text-xs font-semibold text-ink-gray-5 shadow-sm ring-1 ring-outline-gray-2"
        >
          {{ (getAppInfo(appId).title || getAppInfo(appId).name || appId).charAt(0).toUpperCase() }}
        </div>

        <div class="flex-1 min-w-0">
          <div class="truncate text-sm font-medium text-ink-gray-9">
            {{ getAppTitle(appId) }}
          </div>
          <div
            v-if="getInstalledMeta(appId)?.version || getUpdateInfo(appId)?.hasUpdate"
            class="mt-1 flex items-center gap-1.5 flex-wrap"
          >
            <Tooltip
              v-if="getInstalledMeta(appId)?.version"
              :text="formatMetaTooltip(appId)"
              :disabled="!formatMetaTooltip(appId)"
            >
              <span class="font-mono text-[11px] text-ink-gray-5">
                v{{ getInstalledMeta(appId)?.version }}
              </span>
            </Tooltip>
            <Tooltip
              v-if="getUpdateInfo(appId)?.hasUpdate"
              :text="formatUpdateTooltip(appId)"
            >
              <Badge
                variant="subtle"
                :theme="getUpdateInfo(appId)?.blocked ? 'amber' : 'blue'"
                class="w-max"
              >
                Update
              </Badge>
            </Tooltip>
          </div>
        </div>

        <Dropdown
          :options="getAppOpenOptions(appId)"
        >
          <Button
            variant="ghost"
            icon="lucide-more-vertical"
            class="!size-7 text-ink-gray-5 hover:text-ink-gray-9"
          />
        </Dropdown>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Badge, Button, Dropdown, Tooltip, toast } from 'frappe-ui';
import type { DropdownItem } from 'frappe-ui';
import { ref, computed } from 'vue';
import { useAppCatalog, useBenches } from '@frappe-local/renderer/composables/data';
import {
  getBenchAppUpdateInfo,
  resolveInstalledAppMeta,
  type AppUpdateSourceInfo,
} from '@frappe-local/renderer/utils/catalog/app-updates';
import { useEditorStatus, useIpc, useProgressCenter, useResourceTaskState, runAndWaitForTask } from '@frappe-local/renderer/composables/system';
import { useAppHealth } from '@frappe-local/renderer/composables/system/useAppHealth';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';

const props = defineProps<{
  appIds: string[];
  benchId: string;
  benchStatus?: string;
  context: 'bench' | 'site';
}>();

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
}>();

const { getAppInfo, getAppTitle } = useAppCatalog();
const { isEditorInstalled } = useEditorStatus();
const { benches, openAppInEditor, refresh, error: openError } = useBenches();
const { tasks, activeLogTaskId: selectedTaskId } = useProgressCenter();
const { getLatestRelevantTaskId } = useResourceTaskState('bench', computed(() => tasks.value || []));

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

const getAppOpenOptions = (appId: string) => {
  const editorOptions: Exclude<DropdownItem, { group: string }>[] = [];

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
          onClick: () => {
            emit('remove-app', appId);
          },
        },
      ],
    },
  ];
};
</script>
