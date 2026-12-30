import type { RendererBridge } from '@frappe-local/shared/core';
import type { TaskProgressEvent, TaskStatus } from '@frappe-local/shared/domain';

export type ProgressTaskResource = 'bench' | 'site' | 'runtime' | 'system';

export type ProgressTaskSummary = {
  readonly taskId: string;
  readonly taskName: string;
  readonly status: TaskStatus;
  readonly type: TaskProgressEvent['type'];
  readonly message: string;
  readonly logs: Array<{
    message: string;
    timestamp: string;
    level: TaskProgressEvent['logLevel'];
    stepId?: string | null;
    stepName?: string | null;
    type?: TaskProgressEvent['type'];
  }>;
  readonly stepName: string | null;
  readonly createdAt: string;
  readonly startedAt?: string | null;
  readonly timestamp: string;
  readonly errorCode: string | null;
  readonly resource: ProgressTaskResource;
  readonly resourceId: string | null;
  readonly cancellable?: boolean;
  readonly cancellableAfterMs?: number;
};

export type ProgressCenterState = {
  tasks: ProgressTaskSummary[];
  loading: boolean;
  error: string | null;
  statusFilter: TaskStatus | 'all';
  resourceFilter: ProgressTaskResource | 'all';
  recentOnly: boolean;
  searchQuery: string;
};

export type ProgressCenterBridge = Pick<
  RendererBridge,
  'subscribeTaskRunnerEvents' | 'unsubscribeTaskRunnerEvents' | 'onTaskRunnerProgress'
>;

const MAX_TASKS = 120;
export const MAX_LOGS_PER_TASK = 800;
const RECENT_WINDOW_MS = 1000 * 60 * 60 * 24;

export const createDefaultProgressCenterState = (): ProgressCenterState => ({
  tasks: [],
  loading: false,
  error: null,
  statusFilter: 'all',
  resourceFilter: 'all',
  recentOnly: true,
  searchQuery: '',
});

export const reconcileSavedProgressTasks = (tasks: readonly ProgressTaskSummary[]): ProgressTaskSummary[] =>
  tasks.map((task) => {
    const createdAt = ('createdAt' in task && typeof (task as Record<string, unknown>).createdAt === 'string' ? (task as Record<string, unknown>).createdAt as string : task.timestamp);
    const logs = Array.isArray(task.logs) ? task.logs.slice(-MAX_LOGS_PER_TASK) : [];
    if (task.status === 'cancelling') {
      return {
        ...task,
        createdAt,
        status: 'cancelled' as const,
        type: 'task.cancelled' as const,
        message: 'Task was cancelled.',
        logs,
        errorCode: 'cancelled',
        cancellable: task.cancellable,
        cancellableAfterMs: task.cancellableAfterMs,
      };
    }

    if (task.status !== 'queued' && task.status !== 'running') {
      return {
        ...task,
        createdAt,
        logs,
        cancellable: task.cancellable,
        cancellableAfterMs: task.cancellableAfterMs,
      };
    }

    return {
      ...task,
      createdAt,
      status: 'failure' as const,
      type: 'task.failed' as const,
      message: 'Task was interrupted when the app closed.',
      logs: [
        ...logs,
        {
          message: 'Task was interrupted when the app closed.',
          timestamp: new Date().toISOString(),
          level: 'warning' as const,
          stepId: null,
          stepName: null,
          type: 'task.failed' as const,
        },
      ].slice(-MAX_LOGS_PER_TASK),
      errorCode: 'task-interrupted',
      cancellable: task.cancellable,
      cancellableAfterMs: task.cancellableAfterMs,
    };
  });

export const detectProgressTaskResource = (taskName: string): ProgressTaskResource => {
  const normalized = taskName.trim().toLowerCase();

  if (normalized.includes('bench')) {
    return 'bench';
  }

  if (normalized.includes('site')) {
    return 'site';
  }

  if (normalized.includes('runtime') || normalized.includes('dependency')) {
    return 'runtime';
  }

  return 'system';
};

