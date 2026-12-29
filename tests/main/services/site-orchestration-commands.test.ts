import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bench, Site } from '../../../src/shared/domain/models';
import type { TaskExecutionContext } from '../../../src/main/services/task-runner';
import { orchestrateSiteAppsUpdate, orchestrateSiteCreation } from '../../../src/main/services/site-orchestration';

const execPromiseMock = vi.fn();
const getBinaryPathMock = vi.fn();
const getRuntimeEnvMock = vi.fn();
const enqueueMock = vi.fn();
const updateSiteMock = vi.fn();

vi.mock('../../../src/main/utils/exec', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/main/utils/exec')>();
  return {
    ...actual,
    execPromise: (...args: unknown[]) => execPromiseMock(...args),
  };
});

vi.mock('../../../src/main/utils/binaries', () => ({
  getBinaryPath: (...args: unknown[]) => getBinaryPathMock(...args),
}));

vi.mock('../../../src/main/services/runtime-service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/main/services/runtime-service')>();
  return {
    ...actual,
    getRuntimeEnv: () => getRuntimeEnvMock(),
    ensureRuntimeRunning: async () => true,
  };
});

vi.mock('../../../src/main/services/task-runner', () => ({
  getTaskRunner: () => ({
    enqueue: (...args: unknown[]) => enqueueMock(...args),
  }),
}));

