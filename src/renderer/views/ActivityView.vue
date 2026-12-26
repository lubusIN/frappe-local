<template>
  <section class="mx-auto flex w-full max-w-4xl flex-col gap-5">
    <PageHeader class="[-webkit-app-region:drag]">
      <div class="flex min-w-0 items-center gap-3">
        <h1 class="text-lg-medium truncate text-ink-gray-9">
          Activity
        </h1>
        <Badge
          v-if="statusCounts.active > 0"
          theme="blue"
          size="md"
          variant="subtle"
          class="shrink-0"
        >
          <span class="flex items-center gap-1.5">
            <i class="lucide-loader-circle size-3 animate-spin" />
            <span>{{ statusCounts.active }} active</span>
          </span>
        </Badge>
      </div>
      <div
        v-if="tasks.length > 0"
        class="flex items-center gap-2 [-webkit-app-region:no-drag]"
      >
        <Button
          v-if="hasCompletedTasks && statusCounts.active > 0"
          variant="subtle"
          theme="gray"
          icon-left="lucide-check-check"
          @click="onClearCompleted"
        >
          Clear completed
        </Button>
        <Button
          variant="subtle"
          theme="red"
          icon-left="lucide-trash-2"
          @click="showClearConfirm = true"
        >
          Clear all
        </Button>
      </div>
    </PageHeader>

    <div class="flex flex-wrap items-center gap-3">
      <div class="w-64 max-w-full flex-none">
        <FormControl
          v-model="searchQueryModel"
          type="text"
          variant="outline"
          placeholder="Search activity…"
          :debounce="150"
        >
          <template #prefix>
            <i class="lucide-search size-4 text-ink-gray-5" />
          </template>
        </FormControl>
      </div>
      <div class="ml-auto flex flex-wrap items-center gap-2">
        <Select
          v-model="resourceFilterModel"
          class="flex-none"
          variant="ghost"
          :options="resourceOptions"
        />
        <Select
          v-model="timeRangeModel"
          class="flex-none"
          variant="ghost"
          :options="timeRangeOptions"
        />
        <TabButtons
          v-if="tasks.length > 0"
          v-model="statusFilterModel"
          class="max-w-full overflow-x-auto"
          :options="statusTabOptions"
        />
      </div>
    </div>

    <div
      v-if="progressLoading"
      class="flex items-center justify-center p-12 text-sm text-ink-gray-5"
    >
      <LoadingIndicator class="mr-2 h-4 w-4" />
      <span>Subscribing to task stream…</span>
    </div>

    <ErrorNotice
      v-else-if="errorNotice"
      :notice="errorNotice"
      tone="warning"
      @action="retryProgressSubscription"
    />

    <EmptyState
      v-else-if="activityRows.length === 0 && tasks.length > 0"
      title="No matching activity"
      description="No tasks match your current search or filters."
      icon="lucide-search-x"
    >
      <Button
        variant="subtle"
        theme="gray"
        @click="resetFilters"
      >
        Reset filters
      </Button>
    </EmptyState>

    <EmptyState
      v-else-if="activityRows.length === 0"
      title="No activity yet"
      description="Background tasks like creating benches, installing apps, and migrating sites will appear here."
      icon="lucide-activity"
    />

    <ResourceListView
      v-else
      :columns="activityColumns"
      :rows="activityRows"
      row-key="taskId"
      empty-title="No activity"
      empty-description="No background tasks or recent activity found."
      :on-row-click="onActivityRowClick"
    >
      <template #cell="{ column, row }">
        <template v-if="column.key === 'task'">
          <div class="flex min-w-0 max-w-[520px] items-center">
            <span class="truncate text-sm font-medium text-ink-gray-9">
              {{ formatTaskTitle(row.taskName) }}
            </span>
          </div>
        </template>

        <template v-else-if="column.key === 'state'">
          <TaskStatusBadge
            :status="row.status"
            size="sm"
          />
        </template>

        <template v-else-if="column.key === 'timing'">
          <div class="flex min-w-0 justify-end">
            <Tooltip
              :text="formatFullActivityTime(row.timestamp)"
              :hover-delay="150"
            >
              <span class="inline-flex items-center gap-1.5 whitespace-nowrap text-xs tabular-nums text-ink-gray-5">
                <span>{{ formatActivityTime(row.timestamp) }}</span>
                <template v-if="row.createdAt">
                  <span aria-hidden="true">·</span>
                  <TaskTimer
                    :start-time="row.createdAt"
                    :end-time="isTaskActive(row) ? undefined : row.timestamp"
                    :running="isTaskActive(row)"
                    :show-label="false"
                    size-class="text-xs"
                    :color-class="isTaskActive(row) ? 'tabular-nums text-ink-blue-3' : 'tabular-nums text-ink-gray-5'"
                  />
                </template>
              </span>
            </Tooltip>
          </div>
        </template>

        <template v-else-if="column.key === 'actions'">
          <div
            class="flex items-center justify-end gap-1"
            @click.stop
          >
            <Tooltip
              v-if="canCancelTask(row)"
              text="Cancel task"
              :hover-delay="150"
            >
              <Button
                variant="ghost"
                theme="red"
                size="sm"
                icon="lucide-square"
                @click="requestCancelTask(row)"
              />
            </Tooltip>
          </div>
        </template>
      </template>
    </ResourceListView>

    <ConfirmationDialog
      :open="showClearConfirm"
      title="Clear All Activity"
      message="Are you sure you want to clear all activity history, including items outside the current filters? This action cannot be undone."
      @confirm="onConfirmClear"
      @cancel="showClearConfirm = false"
    />

    <ConfirmationDialog
      :open="Boolean(pendingCancelTask)"
      title="Cancel Task"
      :message="pendingCancelTask ? `Are you sure you want to cancel '${formatTaskTitle(pendingCancelTask.taskName)}'? It will be forcefully aborted, which may leave resources in an inconsistent state.` : ''"
      confirm-label="Cancel Task"
      @confirm="onConfirmCancelTask"
      @cancel="pendingCancelTask = null"
    />
  </section>