const parseTimestampMs = (value: string): number => {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const upsertProgressTask = (
  tasks: ProgressTaskSummary[],
  event: TaskProgressEvent
): ProgressTaskSummary[] => {
  const payloadResource = event.resource?.type;

  const existing = tasks.find((item) => item.taskId === event.taskId);
  const newLogEntry = {
    message: event.message,
    timestamp: event.timestamp,
    level: event.logLevel,
    stepId: event.stepId ?? null,
    stepName: event.stepName ?? null,
    type: event.type,
  };
  const logs = existing ? [...existing.logs, newLogEntry] : [newLogEntry];

  const next: ProgressTaskSummary = {
    taskId: event.taskId,
    taskName: event.taskName,
    status: event.status,
    type: event.type,
    message: event.message,
    logs: logs.slice(-MAX_LOGS_PER_TASK),
    stepName: event.stepName,
    createdAt: existing?.createdAt ?? event.timestamp,
    startedAt: existing?.startedAt ?? (event.status === 'running' ? event.timestamp : null),
    timestamp: event.timestamp,
    errorCode: event.errorCode ?? existing?.errorCode ?? null,
    resource: payloadResource ?? existing?.resource ?? detectProgressTaskResource(event.taskName),
    resourceId: event.resource?.id ?? existing?.resourceId ?? null,
    cancellable: event.cancellable ?? existing?.cancellable,
    cancellableAfterMs: event.cancellableAfterMs ?? existing?.cancellableAfterMs,
  };

  const withoutCurrent = tasks.filter((item) => item.taskId !== event.taskId);
  const sorted = [next, ...withoutCurrent].sort(
    (left, right) => parseTimestampMs(right.timestamp) - parseTimestampMs(left.timestamp)
  );
  return sorted.slice(0, MAX_TASKS);
};

export const isProgressTaskActive = (task: Pick<ProgressTaskSummary, 'status'>): boolean =>
  task.status === 'running' || task.status === 'queued' || task.status === 'cancelling';

export const filterProgressTasks = (
  state: Pick<ProgressCenterState, 'tasks' | 'statusFilter' | 'resourceFilter' | 'recentOnly'> & {
    searchQuery?: string;
  },
  now = Date.now()
): ProgressTaskSummary[] => {
  const query = (state.searchQuery ?? '').trim().toLowerCase();

  return state.tasks.filter((task) => {
    if (state.statusFilter !== 'all' && task.status !== state.statusFilter) {
      return false;
    }

    if (state.resourceFilter !== 'all' && task.resource !== state.resourceFilter) {
      return false;
    }

    if (state.recentOnly && now - parseTimestampMs(task.timestamp) > RECENT_WINDOW_MS) {
      return false;
    }

    if (query) {
      const haystack = [
        task.taskName,
        task.resource,
        task.resourceId ?? '',
        task.stepName ?? '',
        task.message ?? '',
        task.errorCode ?? '',
      ]
        .join(' ')
        .toLowerCase();

      if (!haystack.includes(query)) {
        return false;
      }
    }

    return true;
  });
};

export const countProgressTaskStatuses = (
  tasks: readonly ProgressTaskSummary[],
  recentOnly = false,
  now = Date.now()
) => {
  const scoped = recentOnly
    ? tasks.filter((task) => now - parseTimestampMs(task.timestamp) <= RECENT_WINDOW_MS)
    : tasks;

  const counts = {
    all: scoped.length,
    active: 0,
    queued: 0,
    running: 0,
    cancelling: 0,
    success: 0,
    cancelled: 0,
    failure: 0,
  };

  for (const task of scoped) {
    if (task.status === 'queued') counts.queued++;
    else if (task.status === 'running') counts.running++;
    else if (task.status === 'cancelling') counts.cancelling++;
    else if (task.status === 'success') counts.success++;
    else if (task.status === 'cancelled') counts.cancelled++;
    else if (task.status === 'failure') counts.failure++;

    if (isProgressTaskActive(task)) {
      counts.active++;
    }
  }

  return counts;
};

export const sortProgressTasksActiveFirst = (
  tasks: readonly ProgressTaskSummary[]
): ProgressTaskSummary[] =>
  [...tasks].sort((left, right) => {
    const leftActive = isProgressTaskActive(left) ? 1 : 0;
    const rightActive = isProgressTaskActive(right) ? 1 : 0;
    if (leftActive !== rightActive) {
      return rightActive - leftActive;
    }
    return parseTimestampMs(right.timestamp) - parseTimestampMs(left.timestamp);
  });

export const findUnhandledFailedTask = (
  tasks: readonly ProgressTaskSummary[],
  handledTaskIds: ReadonlySet<string>
): ProgressTaskSummary | null => {
  return tasks.find((task) =>
    task.type === 'task.failed'
    && task.errorCode !== 'cancelled'
    && !handledTaskIds.has(task.taskId)
  ) ?? null;
};

export const findUnhandledCancelledTask = (
  tasks: readonly ProgressTaskSummary[],
  handledTaskIds: ReadonlySet<string>
): ProgressTaskSummary | null => {
  return tasks.find((task) =>
    (task.type === 'task.cancelled' || (task.type === 'task.failed' && task.errorCode === 'cancelled'))
    && !handledTaskIds.has(`cancelled:${task.taskId}`)
  ) ?? null;
};

export const findUnhandledSuccessfulTasks = (
  tasks: readonly ProgressTaskSummary[],
  handledTaskIds: ReadonlySet<string>
): ProgressTaskSummary[] => {
  return tasks.filter((task) =>
    (task.status === 'success' || task.type === 'task.completed')
    && !handledTaskIds.has(task.taskId)
  );
};

export const canCancelProgressTask = (
  task: Pick<ProgressTaskSummary, 'status' | 'cancellable' | 'cancellableAfterMs' | 'startedAt' | 'createdAt'>,
  nowMs = Date.now()
): boolean => {
  if (task.status !== 'running' && task.status !== 'queued') return false;
  if (task.cancellable !== false) return true;
  if (task.cancellableAfterMs == null) return false;
  if (task.status !== 'running') return false;

  const baseline = task.startedAt ? parseTimestampMs(task.startedAt) : 0;
  if (!baseline) return false;
  return nowMs - baseline >= task.cancellableAfterMs;
};

export const createProgressCenterController = (
  ipc: ProgressCenterBridge,
  state: ProgressCenterState = createDefaultProgressCenterState()
) => {
  let disposeListener: (() => void) | null = null;
  let lifecycleQueue: Promise<void> = Promise.resolve();

  const enqueue = (operation: () => Promise<void>): Promise<void> => {
    const next = lifecycleQueue.then(operation, operation);
    lifecycleQueue = next.catch(() => {});
    return next;
  };

  const connect = (): Promise<void> =>
    enqueue(async () => {
      if (disposeListener) return;

      state.loading = true;
      state.error = null;

      try {
        disposeListener = ipc.onTaskRunnerProgress((event) => {
          state.tasks = upsertProgressTask(state.tasks, event);
        });
        await ipc.subscribeTaskRunnerEvents();
      } catch (error) {
        disposeListener?.();
        disposeListener = null;
        state.error = error instanceof Error ? error.message : String(error);
      } finally {
        state.loading = false;
      }
    });

  const disconnect = (): Promise<void> =>
    enqueue(async () => {
      if (!disposeListener) {
        try {
          await ipc.unsubscribeTaskRunnerEvents();
        } catch {
          // Best-effort unsubscribe
        }
        return;
      }
      disposeListener();
      disposeListener = null;
      try {
        await ipc.unsubscribeTaskRunnerEvents();
      } catch {
        // Best-effort unsubscribe
      }
    });

  return {
    state,
    connect,
    disconnect,
  };
};
