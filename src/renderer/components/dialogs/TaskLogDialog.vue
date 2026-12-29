<template>
  <Dialog
    v-if="task"
    v-model="isOpen"
    size="5xl"
    position="top"
    padding-top="6vh"
    bare
  >
    <div class="flex flex-col text-left">
      <!-- Unified Top Header Bar -->
      <div class="flex items-center justify-between gap-3 border-b border-outline-gray-1 px-5 py-3.5">
        <div class="flex items-center min-w-0 gap-2">
          <Dialog.Title as-child>
            <h3 class="m-0 text-base-semibold leading-tight truncate text-ink-gray-9">
              {{ formatTaskTitle(task.taskName) }}
            </h3>
          </Dialog.Title>
          <TaskStatusBadge
            :status="task.status"
            :label="formattedStatus"
            size="md"
            match-border
          />
        </div>

        <Dialog.Close as-child>
          <Button
            variant="ghost"
            size="sm"
            icon="lucide-x"
            aria-label="Close"
          />
        </Dialog.Close>
      </div>

      <!-- Full-Bleed Two-Pane Split Body -->
      <div
        :class="showStepsSidebar
          ? 'grid h-[65vh] max-h-[640px] min-h-[300px] grid-cols-1 md:grid-cols-[290px_minmax(0,1fr)]'
          : 'flex flex-col'"
      >
        <!-- Left Pane: Steps & Issues -->
        <div
          v-if="showStepsSidebar"
          class="flex min-h-0 flex-col border-b border-outline-gray-1 md:border-b-0 md:border-r"
        >
          <div
            class="flex h-11 shrink-0 items-center gap-1 border-b border-outline-gray-1 bg-surface-gray-1/60 px-2"
            role="tablist"
            aria-label="Log panels"
          >
            <Button
              size="sm"
              :variant="leftTab === 'steps' ? 'subtle' : 'ghost'"
              icon-left="lucide-list-tree"
              role="tab"
              :aria-selected="leftTab === 'steps'"
              @click="leftTab = 'steps'"
            >
              Steps
              <span class="ml-1 tabular-nums text-[11px] text-ink-gray-5">{{ stepGroups.length }}</span>
            </Button>
            <Button
              size="sm"
              :variant="leftTab === 'issues' ? 'subtle' : 'ghost'"
              role="tab"
              :aria-selected="leftTab === 'issues'"
              @click="leftTab = 'issues'"
            >
              <template #prefix>
                <i
                  class="lucide-alert-circle size-3.5"
                  :class="issueEntries.length > 0 ? 'text-ink-red-5' : 'text-ink-gray-5'"
                  aria-hidden="true"
                />
              </template>
              Issues
              <Badge
                class="ml-1"
                size="sm"
                variant="subtle"
                :theme="issueEntries.length > 0 ? 'red' : 'gray'"
                :label="String(issueEntries.length)"
              />
            </Button>
          </div>

          <!-- Steps List -->
          <div
            v-if="leftTab === 'steps'"
            class="flex-1 min-h-0 overflow-y-auto py-1"
          >
            <button
              v-for="group in stepGroups"
              :key="group.id"
              type="button"
              class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
              :class="selectedStepId === group.id
                ? 'bg-surface-gray-1 font-medium text-ink-gray-9'
                : 'text-ink-gray-7 hover:bg-surface-gray-1/60'"
              @click="selectStep(group.id)"
            >
              <div class="flex min-w-0 items-center gap-2">
                <i
                  v-if="group.status === 'success'"
                  class="lucide-check-circle-2 size-3.5 shrink-0 text-ink-green-5"
                  aria-hidden="true"
                />
                <i
                  v-else-if="group.status === 'running'"
                  class="lucide-loader-circle size-3.5 shrink-0 animate-spin text-ink-blue-5"
                  aria-hidden="true"
                />
                <i
                  v-else-if="group.status === 'failure'"
                  class="lucide-x-circle size-3.5 shrink-0 text-ink-red-5"
                  aria-hidden="true"
                />
                <i
                  v-else
                  class="lucide-circle-dashed size-3.5 shrink-0 text-ink-gray-4"
                  aria-hidden="true"
                />
                <span class="sr-only">
                  {{
                    group.status === 'success'
                      ? 'Completed:'
                      : group.status === 'running'
                        ? 'Running:'
                        : group.status === 'failure'
                          ? 'Failed:'
                          : 'Pending:'
                  }}
                </span>
                <span class="truncate">{{ group.name }}</span>
              </div>
              <TaskTimer
                :start-time="group.startTime"
                :end-time="group.endTime"
                :running="group.status === 'running' && isBusy"
                :show-label="false"
                size-class="text-[11px]"
                :color-class="group.status === 'failure'
                  ? 'shrink-0 tabular-nums text-ink-red-5'
                  : 'shrink-0 tabular-nums text-ink-gray-5'"
              />
            </button>
          </div>

          <!-- Issues List -->
          <div
            v-else
            class="flex-1 min-h-0 overflow-y-auto py-1"
          >
            <div
              v-if="issueEntries.length === 0"
              class="flex h-full min-h-32 items-center justify-center px-4 text-center text-xs text-ink-gray-5"
            >
              No errors or warnings
            </div>
            <button
              v-for="issue in issueEntries"
              :key="issue.key"
              type="button"
              class="flex w-full flex-col gap-0.5 border-b border-outline-gray-1 px-3 py-2 text-left transition-colors last:border-b-0 hover:bg-surface-gray-1/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
              :class="selectedStepId === issue.stepId ? 'bg-surface-gray-1' : ''"
              @click="selectStep(issue.stepId)"
            >
              <div class="flex items-center gap-1.5">
                <span
                  class="size-1.5 shrink-0 rounded-full"
                  :class="issue.level === 'error' ? 'bg-surface-red-7' : 'bg-surface-amber-7'"
                  aria-hidden="true"
                />
                <span class="truncate text-[11px] font-medium text-ink-gray-6">{{ issue.stepName }}</span>
              </div>
              <span
                class="line-clamp-2 font-mono text-[11px] leading-snug"
                :class="issue.level === 'error' ? 'text-ink-red-7' : 'text-ink-amber-5'"
              >
                {{ issue.message }}
              </span>
            </button>
          </div>
        </div>

        <!-- Right Pane: Output -->
        <div class="flex min-h-0 min-w-0 flex-col">
          <div class="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-outline-gray-1 bg-surface-gray-1/60 px-4">
            <div class="flex min-w-0 items-center gap-2">
              <span class="truncate text-xs font-medium text-ink-gray-7">
                {{ outputHeaderTitle }}
              </span>
              <span class="shrink-0 text-xs text-ink-gray-4">·</span>
              <span class="shrink-0 text-xs tabular-nums text-ink-gray-5">
                {{ outputEntryCountLabel }}
              </span>
            </div>
            <div class="w-52 max-w-full shrink-0">
              <FormControl
                v-model="searchQuery"
                type="text"
                size="sm"
                placeholder="Search output…"
                variant="outline"
              >
                <template #prefix>
                  <span
                    class="lucide-search size-3.5 text-ink-gray-5"
                    aria-hidden="true"
                  />
                </template>
              </FormControl>
            </div>
          </div>

          <div
            ref="logsContainer"
            class="flex-1 min-h-0 overflow-auto bg-surface-base py-2 font-mono text-[11.5px] leading-[1.6] antialiased cursor-text select-text [-webkit-app-region:no-drag]"
            :class="showStepsSidebar ? '' : 'max-h-[60vh]'"
            tabindex="0"
            @mousedown.stop
          >
            <div
              v-if="visibleOutputLogs.length === 0"
              class="flex min-h-32 h-full items-center justify-center px-4 text-xs text-ink-gray-5 font-sans"
            >
              {{ searchQuery.trim() ? 'No log lines match your search.' : 'Waiting for log output…' }}
            </div>
            <template v-else-if="isSearching">
              <div
                v-for="group in searchResultGroups"
                :key="group.id"
                class="mb-2 last:mb-0"
              >
                <div class="px-4 py-1 font-sans text-[11px] font-medium text-ink-gray-5">
                  {{ group.name }}
                </div>
                <TaskLogLine
                  v-for="log in group.logs"
                  :key="`${group.id}-${log.lineNumber}`"
                  :log="log"
                />
              </div>
            </template>
            <template v-else>
              <TaskLogLine
                v-for="log in visibleOutputLogs"
                :key="`${selectedStep?.id ?? 'output'}-${log.lineNumber}`"
                :log="log"
              />
            </template>
          </div>
        </div>
      </div>

      <!-- Single Unified Footer Bar -->
      <div class="flex items-center justify-between gap-3 border-t border-outline-gray-1 bg-surface-gray-1/60 px-5 py-2.5">
        <div class="flex min-w-0 items-center gap-3">
          <Switch
            v-if="isBusy"
            v-model="autoScroll"
            label="Auto-scroll"
          />
          <TaskTimer
            v-if="displayedLogs.length > 0"
            :start-time="task.createdAt || displayedLogs[0]?.timestamp || 0"
            :end-time="isBusy ? undefined : (task.timestamp || displayedLogs[displayedLogs.length - 1]?.timestamp)"
            :running="isBusy"
            size-class="text-xs"
            color-class="tabular-nums text-ink-gray-5"
          />
          <span
            v-if="fullLogLoaded"
            class="text-xs text-ink-gray-4"
          >
            · Full log loaded
          </span>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <Button
            v-if="(task.status === 'running' || task.status === 'queued') && isCancellable"
            size="sm"
            variant="outline"
            theme="red"
            :loading="isCancelling"
            @click="showCancelConfirm = true"
          >
            Cancel Task
          </Button>
          <Button
            v-if="showLoadFullLogs"
            size="sm"
            variant="subtle"
            :loading="loadingFullLog"
            @click="onLoadFullLogs"
          >
            Load full logs
          </Button>
          <Button
            v-if="displayedLogs.length > 0"
            size="sm"
            variant="subtle"
            :icon-left="'lucide-copy'"
            @click="onCopyLogs"
          >
            {{ copyButtonLabel }}
          </Button>
        </div>
      </div>
    </div>
  </Dialog>

  <ConfirmationDialog
    :open="showCancelConfirm"
    title="Stop Task"
    message="Stopping this task forcefully may leave resources incomplete."
    cancel-label="Keep Running"
    confirm-label="Stop Task"
    @confirm="onCancelTask"
    @cancel="showCancelConfirm = false"
  />
