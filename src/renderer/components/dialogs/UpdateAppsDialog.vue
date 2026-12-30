<template>
  <Dialog
    v-model="open"
    :title="`Update ${bench.name}`"
    size="lg"
  >
    <template #default>
      <div class="flex flex-col gap-3">
        <div class="flex items-center justify-between text-xs text-ink-gray-6">
          <span>Select apps to update (Frappe always updates first).</span>
          <Button
            v-if="selectableAppIds.length > 0"
            variant="ghost"
            size="sm"
            @click="toggleAll"
          >
            {{ allSelected ? 'Deselect all' : 'Select all updates' }}
          </Button>
        </div>

        <div
          v-if="rows.length === 0"
          class="py-6 text-center text-sm text-ink-gray-5"
        >
          All apps are up to date.
        </div>

        <List
          v-else
          :columns="['minmax(0,1fr)', 'auto']"
        >
          <ListRows
            v-slot="{ item: row, value }"
            :items="rows"
            row-key="appId"
          >
            <ListRow
              :value="value"
              class="px-3 py-2"
              :class="row.disabled ? 'opacity-60' : 'cursor-pointer'"
              @click="!row.disabled && onToggle(row.appId, !selected.has(row.appId))"
            >
              <ListCell class="flex items-center gap-3 min-w-0">
                <div @click.stop>
                  <Checkbox
                    :model-value="selected.has(row.appId)"
                    :disabled="row.disabled"
                    @update:model-value="onToggle(row.appId, Boolean($event))"
                  />
                </div>

                <img
                  v-if="row.icon && !imageErrors[row.appId]"
                  :src="row.icon"
                  alt=""
                  class="size-8 shrink-0 rounded-5 object-cover shadow-sm ring-1 ring-outline-gray-2"
                  @error="imageErrors[row.appId] = true"
                >
                <div
                  v-else
                  class="flex size-8 shrink-0 items-center justify-center rounded-5 bg-surface-gray-2 text-xs font-semibold text-ink-gray-7 shadow-sm ring-1 ring-outline-gray-2"
                >
                  {{ row.title.charAt(0).toUpperCase() }}
                </div>

                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-1.5">
                    <span class="truncate text-sm font-medium text-ink-gray-9">
                      {{ row.title }}
                    </span>
                    <Badge
                      v-if="row.isCore"
                      theme="gray"
                      variant="subtle"
                      size="sm"
                    >
                      Core
                    </Badge>
                    <Tooltip
                      v-if="row.blocked && row.blockReason"
                      :text="row.blockReason"
                    >
                      <Badge
                        theme="amber"
                        variant="subtle"
                        size="sm"
                      >
                        Needs Frappe
                      </Badge>
                    </Tooltip>
                  </div>
                  <div
                    v-if="row.branch"
                    class="truncate text-xs text-ink-gray-5"
                  >
                    {{ row.branch }}
                  </div>
                </div>
              </ListCell>

              <ListCell class="self-center justify-end shrink-0 pl-3">
                <div class="flex items-center gap-2 whitespace-nowrap">
                  <div class="flex flex-col items-end gap-1">
                    <span class="font-mono text-xs text-ink-gray-6">{{ row.currentVersion || '—' }}</span>
                    <Badge
                      v-if="row.currentCommit || row.latestCommit"
                      size="sm"
                      variant="subtle"
                      theme="gray"
                      class="font-mono"
                    >
                      {{ shortCommit(row.currentCommit) }}
                    </Badge>
                  </div>
                  <span class="text-xs text-ink-gray-4">→</span>
                  <div class="flex flex-col items-start gap-1">
                    <span class="font-mono text-xs font-medium text-ink-gray-9">{{ row.latestVersion || 'latest' }}</span>
                    <Badge
                      v-if="row.currentCommit || row.latestCommit"
                      size="sm"
                      variant="subtle"
                      theme="gray"
                      class="font-mono"
                    >
                      {{ shortCommit(row.latestCommit) }}
                    </Badge>
                  </div>
                </div>
              </ListCell>
            </ListRow>
          </ListRows>
        </List>
      </div>
    </template>

    <template #actions>
      <div class="flex w-full items-center justify-end gap-2">
        <Button
          variant="subtle"
          :disabled="submitting"
          @click="open = false"
        >
          Cancel
        </Button>
        <Button
          variant="solid"
          :disabled="selected.size === 0 || submitting"
          :loading="submitting"
          @click="onConfirm"
        >
          Update{{ selected.size > 0 ? ` (${selected.size})` : '' }}
        </Button>
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Badge, Button, Checkbox, Dialog, Tooltip } from 'frappe-ui';
import { List, ListCell, ListRow, ListRows } from 'frappe-ui/list';
import type { BenchListItem } from '@frappe-local/shared/core';
import { useAppCatalog } from '@frappe-local/renderer/composables/data';
import {
  getBenchAppUpdateInfo,
  getOrderedUniqueBenchAppIds,
  resolveInstalledAppMeta,
  type AppUpdateSourceInfo,
} from '@frappe-local/renderer/utils/catalog/app-updates';