</template>

<script setup lang="ts">
import { Badge, Button, FormControl, LoadingIndicator, PageHeader, Select, TabButtons, Tooltip, toast } from 'frappe-ui';
import { computed, ref } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import ErrorNotice from '@frappe-local/renderer/components/ui/ErrorNotice.vue';
import ResourceListView from '@frappe-local/renderer/components/ui/ResourceListView.vue';
import TaskStatusBadge from '@frappe-local/renderer/components/ui/TaskStatusBadge.vue';
import TaskTimer from '@frappe-local/renderer/components/ui/TaskTimer.vue';
import { useAppCatalog } from '@frappe-local/renderer/composables/data';
import { useIpc, useProgressCenter } from '@frappe-local/renderer/composables/system';
import {
  countProgressTaskStatuses,
  isProgressTaskActive,
  type ProgressTaskSummary,
} from '@frappe-local/renderer/controllers';
import { buildErrorRemediationNotice, formatStatus } from '@frappe-local/renderer/utils';
import type { TaskStatus } from '@frappe-local/shared/domain';

const ipc = useIpc();
const { formatTaskTitle } = useAppCatalog();

const {
  tasks,
  filteredTasks,
  loading: progressLoading,
  error: progressError,
  statusFilter,
  resourceFilter,
  recentOnly,
  searchQuery,
  clearTasks,
  clearCompletedTasks,
  activeLogTaskId,
  reconnect,
} = useProgressCenter();

const showClearConfirm = ref(false);
const pendingCancelTask = ref<ProgressTaskSummary | null>(null);

const onConfirmClear = () => {
  clearTasks();
  showClearConfirm.value = false;
};

const onClearCompleted = () => {
  clearCompletedTasks();
  toast.success('Completed activity cleared.');
};

const searchQueryModel = computed({
  get: () => searchQuery.value,
  set: (value: string) => {
    searchQuery.value = value;
  },
});

const resourceFilterModel = computed({
  get: () => resourceFilter.value,
  set: (value: string) => {
    resourceFilter.value = value as typeof resourceFilter.value;
  },
});

const timeRangeModel = computed({
  get: () => (recentOnly.value ? '24h' : 'all'),
  set: (value: string) => {
    recentOnly.value = value === '24h';
  },
});