</template>

<script setup lang="ts">
import TaskLogLine from '@frappe-local/renderer/components/task-logs/TaskLogLine.vue';
import { Badge, Button, Dialog, FormControl, Switch, toast } from 'frappe-ui';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import TaskStatusBadge from '@frappe-local/renderer/components/ui/TaskStatusBadge.vue';
import TaskTimer from '@frappe-local/renderer/components/ui/TaskTimer.vue';
import { computed, nextTick, onUnmounted, ref, watch } from 'vue';
import { canCancelProgressTask, MAX_LOGS_PER_TASK, type ProgressTaskSummary } from '@frappe-local/renderer/controllers';
import type { TaskLogLevel, TaskProgressEvent } from '@frappe-local/shared/domain';
import { formatStatus } from '@frappe-local/renderer/utils';
import { useIpc } from '@frappe-local/renderer/composables/system';
import { useAppCatalog } from '@frappe-local/renderer/composables/data';

const { formatTaskTitle } = useAppCatalog();

const props = defineProps<{
  task: ProgressTaskSummary | null;
}>();

const emit = defineEmits<{
  (event: 'close'): void;
}>();

const logsContainer = ref<HTMLElement | null>(null);
const copied = ref(false);
const fullLogText = ref<string | null>(null);
const loadingFullLog = ref(false);
const showCancelConfirm = ref(false);
const isCancelling = ref(false);
const searchQuery = ref('');
const leftTab = ref<'steps' | 'issues'>('steps');
const selectedStepId = ref<string | null>(null);
const userPickedStep = ref(false);
const initializedTask = ref<string | null>(null);