const props = defineProps<{
  bench: BenchListItem;
  submitting?: boolean;
}>();

const open = defineModel<boolean>('open', { default: false });

const emit = defineEmits<{
  (e: 'confirm', appIds: string[]): void;
}>();

const { getAppInfo, getAppTitle } = useAppCatalog();
const selected = ref<Set<string>>(new Set());
const imageErrors = ref<Record<string, boolean>>({});

const rows = computed(() => {
  const metaMap = props.bench.installedAppMeta ?? {};
  const frappeSelected = selected.value.has('frappe');
  const result = [];

  for (const appId of getOrderedUniqueBenchAppIds(props.bench, (id) => getAppInfo(id) as AppUpdateSourceInfo)) {
    const info = getAppInfo(appId) as AppUpdateSourceInfo;
    const installed = resolveInstalledAppMeta(metaMap, appId, info);
    const update = getBenchAppUpdateInfo(props.bench, appId, info);
    if (!update?.hasUpdate) continue;

    const isCore = appId === 'frappe';
    const blocked = !isCore && update.blocked && !frappeSelected;

    result.push({
      appId,
      title: isCore ? 'Frappe' : getAppTitle(appId),
      icon: isCore ? '/frappe-logo.png' : info.icon,
      isCore,
      branch: installed?.branch,
      currentVersion: installed?.version,
      currentCommit: installed?.commit,
      latestVersion: update.latestVersion,
      latestCommit: update.latestCommit,
      baseBlocked: update.blocked,
      blocked,
      blockReason: update.blockReason,
      disabled: blocked,
    });
  }

  return result;
});

const selectableAppIds = computed(() =>
  rows.value.filter((row) => !row.disabled).map((row) => row.appId),
);

const allSelected = computed(() =>
  selectableAppIds.value.length > 0 &&
  selectableAppIds.value.every((id) => selected.value.has(id)),
);

watch(open, (isOpen) => {
  if (!isOpen) return;
  const next = new Set<string>();
  for (const row of rows.value) {
    if (!row.baseBlocked) {
      next.add(row.appId);
    }
  }
  selected.value = next;
});

const onToggle = (appId: string, checked: boolean) => {
  const next = new Set(selected.value);
  if (checked) {
    next.add(appId);
  } else {
    next.delete(appId);
    // Drop apps that require Frappe to be updated first when Frappe is unchecked.
    if (appId === 'frappe') {
      for (const row of rows.value) {
        if (!row.isCore && row.baseBlocked) {
          next.delete(row.appId);
        }
      }
    }
  }
  selected.value = next;
};

const toggleAll = () => {
  if (allSelected.value) {
    selected.value = new Set();
  } else {
    selected.value = new Set(selectableAppIds.value);
  }
};

const shortCommit = (commit?: string): string => (commit ? commit.slice(0, 7) : '—');

const onConfirm = () => {
  if (selected.value.size === 0) return;
  const ordered = Array.from(selected.value).sort((a, b) => {
    if (a === 'frappe') return -1;
    if (b === 'frappe') return 1;
    return 0;
  });
  emit('confirm', ordered);
};
</script>
