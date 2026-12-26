import { describe, expect, it } from 'vitest';
import {
  countProgressTaskStatuses,
  createDefaultProgressCenterState,
  detectProgressTaskResource,
  filterProgressTasks,
  findUnhandledFailedTask,
  findUnhandledSuccessfulTasks,
  MAX_LOGS_PER_TASK,
  reconcileSavedProgressTasks,
  sortProgressTasksActiveFirst,
  upsertProgressTask,
} from '../../../src/renderer/controllers/progress';
import type { ProgressTaskSummary } from '../../../src/renderer/controllers/progress';
import type { TaskProgressEvent } from '../../../src/shared/domain/task-runner';

const makeEvent = (overrides: Partial<TaskProgressEvent> = {}): TaskProgressEvent => ({
  taskId: overrides.taskId ?? 'task-1',
  taskName: overrides.taskName ?? 'Create bench demo',
  resource: overrides.resource,
  type: overrides.type ?? 'task.started',
  status: overrides.status ?? 'running',
  stepId: overrides.stepId ?? null,
  stepName: overrides.stepName ?? null,
  message: overrides.message ?? 'Started',
  timestamp: overrides.timestamp ?? new Date('2026-04-19T08:00:00.000Z').toISOString(),
  logLevel: overrides.logLevel ?? null,
  errorCode: overrides.errorCode ?? null,
});

