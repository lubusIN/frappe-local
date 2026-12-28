<template>
  <div class="flex w-full flex-col gap-5">
    <div
      v-if="tasks.length > 0"
      class="flex flex-wrap items-center gap-3"
    >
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
          v-if="showResourceFilter"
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
          v-model="statusFilterModel"
          class="max-w-full overflow-x-auto"
          :options="statusTabOptions"
        />
      </div>
    </div>

    <div
      v-if="loading"
      class="flex items-center justify-center p-12 text-sm text-ink-gray-5"
    >
      <LoadingIndicator class="mr-2 h-4 w-4" />
      <span>Subscribing to task stream…</span>
    </div>

    <ErrorNotice
      v-else-if="errorNotice"
      :notice="errorNotice"
      tone="warning"
      @action="$emit('retry')"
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
      :class="emptyStateClass"
      title="No activity yet"
      :description="emptyDescription"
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
          <div class="flex min-w-0 w-full items-center">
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
                    :color-class="isTaskActive(row) ? 'tabular-nums text-ink-blue-6' : 'tabular-nums text-ink-gray-5'"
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
                aria-label="Cancel task"
                @click="requestCancelTask(row)"
              >
                <span
                  class="block size-2.5 rounded-[2px] bg-current"
                  aria-hidden="true"
                />
              </Button>
            </Tooltip>
          </div>
        </template>
      </template>
    </ResourceListView>

    <ConfirmationDialog
      :open="Boolean(pendingCancelTask)"
      title="Cancel Task"
      :message="pendingCancelTask ? `Are you sure you want to cancel '${formatTaskTitle(pendingCancelTask.taskName)}'? It will be forcefully aborted, which may leave resources in an inconsistent state.` : ''"
      confirm-label="Cancel Task"
      @confirm="onConfirmCancelTask"
      @cancel="pendingCancelTask = null"
    />
  </div>
</template>

<script setup lang="ts">
import { Button, FormControl, LoadingIndicator, Select, TabButtons, Tooltip, toast } from 'frappe-ui';
import { computed, onUnmounted, ref, watch } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';
import ErrorNotice from '@frappe-local/renderer/components/ui/ErrorNotice.vue';
import ResourceListView from '@frappe-local/renderer/components/ui/ResourceListView.vue';
import TaskStatusBadge from '@frappe-local/renderer/components/ui/TaskStatusBadge.vue';
import TaskTimer from '@frappe-local/renderer/components/ui/TaskTimer.vue';
import { useAppCatalog } from '@frappe-local/renderer/composables/data';
import { useIpc } from '@frappe-local/renderer/composables/system';
import {
  countProgressTaskStatuses,
  filterProgressTasks,
  isProgressTaskActive,
  sortProgressTasksActiveFirst,
  type ProgressTaskResource,
  type ProgressTaskSummary,
} from '@frappe-local/renderer/controllers';
import { buildErrorRemediationNotice, formatStatus } from '@frappe-local/renderer/utils';
import type { TaskStatus } from '@frappe-local/shared/domain';

const props = withDefaults(defineProps<{
  tasks: ProgressTaskSummary[];
  loading?: boolean;
  error?: string | null;
  showResourceFilter?: boolean;
  defaultRecentOnly?: boolean;
  emptyDescription?: string;
  emptyStateClass?: string;
}>(), {
  loading: false,
  error: null,
  showResourceFilter: false,
  defaultRecentOnly: false,
  emptyDescription: 'Bench, app, and site tasks will appear here.',
  emptyStateClass: '',
});

const emit = defineEmits<{
  (e: 'select-task', taskId: string): void;
  (e: 'retry'): void;
}>();

const ipc = useIpc();
const { formatTaskTitle } = useAppCatalog();

const searchQueryModel = ref('');
const statusFilterModel = ref<TaskStatus | 'all'>('all');
const resourceFilterModel = ref<ProgressTaskResource | 'all'>('all');
const recentOnly = ref(props.defaultRecentOnly);
const pendingCancelTask = ref<ProgressTaskSummary | null>(null);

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