const FULL_LOG_LINE_PATTERN = /^\[([^\]]+)\] \[([A-Z]+)\] (?:\[([^|\]]*)\|([^|\]]*)\|([^\]]*)\] )?(.*)$/;
const ipc = useIpc();

type DisplayLog = {
  readonly message: string;
  readonly timestamp: string;
  readonly level: TaskLogLevel | null;
  readonly stepId: string | null;
  readonly stepName: string | null;
  readonly type?: TaskProgressEvent['type'];
};

type StepLogLine = {
  readonly lineNumber: number;
  readonly message: string;
  readonly timestamp: string;
  readonly logLevel: TaskLogLevel | null;
};

type StepGroup = {
  readonly id: string;
  readonly name: string;
  status: 'running' | 'success' | 'failure' | 'skipped';
  readonly startTime: string;
  endTime?: string;
  completionSummary?: string;
  logs: StepLogLine[];
};

const LOCAL_STORAGE_KEY = 'frappe-local:task-log-auto-scroll';
const savedAutoScroll = localStorage.getItem(LOCAL_STORAGE_KEY);
const autoScroll = ref(savedAutoScroll !== null ? savedAutoScroll === 'true' : true);

watch(autoScroll, (val) => {
  localStorage.setItem(LOCAL_STORAGE_KEY, String(val));
});