describe('site orchestration command execution', () => {
  const bench: Bench = {
    id: '1adb2eed-aaaa-bbbb-cccc-000000000001',
    name: 'bench-two',
    path: '/Users/dev/bench-two',
    frappeVersion: '15.0.0',
    status: 'running',
    apps: ['frappe'],
    timestamps: {
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    },
  };

  const createdSite: Site = {
    id: 'site-001',
    name: 'frappevault.localhost',
    benchId: bench.id,
    path: '/Users/dev/bench-two/sites/frappevault.localhost',
    apps: ['frappe'],
    status: 'queued',
    timestamps: {
      createdAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
      updatedAt: new Date('2026-01-01T00:00:00.000Z').toISOString(),
    },
  };

  let queuedRun: ((context: TaskExecutionContext) => Promise<void>) | null = null;

  const context: TaskExecutionContext = {
    taskId: 'task-site-create',
    signal: new AbortController().signal,
    startStep: vi.fn(),
    completeStep: vi.fn(),
    log: vi.fn(),
    throwIfCancelled: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    queuedRun = null;

    getBinaryPathMock.mockReturnValue('/mock/docker-compose');
    getRuntimeEnvMock.mockResolvedValue({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    execPromiseMock.mockResolvedValue({ stdout: '', stderr: '', code: 0 });
    updateSiteMock.mockResolvedValue(createdSite);

    enqueueMock.mockImplementation((definition: { run: (ctx: TaskExecutionContext) => Promise<void> }) => {
      queuedRun = definition.run;
      return 'task-001';
    });
  });

  it('uses docker-compose exec -T for bench new-site and runs site post-create commands without build', async () => {
    await orchestrateSiteCreation(
      {
        benches: {
          findById: async () => bench,
        },
        sites: {
          create: async () => createdSite,
          update: async () => createdSite,
        },
      },
      {
        name: 'frappevault.localhost',
        benchId: bench.id,
        path: createdSite.path,
        apps: ['frappe'],
      }
    );

    expect(queuedRun).not.toBeNull();
    await queuedRun?.(context);

    const newSiteCall = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('new-site'));
    expect(newSiteCall).toBeDefined();
    const [command, args, cwd, , env, timeout] = newSiteCall as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];
    
    expect(command).toBe('/mock/docker-compose');
    expect(cwd).toBe('/Users/dev/bench-two');
    expect(env).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(timeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(args).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      'new-site',
      '--mariadb-user-host-login-scope',
      '%',
      '--db-host',
      'mariadb',
      '--admin-password',
      'admin',
      '--db-root-password',
      '123',
      '--install-app',
      'frappe',
      'frappevault.localhost',
    ]);

    const migrateArgs = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('migrate'))?.[1] as string[];
    expect(migrateArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'migrate',
    ]);

    const clearCacheArgs = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('clear-cache'))?.[1] as string[];
    expect(clearCacheArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'clear-cache',
    ]);

    const clearWebsiteCacheArgs = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('clear-website-cache'))?.[1] as string[];
    expect(clearWebsiteCacheArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'clear-website-cache',
    ]);

    const pkillArgs = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('pkill'))?.[1] as string[];
    expect(pkillArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'pkill',
      '-f',
      'honcho',
    ]);

    const startArgs = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('nohup honcho start > logs/honcho.log 2>&1'))?.[1] as string[];
    expect(startArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-d',
      'frappe',
      'sh',
      '-c',
      'nohup honcho start > logs/honcho.log 2>&1',
    ]);

    const calledCommands = execPromiseMock.mock.calls.map((call) => (call[1] as string[]).join(' '));
    expect(calledCommands.some((argsString) => argsString.includes(' bench build '))).toBe(false);
  });

  it('runs install-app, clear-cache, clear-website-cache, and restart when activating new site apps', async () => {
    orchestrateSiteAppsUpdate(
      {
        benches: {
          findById: async () => ({ ...bench, apps: ['frappe', 'erpnext'] }),
        },
        sites: {
          update: updateSiteMock,
        },
      },
      {
        ...createdSite,
        status: 'ready',
      },
      ['frappe', 'erpnext']
    );

    expect(queuedRun).not.toBeNull();
    await queuedRun?.(context);
    expect(execPromiseMock).toHaveBeenCalledTimes(6);
    expect(execPromiseMock.mock.calls.some((call) => Array.isArray(call[1]) && call[1].includes('list-apps'))).toBe(true);

    const [installCommand, installArgs, installCwd, , installEnv, installTimeout] = execPromiseMock.mock.calls[0] as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];

    expect(installCommand).toBe('/mock/docker-compose');
    expect(installCwd).toBe('/Users/dev/bench-two');
    expect(installEnv).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(installTimeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(installArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'install-app',
      'erpnext',
    ]);

    const [clearCacheCommand, clearCacheArgs, clearCacheCwd, , clearCacheEnv, clearCacheTimeout] = execPromiseMock.mock.calls[1] as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];

    expect(clearCacheCommand).toBe('/mock/docker-compose');
    expect(clearCacheCwd).toBe('/Users/dev/bench-two');
    expect(clearCacheEnv).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(clearCacheTimeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(clearCacheArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'clear-cache',
    ]);

    const [clearWebsiteCacheCommand, clearWebsiteCacheArgs, clearWebsiteCacheCwd, , clearWebsiteCacheEnv, clearWebsiteCacheTimeout] = execPromiseMock.mock.calls[2] as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];

    expect(clearWebsiteCacheCommand).toBe('/mock/docker-compose');
    expect(clearWebsiteCacheCwd).toBe('/Users/dev/bench-two');
    expect(clearWebsiteCacheEnv).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(clearWebsiteCacheTimeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(clearWebsiteCacheArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'clear-website-cache',
    ]);

    const [pkillCommand, pkillArgs, pkillCwd, , pkillEnv, pkillTimeout] = execPromiseMock.mock.calls[3] as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];

    expect(pkillCommand).toBe('/mock/docker-compose');
    expect(pkillCwd).toBe('/Users/dev/bench-two');
    expect(pkillEnv).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(pkillTimeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(pkillArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'pkill',
      '-f',
      'honcho',
    ]);

    const [startCommand, startArgs, startCwd, , startEnv, startTimeout] = execPromiseMock.mock.calls[4] as [
      string,
      string[],
      string,
      unknown,
      NodeJS.ProcessEnv,
      { idleTimeout: number; maxTimeout?: number },
    ];

    expect(startCommand).toBe('/mock/docker-compose');
    expect(startCwd).toBe('/Users/dev/bench-two');
    expect(startEnv).toMatchObject({ DOCKER_HOST: 'unix:///tmp/mock.sock' });
    expect(startTimeout).toMatchObject({ idleTimeout: expect.any(Number) });
    expect(startArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-d',
      'frappe',
      'sh',
      '-c',
      'nohup honcho start > logs/honcho.log 2>&1',
    ]);

    expect(updateSiteMock).toHaveBeenCalledWith('site-001', {
      apps: ['frappe', 'erpnext'],
      status: 'ready',
    });
  });

  it('fetches missing apps onto parent bench before running install-app when activating new site apps', async () => {
    const updateBenchMock = vi.fn().mockResolvedValue({ ...bench, apps: ['frappe', 'erpnext'] });
    orchestrateSiteAppsUpdate(
      {
        benches: {
          findById: async () => ({ ...bench, apps: ['frappe'] }),
          update: updateBenchMock,
        },
        sites: {
          update: updateSiteMock,
        },
      },
      {
        ...createdSite,
        status: 'ready',
      },
      ['frappe', 'erpnext']
    );

    expect(queuedRun).not.toBeNull();
    await queuedRun?.(context);
    const fetchCall = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('get-app'));
    expect(fetchCall).toBeDefined();
    const [fetchCommand, fetchArgs] = fetchCall as [string, string[]];
    expect(fetchCommand).toBe('/mock/docker-compose');
    expect(fetchArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      'get-app',
      '--branch',
      'version-15',
      'erpnext',
    ]);

    expect(updateBenchMock).toHaveBeenCalledWith(bench.id, { apps: ['frappe', 'erpnext'] });

    const installCall = execPromiseMock.mock.calls.find((call) => (call[1] as string[]).includes('install-app'));
    expect(installCall).toBeDefined();
    const [installCommand, installArgs] = installCall as [string, string[]];
    expect(installCommand).toBe('/mock/docker-compose');
    expect(installArgs).toEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'install-app',
      'erpnext',
    ]);
  });

  it('rolls back a failed site app activation and restores the running site', async () => {
    execPromiseMock.mockImplementation(async (_command: string, args: string[]) => {
      if (args.includes('install-app') && args.includes('erpnext')) {
        return { code: 1, stdout: '', stderr: 'install failed' };
      }
      return { code: 0, stdout: '', stderr: '' };
    });

    orchestrateSiteAppsUpdate(
      {
        benches: {
          findById: async () => ({ ...bench, apps: ['frappe', 'erpnext'] }),
        },
        sites: {
          update: updateSiteMock,
        },
      },
      {
        ...createdSite,
        status: 'ready',
      },
      ['frappe', 'erpnext']
    );

    expect(queuedRun).not.toBeNull();
    await expect(queuedRun?.(context)).rejects.toThrow('Failed to install app erpnext');

    const calledArgs = execPromiseMock.mock.calls.map((call) => call[1] as string[]);
    expect(calledArgs).toContainEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'uninstall-app',
      'erpnext',
      '--yes',
      '--no-backup',
    ]);
    expect(calledArgs).toContainEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-d',
      'frappe',
      'sh',
      '--login',
      '-c',
      'nohup honcho start > logs/honcho.log 2>&1',
    ].filter((arg) => arg !== '--login') as string[]);
    expect(updateSiteMock).toHaveBeenLastCalledWith('site-001', { status: 'ready' });
    expect(updateSiteMock).not.toHaveBeenCalledWith(
      'site-001',
      expect.objectContaining({ apps: ['frappe', 'erpnext'] })
    );
  });

  it('uninstalls removed apps with --no-backup and clears site caches', async () => {
    orchestrateSiteAppsUpdate(
      {
        benches: {
          findById: async () => ({ ...bench, apps: ['frappe', 'newsletter'] }),
        },
        sites: {
          update: updateSiteMock,
        },
      },
      {
        ...createdSite,
        apps: ['frappe', 'newsletter'],
        status: 'ready',
      },
      ['frappe']
    );

    expect(queuedRun).not.toBeNull();
    await queuedRun?.(context);

    const calledArgs = execPromiseMock.mock.calls.map((call) => call[1] as string[]);
    expect(calledArgs).toContainEqual([
      '-p',
      'frappe-local-1adb2eed',
      'exec',
      '-T',
      'frappe',
      'bench',
      '--site',
      'frappevault.localhost',
      'uninstall-app',
      'newsletter',
      '--yes',
      '--no-backup',
    ]);
    expect(updateSiteMock).toHaveBeenCalledWith('site-001', { apps: ['frappe'], status: 'ready' });
  });
});