const resourceOptions = [
  { label: 'All resources', value: 'all' },
  { label: 'Bench', value: 'bench' },
  { label: 'Site', value: 'site' },
  { label: 'Runtime', value: 'runtime' },
  { label: 'System', value: 'system' },
];

const timeRangeOptions = [
  { label: 'Last 24 hours', value: '24h' },
  { label: 'All history', value: 'all' },
];

const statusCounts = computed(() => countProgressTaskStatuses(tasks.value, recentOnly.value));

const hasCompletedTasks = computed(() =>
  tasks.value.some((task) => !isProgressTaskActive(task))
);

const resetFilters = () => {
  statusFilter.value = 'all';
  resourceFilter.value = 'all';
  searchQuery.value = '';
  recentOnly.value = false;
};

const statusFilterModel = computed({
  get: () => statusFilter.value,
  set: (value: string | number) => {
    statusFilter.value = String(value) as typeof statusFilter.value;
  },
});

const getStatusCount = (value: string | number): number => {
  const key = String(value) as keyof typeof statusCounts.value;
  return statusCounts.value[key] ?? 0;
};

const statusTabOptions = computed<Array<{ label: string; value: TaskStatus | 'all' }>>(() => [
  { label: 'All', value: 'all' },
  { label: formatStatus('running', 'task'), value: 'running' },
  { label: formatStatus('queued', 'task'), value: 'queued' },
  { label: formatStatus('cancelling', 'task'), value: 'cancelling' },
  { label: formatStatus('failure', 'task'), value: 'failure' },
  { label: formatStatus('success', 'task'), value: 'success' },
  { label: formatStatus('cancelled', 'task'), value: 'cancelled' },
].filter((option) => option.value === 'all' || getStatusCount(option.value) > 0 || statusFilter.value === option.value));

const retryProgressSubscription = async (): Promise<void> => {
  await reconnect();
};

const activityRows = computed(() => filteredTasks.value);

const isTaskActive = (task: ProgressTaskSummary): boolean => isProgressTaskActive(task);

const canCancelTask = (task: ProgressTaskSummary): boolean => {
  if (task.status !== 'running' && task.status !== 'queued') return false;
  if (task.cancellable !== false) return true;
  if (task.cancellableAfterMs == null) return false;
  const elapsed = Date.now() - Date.parse(task.createdAt);
  return elapsed >= task.cancellableAfterMs;
};

const hasCancellableTasks = computed(() => activityRows.value.some((row) => canCancelTask(row)));

const activityColumns = computed(() => {
  const columns: object[] = [
    { key: 'task', label: 'Activity', width: 'minmax(260px, 520px)' },
    { key: 'state', label: 'State', width: '140px' },
    { key: 'timing', label: 'Time', width: '170px', align: 'right' },
  ];
  if (hasCancellableTasks.value) {
    columns.push({ key: 'actions', label: '', width: '56px', align: 'right' });
  }
  return columns;
});

const requestCancelTask = (task: ProgressTaskSummary) => {
  pendingCancelTask.value = task;
};

const onConfirmCancelTask = async () => {
  const task = pendingCancelTask.value;
  pendingCancelTask.value = null;
  if (!task) return;

  try {
    const cancelled = await ipc.cancelTask(task.taskId);
    if (!cancelled) {
      toast.error('Could not cancel task');
    }
  } catch (error) {
    toast.error(`Failed to cancel task: ${error instanceof Error ? error.message : String(error)}`);
  }
};

const dateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

const fullDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const startOfDay = (value: Date): number =>
  new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();

const formatActivityTime = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';

  const diffMs = Math.max(0, Date.now() - date.getTime());
  const diffMinutes = Math.floor(diffMs / 60_000);
  const diffHours = Math.floor(diffMs / 3_600_000);

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;

  const today = startOfDay(new Date());
  const itemDay = startOfDay(date);
  const dayDiff = Math.round((today - itemDay) / 86_400_000);

  if (dayDiff === 1) return 'Yesterday';
  return dateTimeFormatter.format(date);
};

const formatFullActivityTime = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return fullDateTimeFormatter.format(date);
};

const onActivityRowClick = (row: object) => {
  activeLogTaskId.value = (row as ProgressTaskSummary).taskId;
};

const errorNotice = computed(() =>
  progressError.value ? buildErrorRemediationNotice('progress', progressError.value) : null
);
</script>