const isOpen = computed({
  get: () => Boolean(props.task),
  set: (value: boolean) => {
    if (!value) {
      emit('close');
    }
  },
});

const isBusy = computed(() =>
  props.task?.status === 'running'
  || props.task?.status === 'queued'
  || props.task?.status === 'cancelling'
);

const nowMs = ref(Date.now());
let timerId: ReturnType<typeof setInterval> | null = null;

const stopTickTimer = () => {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
};

watch(
  () => isOpen.value && isBusy.value,
  (active) => {
    stopTickTimer();
    if (active) {
      nowMs.value = Date.now();
      timerId = setInterval(() => {
        nowMs.value = Date.now();
      }, 1000);
    }
  },
  { immediate: true }
);

onUnmounted(stopTickTimer);

const isCancellable = computed(() => {
  if (!props.task) return false;
  return canCancelProgressTask(props.task, nowMs.value);
});

const fullLogLoaded = computed(() => fullLogText.value !== null);

const showLoadFullLogs = computed(() =>
  Boolean(props.task && !fullLogLoaded.value && props.task.logs.length >= MAX_LOGS_PER_TASK)
);

const isSearching = computed(() => searchQuery.value.trim().length > 0);

const copyButtonLabel = computed(() => {
  if (copied.value) return 'Copied!';
  return isSearching.value ? 'Copy all' : 'Copy';
});

const parseFullLogLine = (line: string): DisplayLog => {
  const fallbackTimestamp = props.task?.timestamp ?? new Date().toISOString();
  const match = FULL_LOG_LINE_PATTERN.exec(line);

  if (!match) {
    return {
      message: line,
      timestamp: fallbackTimestamp,
      level: null,
      stepId: null,
      stepName: null,
    };
  }

  const parsedLevel = match[2]?.toLowerCase();
  const level: TaskLogLevel | null =
    parsedLevel === 'info' || parsedLevel === 'warning' || parsedLevel === 'error'
      ? parsedLevel
      : null;
  const parsedTimestamp = match[1];
  const timestamp =
    parsedTimestamp && !Number.isNaN(Date.parse(parsedTimestamp))
      ? parsedTimestamp
      : fallbackTimestamp;

  return {
    message: match[6] || '',
    timestamp,
    level,
    type: (match[3] as TaskProgressEvent['type']) || undefined,
    stepId: match[4] || null,
    stepName: match[5] || null,
  };
};

const fullLogLines = computed(() => {
  if (fullLogText.value === null) return [];
  return fullLogText.value
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map(parseFullLogLine);
});

const displayedLogs = computed(() => {
  const raw = fullLogLoaded.value ? fullLogLines.value : props.task?.logs ?? [];
  return raw.map((log) => ({
    ...log,
    message: formatTaskTitle(log.message),
  }));
});

const stepGroups = computed(() => {
  const logs = displayedLogs.value;
  if (!logs.length) return [];

  const groups: StepGroup[] = [];
  let currentGroup: StepGroup | null = null;
  let lineNumber = 1;

  for (const log of logs) {
    const targetStepId = log.stepId || (log.type === 'task.queued' || log.type === 'task.started' ? 'init' : 'general');
    const targetStepName = log.stepName || (targetStepId === 'init' ? 'Setup' : formatTaskTitle(props.task?.taskName || 'Execution Output'));

    if (!currentGroup || (log.stepId && currentGroup.id !== log.stepId) || (log.type === 'task.step.started' && currentGroup.id !== log.stepId)) {
      let existing = groups.find((g) => g.id === targetStepId);
      if (!existing) {
        existing = {
          id: targetStepId,
          name: targetStepName,
          status: 'running',
          startTime: log.timestamp,
          logs: [],
        };
        groups.push(existing);
      }
      currentGroup = existing;
      lineNumber = currentGroup.logs.length + 1;
    }

    const isBoilerplateStart = log.type === 'task.step.started' && log.message === `${log.stepName} started.`;
    const isBoilerplateComplete = log.type === 'task.step.completed' && log.message === `${log.stepName} completed.`;

    if (log.type === 'task.step.completed') {
      currentGroup.endTime = log.timestamp;
      const summaryText = log.message.endsWith(' completed.')
        ? log.message.slice(0, -11)
        : log.message;
      if (summaryText && summaryText !== currentGroup.name) {
        currentGroup.completionSummary = summaryText;
      }
    }

    if (!isBoilerplateStart && !isBoilerplateComplete) {
      currentGroup.logs.push({
        lineNumber: lineNumber++,
        message: log.message,
        timestamp: log.timestamp,
        logLevel: log.level ?? null,
      });
      currentGroup.endTime = log.timestamp;
    }
  }

  const isTaskRunning = isBusy.value;
  const isTaskFailed = props.task?.status === 'failure';

  return groups.map((g, index) => {
    const isLast = index === groups.length - 1;
    const hasError = g.logs.some((l) => l.logLevel === 'error');

    let status: StepGroup['status'] = 'success';
    if (hasError || (isLast && isTaskFailed)) {
      status = 'failure';
    } else if (isLast && isTaskRunning) {
      status = 'running';
    }

    const logs = g.logs.length > 0 ? g.logs : [
      {
        lineNumber: 1,
        message: g.completionSummary || (status === 'success' ? `${g.name} completed.` : status === 'running' ? `Running ${g.name}...` : `${g.name} failed.`),
        timestamp: g.endTime || g.startTime,
        logLevel: status === 'failure' ? ('error' as const) : null,
      }
    ];

    return {
      ...g,
      status,
      logs,
    };
  });
});