describe('progress', () => {
  it('detects task resource from task name', () => {
    expect(detectProgressTaskResource('Create bench alpha')).toBe('bench');
    expect(detectProgressTaskResource('Start site demo')).toBe('site');
    expect(detectProgressTaskResource('Background package artifact')).toBe('system');
    expect(detectProgressTaskResource('Repair runtime dependencies')).toBe('runtime');
    expect(detectProgressTaskResource('Background refresh')).toBe('system');
  });

  it('upserts task summaries by task id', () => {
    const first = makeEvent();
    const next = makeEvent({
      status: 'success',
      type: 'task.completed',
      message: 'Completed',
      timestamp: new Date('2026-04-19T08:10:00.000Z').toISOString(),
    });

    const afterFirst = upsertProgressTask([], first);
    const afterSecond = upsertProgressTask(afterFirst, next);

    expect(afterSecond).toHaveLength(1);
    expect(afterSecond[0]?.status).toBe('success');
    expect(afterSecond[0]?.message).toBe('Completed');
    expect(afterSecond[0]?.errorCode).toBeNull();
    expect(afterSecond[0]?.resourceId).toBeNull();
  });

  it('prefers payload resource metadata for exact targeting', () => {
    const event = makeEvent({
      taskName: 'Background operation',
      resource: {
        type: 'site',
        id: 'site-007',
      },
    });

    const tasks = upsertProgressTask([], event);
    expect(tasks[0]?.resource).toBe('site');
    expect(tasks[0]?.resourceId).toBe('site-007');
  });

  it('preserves task failure codes for global failure handling', () => {
    const tasks = upsertProgressTask([], makeEvent({
      status: 'failure',
      type: 'task.failed',
      errorCode: 'task-failed',
    }));

    expect(tasks[0]?.errorCode).toBe('task-failed');
  });

  it('keeps only the latest log entries for long-running tasks', () => {
    let tasks: ProgressTaskSummary[] = [];

    for (let index = 0; index < MAX_LOGS_PER_TASK + 25; index++) {
      tasks = upsertProgressTask(tasks, makeEvent({
        message: `line ${index}`,
        timestamp: new Date(Date.UTC(2026, 3, 19, 8, 0, index)).toISOString(),
        logLevel: 'info',
      }));
    }

    expect(tasks[0]?.logs).toHaveLength(MAX_LOGS_PER_TASK);
    expect(tasks[0]?.logs[0]?.message).toBe('line 25');
    expect(tasks[0]?.logs.at(-1)?.message).toBe(`line ${MAX_LOGS_PER_TASK + 24}`);
  });

  it('marks saved active tasks as interrupted on startup', () => {
    const saved = upsertProgressTask([], makeEvent({
      taskId: 'stale-migrate',
      taskName: 'Install app hrms on frappe.localhost',
      status: 'running',
      type: 'task.log',
      message: 'Running migrate for frappe.localhost',
      stepName: 'Running migrate for frappe.localhost',
      logLevel: 'info',
    }));

    const reconciled = reconcileSavedProgressTasks(saved);

    expect(reconciled[0]?.status).toBe('failure');
    expect(reconciled[0]?.type).toBe('task.failed');
    expect(reconciled[0]?.message).toBe('Task was interrupted when the app closed.');
    expect(reconciled[0]?.errorCode).toBe('task-interrupted');
    expect(reconciled[0]?.logs.at(-1)?.level).toBe('warning');
  });

  it('selects only unhandled non-cancelled failures when logs are closed', () => {
    const failed = upsertProgressTask([], makeEvent({
      taskId: 'failed',
      status: 'failure',
      type: 'task.failed',
      errorCode: 'task-failed',
    }))[0]!;
    const cancelled = upsertProgressTask([], makeEvent({
      taskId: 'cancelled',
      status: 'failure',
      type: 'task.failed',
      errorCode: 'cancelled',
    }))[0]!;

    expect(findUnhandledFailedTask([cancelled, failed], new Set())).toBe(failed);
    expect(findUnhandledFailedTask([failed], new Set(['failed']))).toBeNull();
  });

  it('filters task summaries by status, resource, and time window', () => {
    const now = new Date('2026-04-19T09:00:00.000Z').valueOf();
    const state = createDefaultProgressCenterState();
    state.tasks = [
      {
        taskId: 'recent-runtime',
        taskName: 'Repair runtime dependencies',
        status: 'running',
        type: 'task.started',
        message: 'Repairing runtime',
        logs: [],
        stepName: null,
        createdAt: new Date('2026-04-19T08:45:00.000Z').toISOString(),
        timestamp: new Date('2026-04-19T08:45:00.000Z').toISOString(),
        errorCode: null,
        resource: 'runtime',
        resourceId: 'podman',
      },
      {
        taskId: 'old-site',
        taskName: 'Start site alpha',
        status: 'success',
        type: 'task.completed',
        message: 'Done',
        logs: [],
        stepName: null,
        createdAt: new Date('2026-04-17T08:00:00.000Z').toISOString(),
        timestamp: new Date('2026-04-17T08:00:00.000Z').toISOString(),
        errorCode: null,
        resource: 'site',
        resourceId: 'site-old',
      },
    ];

    state.statusFilter = 'running';
    state.resourceFilter = 'runtime';
    state.recentOnly = true;

    const filtered = filterProgressTasks(state, now);
    expect(filtered).toHaveLength(1);
    expect(filtered[0]?.taskId).toBe('recent-runtime');
  });

  it('identifies unhandled successful tasks', () => {
    const tasks: ProgressTaskSummary[] = [
      {
        taskId: 'task-success-1',
        taskName: 'Install app on site',
        status: 'success',
        type: 'task.completed',
        message: 'Installed',
        logs: [],
        stepName: null,
        createdAt: new Date().toISOString(),
        timestamp: new Date().toISOString(),
        errorCode: null,
        resource: 'site',
        resourceId: 'site-1',
      },
      {
        taskId: 'task-success-2',
        taskName: 'Create bench',
        status: 'success',
        type: 'task.completed',
        message: 'Created',
        logs: [],
        stepName: null,
        createdAt: new Date().toISOString(),
        timestamp: new Date().toISOString(),
        errorCode: null,
        resource: 'bench',
        resourceId: 'bench-1',
      },
      {
        taskId: 'task-running',
        taskName: 'Running task',
        status: 'running',
        type: 'task.started',
        message: 'Running',
        logs: [],
        stepName: null,
        createdAt: new Date().toISOString(),
        timestamp: new Date().toISOString(),
        errorCode: null,
        resource: 'site',
        resourceId: 'site-1',
      },
    ];

    const handledIds = new Set<string>(['task-success-1']);
    const unhandled = findUnhandledSuccessfulTasks(tasks, handledIds);
    expect(unhandled).toHaveLength(1);
    expect(unhandled[0]?.taskId).toBe('task-success-2');
  });

  it('filters tasks by search query across name, step, message, and error code', () => {
    const now = new Date('2026-04-19T09:00:00.000Z').valueOf();
    const state = createDefaultProgressCenterState();
    state.recentOnly = false;
    state.tasks = [
      {
        taskId: 't1',
        taskName: 'Migrate site demo.localhost',
        status: 'failure',
        type: 'task.failed',
        message: 'Database connection refused',
        logs: [],
        stepName: 'Running migrations',
        createdAt: '2026-04-19T08:00:00.000Z',
        timestamp: '2026-04-19T08:05:00.000Z',
        errorCode: 'db-conn-err',
        resource: 'site',
        resourceId: 'demo.localhost',
      },
      {
        taskId: 't2',
        taskName: 'Create bench alpha',
        status: 'success',
        type: 'task.completed',
        message: 'Done',
        logs: [],
        stepName: null,
        createdAt: '2026-04-19T07:00:00.000Z',
        timestamp: '2026-04-19T07:10:00.000Z',
        errorCode: null,
        resource: 'bench',
        resourceId: 'alpha',
      },
    ];

    state.searchQuery = 'db-conn';
    expect(filterProgressTasks(state, now).map((t) => t.taskId)).toEqual(['t1']);

    state.searchQuery = 'ALPHA';
    expect(filterProgressTasks(state, now).map((t) => t.taskId)).toEqual(['t2']);

    state.searchQuery = 'migrations';
    expect(filterProgressTasks(state, now).map((t) => t.taskId)).toEqual(['t1']);
  });

  it('counts task statuses respecting recentOnly and sorts active tasks first', () => {
    const now = new Date('2026-04-19T09:00:00.000Z').valueOf();
    const tasks: ProgressTaskSummary[] = [
      {
        taskId: 'success-newest',
        taskName: 'Start site',
        status: 'success',
        type: 'task.completed',
        message: 'Done',
        logs: [],
        stepName: null,
        createdAt: '2026-04-19T08:50:00.000Z',
        timestamp: '2026-04-19T08:55:00.000Z',
        errorCode: null,
        resource: 'site',
        resourceId: 's1',
      },
      {
        taskId: 'running-older',
        taskName: 'Install app',
        status: 'running',
        type: 'task.started',
        message: 'Installing',
        logs: [],
        stepName: 'Cloning repo',
        createdAt: '2026-04-19T08:40:00.000Z',
        timestamp: '2026-04-19T08:41:00.000Z',
        errorCode: null,
        resource: 'bench',
        resourceId: 'b1',
      },
      {
        taskId: 'failed-old',
        taskName: 'Migrate site',
        status: 'failure',
        type: 'task.failed',
        message: 'Oops',
        logs: [],
        stepName: null,
        createdAt: '2026-04-16T08:00:00.000Z',
        timestamp: '2026-04-16T08:01:00.000Z',
        errorCode: 'failed',
        resource: 'site',
        resourceId: 's2',
      },
    ];

    expect(countProgressTaskStatuses(tasks, true, now)).toEqual({
      all: 2,
      active: 1,
      queued: 0,
      running: 1,
      cancelling: 0,
      success: 1,
      cancelled: 0,
      failure: 0,
    });

    expect(countProgressTaskStatuses(tasks, false, now).failure).toBe(1);
    expect(sortProgressTasksActiveFirst(tasks).map((t) => t.taskId)).toEqual([
      'running-older',
      'success-newest',
      'failed-old',
    ]);
  });
});
