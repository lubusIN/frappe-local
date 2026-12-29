import { watch } from 'vue';
import { getProgressTasks, handledFailureTaskIds } from './useProgressCenter';
import type { ResourceType } from './useResourceTaskState';
import type { ProgressTaskSummary } from '@frappe-local/renderer/controllers';

export class TaskFailedError extends Error {
  constructor(public task: ProgressTaskSummary) {
    super(`${task.taskName} failed`);
    this.name = 'TaskFailedError';
  }
}

export class TaskCancelledError extends Error {
  constructor(public task: ProgressTaskSummary) {
    super(`${task.taskName} cancelled`);
    this.name = 'TaskCancelledError';
  }
}

/**
 * Runs an action and returns a promise that resolves when a background task matching the criteria completes successfully,
 * or rejects if the task fails.
 *
 * @param action The async function that triggers the background task
 * @param resourceType The type of resource ('bench' or 'site')
 * @param resourceId The ID of the resource
 * @param taskNamePattern Optional regex to match a specific task by name
 */
export const runAndWaitForTask = async <T>(
  action: () => Promise<T>,
  resourceType: ResourceType,
  resourceId: string,
  taskNamePattern?: RegExp,
  options?: { startTime?: number }
): Promise<ProgressTaskSummary> => {
  const tasks = getProgressTasks();
  const startTime = options?.startTime ?? Date.now();
  const preExistingTaskIds = options?.startTime === undefined
    ? new Set(
        tasks.value
          .filter((t) => t.status === 'success' || t.status === 'failure' || t.status === 'cancelled')
          .map((t) => t.taskId)
      )
    : null;

  // Execute the action that triggers the task
  const started = await action();
  if (started === false || started === null) {
    throw new Error('The background operation could not be started.');
  }

  return new Promise((resolve, reject) => {
    // Helper to check if a task matches our criteria
    const matches = (t: ProgressTaskSummary) => {
      if (t.resource !== resourceType || t.resourceId !== resourceId) return false;
      if (taskNamePattern && !taskNamePattern.test(t.taskName)) return false;

      const taskCreatedAt = Date.parse(t.createdAt);
      // Require valid timestamp and allow a small grace period for clock skew between systems/IPC
      if (!Number.isFinite(taskCreatedAt) || taskCreatedAt < startTime - 1000) return false;

      if (started !== undefined && preExistingTaskIds?.has(t.taskId) && options?.startTime === undefined) {
        // Avoid resolving immediately with a previous finished task when retrying within 1s.
        return taskCreatedAt >= startTime;
      }

      return t.status === 'success' || t.status === 'failure' || t.status === 'cancelled';
    };

    const settle = (task: ProgressTaskSummary) => {
      if (task.status === 'success') {
        resolve(task);
      } else if (task.status === 'cancelled') {
        handledFailureTaskIds.add(`cancelled:${task.taskId}`);
        reject(new TaskCancelledError(task));
      } else {
        handledFailureTaskIds.add(task.taskId);
        reject(new TaskFailedError(task));
      }
    };

    const existing = tasks.value.find(matches);
    if (existing) {
      settle(existing);
      return;
    }

    // Otherwise, wait for a matching task to complete
    const stop = watch(
      () => tasks.value.map((t) => `${t.taskId}:${t.status}`),
      () => {
        const matching = tasks.value.find(matches);
        if (matching) {
          stop();
          settle(matching);
        }
      }
    );
  });
};