const issueEntries = computed(() => {
  const entries: Array<{
    key: string;
    stepId: string;
    stepName: string;
    level: 'error' | 'warning';
    message: string;
  }> = [];

  for (const group of stepGroups.value) {
    for (const log of group.logs) {
      if (log.logLevel === 'error' || log.logLevel === 'warning') {
        entries.push({
          key: `${group.id}-${log.lineNumber}`,
          stepId: group.id,
          stepName: group.name,
          level: log.logLevel,
          message: log.message,
        });
      }
    }
  }

  return entries;
});

const showStepsSidebar = computed(() =>
  stepGroups.value.length > 1 || issueEntries.value.length > 0
);

const selectedStep = computed(() =>
  stepGroups.value.find((group) => group.id === selectedStepId.value)
  ?? stepGroups.value[stepGroups.value.length - 1]
  ?? null
);

const searchResultGroups = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return [];
  return stepGroups.value
    .map((group) => ({
      id: group.id,
      name: group.name,
      logs: group.logs.filter((log) => log.message.toLowerCase().includes(q)),
    }))
    .filter((group) => group.logs.length > 0);
});

const visibleOutputLogs = computed<StepLogLine[]>(() => {
  if (isSearching.value) {
    return searchResultGroups.value.flatMap((group) => group.logs);
  }
  return selectedStep.value?.logs ?? [];
});

const outputHeaderTitle = computed(() => {
  if (isSearching.value) return 'Search results';
  if (!showStepsSidebar.value) return 'Output';
  return selectedStep.value?.name || 'Output';
});

const outputEntryCountLabel = computed(() => {
  const count = visibleOutputLogs.value.length;
  const suffix = count === 1 ? 'entry' : 'entries';
  return `${count} ${suffix}`;
});

const pickDefaultStepId = (groups: readonly StepGroup[]): string | null => {
  if (groups.length === 0) return null;
  if (isBusy.value) return groups[groups.length - 1]?.id ?? null;
  const firstFailed = groups.find((group) => group.status === 'failure');
  if (firstFailed) return firstFailed.id;
  return groups[groups.length - 1]?.id ?? null;
};

watch(
  () => [props.task?.taskId, stepGroups.value.length] as const,
  ([currentTaskId]) => {
    if (!currentTaskId) return;
    if (initializedTask.value !== currentTaskId) {
      initializedTask.value = currentTaskId;
      userPickedStep.value = false;
      leftTab.value = 'steps';
      selectedStepId.value = pickDefaultStepId(stepGroups.value);
      return;
    }

    if (!userPickedStep.value && isBusy.value) {
      selectedStepId.value = stepGroups.value[stepGroups.value.length - 1]?.id ?? null;
    } else if (selectedStepId.value && !stepGroups.value.some((group) => group.id === selectedStepId.value)) {
      selectedStepId.value = pickDefaultStepId(stepGroups.value);
    }
  },
  { immediate: true }
);