const statusCounts = computed(() => countProgressTaskStatuses(props.tasks, recentOnly.value));

const resetFilters = () => {
  statusFilterModel.value = 'all';
  resourceFilterModel.value = 'all';
  searchQueryModel.value = '';
  recentOnly.value = false;
};

const getStatusCount = (value: string | number): number => {
  const key = String(value) as keyof typeof statusCounts.value;
  return statusCounts.value[key] ?? 0;
};

const statusTabOptions = computed<Array<{ label: string; value: TaskStatus | 'all' }>>(() => {
  const options: Array<{ label: string; value: TaskStatus | 'all' }> = [
    { label: 'All', value: 'all' },
    { label: formatStatus('running', 'task'), value: 'running' },
    { label: formatStatus('queued', 'task'), value: 'queued' },
    { label: formatStatus('cancelling', 'task'), value: 'cancelling' },
    { label: formatStatus('failure', 'task'), value: 'failure' },
    { label: formatStatus('success', 'task'), value: 'success' },
    { label: formatStatus('cancelled', 'task'), value: 'cancelled' },
  ];
  return options.filter((option) => option.value === 'all' || getStatusCount(option.value) > 0 || statusFilterModel.value === option.value);
});

const activityRows = computed(() =>
  sortProgressTasksActiveFirst(
    filterProgressTasks({
      tasks: props.tasks,
      statusFilter: statusFilterModel.value,
      resourceFilter: props.showResourceFilter ? resourceFilterModel.value : 'all',
      recentOnly: recentOnly.value,
      searchQuery: searchQueryModel.value,
    })
  )
);

const nowMs = ref(Date.now());
let delayTimerId: ReturnType<typeof setInterval> | null = null;

const stopDelayTimer = () => {
  if (delayTimerId !== null) {
    clearInterval(delayTimerId);
    delayTimerId = null;
  }
};

const hasPendingCancellableDelay = computed(() =>
  activityRows.value.some((task) => {
    if (task.status !== 'running' || task.cancellable !== false || task.cancellableAfterMs == null) {
      return false;
    }
    if (!task.startedAt) return false;
    return nowMs.value - Date.parse(task.startedAt) < task.cancellableAfterMs;
  })
);

watch(
  hasPendingCancellableDelay,
  (waiting) => {
    stopDelayTimer();
    if (waiting) {
      nowMs.value = Date.now();
      delayTimerId = setInterval(() => {
        nowMs.value = Date.now();
      }, 1000);
    }
  },
  { immediate: true }
);

onUnmounted(stopDelayTimer);

const isTaskActive = (task: ProgressTaskSummary): boolean => isProgressTaskActive(task);

const canCancelTask = (task: ProgressTaskSummary): boolean => {
  if (task.status !== 'running' && task.status !== 'queued') return false;
  if (task.cancellable !== false) return true;
  if (task.status !== 'running' || task.cancellableAfterMs == null) return false;
  const elapsed = task.startedAt ? nowMs.value - Date.parse(task.startedAt) : 0;
  return elapsed >= task.cancellableAfterMs;
};

const hasCancellableTasks = computed(() => activityRows.value.some((row) => canCancelTask(row)));

const activityColumns = computed(() => {
  const columns: object[] = [
    { key: 'task', label: 'Activity', width: 'minmax(0, 1fr)' },
    { key: 'state', label: 'Status', width: '110px' },
    { key: 'timing', label: 'Time', width: '135px', align: 'right' },
  ];
  if (hasCancellableTasks.value) {
    columns.push({ key: 'actions', label: '', width: '44px', align: 'right' });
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
  emit('select-task', (row as ProgressTaskSummary).taskId);
};

const errorNotice = computed(() =>
  props.error ? buildErrorRemediationNotice('progress', props.error) : null
);
</script>
