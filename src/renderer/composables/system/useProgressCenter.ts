import { computed, onMounted, onUnmounted, reactive, ref, toRef, toRefs, watch } from 'vue';
import { createDefaultProgressCenterState, createProgressCenterController, filterProgressTasks, isProgressTaskActive, reconcileSavedProgressTasks, sortProgressTasksActiveFirst, type ProgressTaskSummary } from '@frappe-local/renderer/controllers';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';

export const ACTIVITIES_STORAGE_KEY = 'frappe-local:activities';
export const ACKNOWLEDGED_TASKS_KEY = 'frappe-local:acknowledged-tasks';

const MAX_PERSISTED_LOGS_PER_TASK = 200;
const PERSIST_DEBOUNCE_MS = 500;

const isValidSavedTask = (item: unknown): item is ProgressTaskSummary =>
  Boolean(
    item &&
    typeof item === 'object' &&
    typeof (item as ProgressTaskSummary).taskId === 'string' &&
    typeof (item as ProgressTaskSummary).timestamp === 'string'
  );

const loadSavedTasks = () => {
  try {
    const saved = localStorage.getItem(ACTIVITIES_STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return reconcileSavedProgressTasks(parsed.filter(isValidSavedTask));
      }
    }
  } catch (err) {
    console.error('Failed to parse saved activities:', err);
  }
  return [];
};

// Global singleton state to avoid multiple IPC subscriptions
const initialState = createDefaultProgressCenterState();
initialState.tasks = loadSavedTasks();
const globalState = reactive(initialState);

let persistTasksTimer: ReturnType<typeof setTimeout> | null = null;
const flushSavedTasks = () => {
  if (persistTasksTimer) {
    clearTimeout(persistTasksTimer);
    persistTasksTimer = null;
  }
  try {
    const compactTasks = globalState.tasks.map((task) =>
      task.logs.length > MAX_PERSISTED_LOGS_PER_TASK
        ? { ...task, logs: task.logs.slice(-MAX_PERSISTED_LOGS_PER_TASK) }
        : task
    );
    localStorage.setItem(ACTIVITIES_STORAGE_KEY, JSON.stringify(compactTasks));
  } catch (err) {
    console.error('Failed to save activities:', err);
  }
};

watch(() => globalState.tasks, () => {
  if (persistTasksTimer) return;
  persistTasksTimer = setTimeout(flushSavedTasks, PERSIST_DEBOUNCE_MS);
}, { deep: true });

const loadAcknowledgedTasks = () => {
  try {
    const saved = localStorage.getItem(ACKNOWLEDGED_TASKS_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        return new Set<string>(parsed);
      }
    }
  } catch (err) {
    console.error('Failed to parse acknowledged tasks:', err);
  }
  return new Set<string>();
};

const acknowledgedTasks = reactive(loadAcknowledgedTasks());

watch(acknowledgedTasks, (tasks) => {
  try {
    localStorage.setItem(ACKNOWLEDGED_TASKS_KEY, JSON.stringify(Array.from(tasks)));
  } catch (err) {
    console.error('Failed to save acknowledged tasks:', err);
  }
}, { deep: true });
export const handledFailureTaskIds = new Set<string>([
  ...initialState.tasks
    .filter((task) => task.type === 'task.failed')
    .map((task) => task.taskId),
  ...initialState.tasks
    .filter((task) => task.type === 'task.cancelled' || (task.type === 'task.failed' && task.errorCode === 'cancelled'))
    .map((task) => `cancelled:${task.taskId}`)
]);

export const handledSuccessTaskIds = new Set<string>([
  ...initialState.tasks
    .filter((task) => task.status === 'success' || task.type === 'task.completed')
    .map((task) => task.taskId)
]);

let globalController: ReturnType<typeof createProgressCenterController> | null = null;
let connectionCount = 0;

const activeLogTaskId = ref<string | null>(null);

// Task waiters also run from event handlers, outside component setup.
export const getProgressTasks = () => toRef(globalState, 'tasks');

export const useProgressCenter = () => {
  if (!globalController) {
    globalController = createProgressCenterController(useIpc(), globalState);
  }

  onMounted(() => {
    connectionCount++;
    if (connectionCount === 1) {
      void globalController?.connect();
    }
  });

  onUnmounted(() => {
    connectionCount = Math.max(0, connectionCount - 1);
    if (connectionCount === 0) {
      flushSavedTasks();
      void globalController?.disconnect().catch((err) => {
        console.error('Failed to disconnect progress center:', err);
      });
    }
  });

  const filteredTasks = computed(() =>
    sortProgressTasksActiveFirst(filterProgressTasks(globalState))
  );

  const reconnect = async (): Promise<void> => {
    await globalController?.disconnect();
    await globalController?.connect();
  };

  const clearTasks = () => {
    if (persistTasksTimer) {
      clearTimeout(persistTasksTimer);
      persistTasksTimer = null;
    }
    globalState.tasks = [];
    acknowledgedTasks.clear();
    handledSuccessTaskIds.clear();
    handledFailureTaskIds.clear();
    localStorage.removeItem(ACTIVITIES_STORAGE_KEY);
    localStorage.removeItem(ACKNOWLEDGED_TASKS_KEY);
  };

  const clearCompletedTasks = () => {
    const remaining = globalState.tasks.filter((task) => isProgressTaskActive(task));
    const remainingIds = new Set(remaining.map((task) => task.taskId));
    globalState.tasks = remaining;
    for (const id of Array.from(acknowledgedTasks)) {
      if (!remainingIds.has(id)) acknowledgedTasks.delete(id);
    }
    for (const id of Array.from(handledSuccessTaskIds)) {
      if (!remainingIds.has(id)) handledSuccessTaskIds.delete(id);
    }
    for (const id of Array.from(handledFailureTaskIds)) {
      const normalizedId = id.startsWith('cancelled:') ? id.slice('cancelled:'.length) : id;
      if (!remainingIds.has(normalizedId)) handledFailureTaskIds.delete(id);
    }
  };

  return {
    ...toRefs(globalState),
    filteredTasks,
    reconnect,
    acknowledgedTasks,
    clearTasks,
    clearCompletedTasks,
    activeLogTaskId,
  };
};