const selectStep = (stepId: string) => {
  userPickedStep.value = true;
  selectedStepId.value = stepId;
  searchQuery.value = '';
  nextTick(() => {
    if (logsContainer.value) {
      logsContainer.value.scrollTop = 0;
    }
  });
};

const formattedStatus = computed(() => {
  if (!props.task) return '';

  if (props.task.status === 'queued') return 'Queued';
  if (props.task.status === 'cancelling') return 'Cancelling...';

  if (isBusy.value) {
    const name = String(props.task.taskName ?? '').toLowerCase();
    const verb = name.split(' ')[0];

    switch (verb) {
      case 'create': return 'Creating';
      case 'stop': return 'Stopping';
      case 'start': return 'Starting';
      case 'restart': return 'Restarting';
      case 'delete': return 'Deleting';
      case 'clean': return 'Cleaning';
      case 'install': return 'Installing';
      case 'uninstall': return 'Uninstalling';
      case 'get': return 'Getting app';
      case 'remove': return 'Removing app';
      default:
        return 'Processing';
    }
  }

  if (props.task.status === 'success') return 'Success';
  if (props.task.status === 'failure') {
    const message = String(props.task.message ?? '').toLowerCase();
    if (message.includes('cancelled')) return 'Cancelled';
    if (message.includes('timed out')) return 'Timed out';
    return 'Failed';
  }

  return formatStatus(props.task.status || 'Unknown', 'task');
});

const formatTime = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString(undefined, {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

const formatLevel = (level: TaskProgressEvent['logLevel']) => {
  if (level === 'error') return 'ERROR';
  if (level === 'warning') return 'WARN';
  if (level === 'info') return 'INFO';
  return 'EVENT';
};

const scrollToBottom = () => {
  if (logsContainer.value) {
    logsContainer.value.scrollTop = logsContainer.value.scrollHeight;
  }
};

watch(
  () => [selectedStep.value?.id ?? null, displayedLogs.value.length] as const,
  async ([nextStepId, nextLen], [prevStepId, prevLen]) => {
    if (!isBusy.value || !autoScroll.value) return;
    if (nextStepId !== prevStepId || nextLen <= prevLen) return;
    if (selectedStep.value && selectedStep.value.status !== 'running') return;
    await nextTick();
    scrollToBottom();
  }
);

watch(
  () => props.task?.taskId,
  () => {
    fullLogText.value = null;
    copied.value = false;
    searchQuery.value = '';
  }
);

const onLoadFullLogs = async () => {
  if (!props.task || loadingFullLog.value) return;

  loadingFullLog.value = true;
  try {
    const content = await ipc.readTaskLog(props.task.taskId);
    if (!content.trim()) {
      toast.warning('Full log file is not available yet');
      return;
    }
    fullLogText.value = content;
    await nextTick();
    scrollToBottom();
  } catch {
    toast.error('Failed to load full logs');
  } finally {
    loadingFullLog.value = false;
  }
};

let copyResetTimer: ReturnType<typeof setTimeout> | null = null;
const clearCopyResetTimer = () => {
  if (copyResetTimer) {
    clearTimeout(copyResetTimer);
    copyResetTimer = null;
  }
};
onUnmounted(clearCopyResetTimer);

const onCopyLogs = async () => {
  if (displayedLogs.value.length === 0 || copied.value) return;

  const text = fullLogText.value
    ?? stepGroups.value
      .map((g) => {
        const header = `=== ${g.name} (${g.status.toUpperCase()}) ===`;
        const lines = g.logs.map((log) => `${log.lineNumber}\t[${formatTime(log.timestamp)}] [${formatLevel(log.logLevel)}] ${log.message}`).join('\n');
        return `${header}\n${lines}`;
      })
      .join('\n\n');

  try {
    await navigator.clipboard.writeText(text);
    copied.value = true;
    toast.success('Logs copied to clipboard');
    clearCopyResetTimer();
    copyResetTimer = setTimeout(() => {
      copied.value = false;
      copyResetTimer = null;
    }, 2000);
  } catch {
    toast.error('Failed to copy logs');
  }
};

const onCancelTask = async () => {
  if (!props.task) return;
  showCancelConfirm.value = false;
  isCancelling.value = true;
  try {
    const cancelled = await ipc.cancelTask(props.task.taskId);
    if (!cancelled) {
      toast.error('Could not cancel task');
    }
  } catch (error) {
    toast.error('Failed to cancel task: ' + (error instanceof Error ? error.message : String(error)));
  } finally {
    isCancelling.value = false;
  }
};
</script>
