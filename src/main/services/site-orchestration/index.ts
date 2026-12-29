import path from 'node:path';
import fs from 'node:fs';
import { errorMessage, filterNonCoreApps, humanizeCreateFailure, isLikelyOutOfMemory } from '@frappe-local/shared/core';
import { DEFAULT_HTTP_PORT, execPromise, getBinaryPath, redactCommandArgs } from '@frappe-local/main/utils';

import type { AppCatalogItem, Bench, CreateCustomAppInput, CustomAppItem, Site } from '@frappe-local/shared/domain';
import type { SiteCreateInput } from '@frappe-local/shared/core';
import { canAttachSiteToBench } from '@frappe-local/shared/domain';
import { ensureBenchSocketioPort, getRuntimeEnv, getTaskRunner, restartBenchProcesses, type TaskExecutionContext } from '@frappe-local/main/services';
import { autoAddMissingRequiredApp, fetchBenchApps, findDependentApps, resolveAppPlan, resolveBenchBranch } from '../bench-orchestration';

import { DATABASE_CREDENTIALS, IDLE_TIMEOUT_MS, MAX_WALL_CLOCK_MS, QUICK_IDLE_TIMEOUT_MS, QUICK_MAX_TIMEOUT_MS, TASK_CANCELLABLE_AFTER_MS, MIGRATE_TASK_CANCELLABLE_AFTER_MS } from '@frappe-local/main/constants';
import { composeBenchArgs, composeBenchSiteArgs, composeExecArgs, getComposeProjectName } from '@frappe-local/main/utils/podman';

/** Shared execution context for running bench commands against a site. */
import {
  clearSiteCaches,
  migrateSite
} from './utils';
import type { SiteCommandEnv } from './utils';
export type { SiteCommandEnv };

export type SiteCreationDependencies = {
  readonly benches: {
    findById: (id: string) => Promise<Bench | null>;
  };
  readonly sites: {
    create: (input: {
      name: string;
      benchId: string;
      apps: string[];
      status: 'queued' | 'ready' | 'failure';
      path: string;
    }) => Promise<Site>;
    update: (id: string, input: {
      status?: 'queued' | 'ready' | 'failure';
    }) => Promise<Site | null>;
    delete?: (id: string) => Promise<boolean>;
  };
  readonly customApps?: {
    findAll?: () => Promise<CustomAppItem[]>;
  };
};

/**
 * Orchestrates the creation of a new Frappe site within an existing bench.
 * Reuses the bench's credentials and runtime environment to run `bench new-site`.
 */
export const orchestrateSiteCreation = async (
  dependencies: SiteCreationDependencies,
  input: SiteCreateInput,
  options?: {
    onCompleted?: (site: Site) => Promise<void> | void;
  }
): Promise<Site> => {
  const bench = await dependencies.benches.findById(input.benchId);

  if (!bench) {
    throw new Error('Cannot create site: parent bench was not found.');
  }

  if (!canAttachSiteToBench(bench.status)) {
    throw new Error('Cannot create site: parent bench is not ready.');
  }

  const createdSite = await dependencies.sites.create({
    ...input,
    status: 'queued',
  });

  // Background orchestration
  const taskRunner = getTaskRunner();

  const projectName = getComposeProjectName(bench.id);

  let cleanupCreateCompleted = false;
  const cleanupFailedCreate = async (context: TaskExecutionContext) => {
    if (cleanupCreateCompleted) return;
    cleanupCreateCompleted = true;
    context.startStep('cleanup', 'Clean up');
    const runtimeCmd = getBinaryPath('docker-compose');
    const runtimeEnv = await getRuntimeEnv();

    try {
      const dbPassword = DATABASE_CREDENTIALS.DB_PASSWORD;
      const dropArgs = composeBenchArgs(projectName, [
        'drop-site',
        '--no-backup',
        '--db-root-username', DATABASE_CREDENTIALS.DB_ROOT_USERNAME,
        '--db-root-password', dbPassword,
        '--force',
        input.name,
      ]);

      await execPromise(
        runtimeCmd,
        dropArgs,
        bench.path,
        (out) => context.log('info', out, 'cleanup'),
        runtimeEnv,
        { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
      );
    } catch (cleanupError) {
      context.log('warning', `Database cleanup skipped: ${errorMessage(cleanupError)}`, 'cleanup');
    }

    try {
      if (process.platform === 'win32') {
        await execPromise(
          runtimeCmd,
          composeExecArgs(projectName, 'frappe', ['rm', '-rf', `/workspace/sites/${input.name}`]),
          bench.path,
          undefined,
          runtimeEnv,
          { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS, signal: null }
        );
      } else {
        const siteFolderPath = path.join(bench.path, 'sites', input.name);
        if (fs.existsSync(siteFolderPath)) {
          await fs.promises.rm(siteFolderPath, { recursive: true, force: true });
        }
      }
    } catch (cleanupError) {
      context.log('warning', `Filesystem cleanup skipped: ${errorMessage(cleanupError)}`, 'cleanup');
    }

    context.completeStep('cleanup', 'Partial resources cleaned up');
  };

  taskRunner.enqueue({
    name: `Create Site ${input.name}`,
    resource: { type: 'site', id: createdSite.id },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      await cleanupFailedCreate(context);
    },
    run: async (context) => {

      try {
        context.startStep('init', 'Prepare site');
        // In frappe_docker, we run commands via compose
        const runtimeCmd = getBinaryPath('docker-compose');

        context.startStep('new-site', 'Create site');

        // We assume the service name is 'backend' in frappe_docker
        const dbPassword = DATABASE_CREDENTIALS.DB_PASSWORD;
        const adminPassword = DATABASE_CREDENTIALS.ADMIN_PASSWORD;

        const customAppsList = dependencies.customApps?.findAll ? await dependencies.customApps.findAll() : [];
        const runtimeEnv = await getRuntimeEnv();
        const args = composeBenchArgs(projectName, [
          'new-site',
          '--mariadb-user-host-login-scope', '%',
          '--db-host', 'mariadb',
          '--admin-password', adminPassword,
          '--db-root-password', dbPassword,
          '--install-app', 'frappe',
          ...filterNonCoreApps(input.apps).flatMap(app => {
            const customApp = customAppsList.find((c) => c.id === app || c.name === app);
            return ['--install-app', customApp ? customApp.name : app];
          }),
          input.name
        ].filter(Boolean));

        context.log('info', `Running: ${runtimeCmd} ${redactCommandArgs(args).join(' ')}`, 'new-site');

        const { code, stderr, stdout } = await execPromise(
          runtimeCmd,
          args,
          bench.path,
          (out) => context.log('info', out, 'new-site'),
          runtimeEnv,
          { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
        );

        if (code !== 0) {
          const combinedOutput = `${stdout}\n${stderr}`;
          const failure = code === 137 || isLikelyOutOfMemory(combinedOutput)
            ? humanizeCreateFailure('site', `code ${code}: ${combinedOutput}`)
            : `Command failed with code ${code}: ${stderr}`;
          throw new Error(failure);
        }

        context.completeStep('new-site', 'Site created successfully');

        const siteEnv: SiteCommandEnv = { projectName, benchPath: bench.path, runtimeCmd, runtimeEnv };
        await migrateSite(context, input.name, siteEnv);
        await clearSiteCaches(context, input.name, siteEnv);
        await ensureBenchSocketioPort(bench.path, bench.httpPort ?? DEFAULT_HTTP_PORT, context, 'new-site', { projectName, runtimeCmd, runtimeEnv });
        await restartBenchProcesses(siteEnv, context);

        const updatedSite = await dependencies.sites.update(createdSite.id, { status: 'ready' });
        
        if (options?.onCompleted && updatedSite) {
          try {
            await options.onCompleted(updatedSite);
          } catch (error) {
            context.log('warning', `Post-create site action failed: ${errorMessage(error)}`, 'new-site');
          }
        }
      } catch (error) {
        const rawMessage = errorMessage(error);
        const message = humanizeCreateFailure('site', rawMessage);
        context.log('error', message, 'new-site');

        if (isLikelyOutOfMemory(rawMessage)) {
          context.log(
            'warning',
            'Detected probable out-of-memory condition. Increase Podman machine memory and retry.',
            'new-site'
          );
        }

        await cleanupFailedCreate(context);

        if (dependencies.sites.delete) {
          await dependencies.sites.delete(createdSite.id);
        } else {
          await dependencies.sites.update(createdSite.id, { status: 'failure' });
        }

        throw new Error(message);
      }
    }
  });

  return createdSite;
};

/**
 * Orchestrates the deletion of a site.
 * Backs up (optional), drops the site database, removes the site folder,
 * and deletes the metadata from the database.
 */
export const orchestrateSiteDeletion = async (
  dependencies: {
    sites: {
      findById: (id: string) => Promise<Site | null>;
      update: (id: string, input: { status?: 'queued' | 'ready' | 'failure' }) => Promise<Site | null>;
      delete: (id: string) => Promise<boolean>;
    };
    benches: {
      findById: (id: string) => Promise<Bench | null>;
    };
  },
  siteId: string,
  options?: {
    onDeleted?: (site: Site) => Promise<void> | void;
  }
): Promise<boolean> => {
  const site = await dependencies.sites.findById(siteId);
  if (!site) return false;

  const bench = await dependencies.benches.findById(site.benchId);
  if (!bench) {
    return dependencies.sites.delete(siteId);
  }

  await dependencies.sites.update(siteId, { status: 'queued' });

  const taskRunner = getTaskRunner();
  taskRunner.enqueue({
    name: `Delete Site ${site.name}`,
    resource: { type: 'site', id: siteId },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      context.log('info', 'Cancelling site deletion...', 'drop-site');
      await dependencies.sites.update(siteId, { status: site.status });
    },
    run: async (context) => {
      try {
        context.startStep('drop-site', 'Drop site');
        const runtimeCmd = getBinaryPath('docker-compose');
        const projectName = getComposeProjectName(bench.id);
        const runtimeEnv = await getRuntimeEnv();
        const dbPassword = DATABASE_CREDENTIALS.DB_PASSWORD;

        const args = composeBenchArgs(projectName, [
          'drop-site',
          '--no-backup',
          '--db-root-username', DATABASE_CREDENTIALS.DB_ROOT_USERNAME,
          '--db-root-password', dbPassword,
          '--force',
          site.name
        ]);

        context.log('info', `Running: ${runtimeCmd} ${redactCommandArgs(args).join(' ')}`, 'drop-site');

        try {
          const { code, stderr } = await execPromise(
            runtimeCmd,
            args,
            bench.path,
            (out) => context.log('info', out, 'drop-site'),
            runtimeEnv,
            { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
          );

          if (code !== 0) {
            context.log('warning', `Command failed with code ${code}: ${stderr}`, 'drop-site');
          } else {
            context.completeStep('drop-site', 'Site dropped successfully');
          }
        } catch (execError) {
          const message = errorMessage(execError);
          context.log('warning', `Failed to drop site database: ${message}`, 'drop-site');
        }

        context.startStep('rm-dir', 'Remove directory');
        try {
          if (process.platform === 'win32') {
            await execPromise(
              runtimeCmd,
              composeExecArgs(projectName, 'frappe', ['rm', '-rf', `/workspace/sites/${site.name}`]),
              bench.path,
              undefined,
              runtimeEnv,
              { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS }
            );
          } else {
            const siteFolderPath = path.join(bench.path, 'sites', site.name);
            if (fs.existsSync(siteFolderPath)) {
              await fs.promises.rm(siteFolderPath, { recursive: true, force: true });
            }
          }
          await ensureBenchSocketioPort(bench.path, bench.httpPort ?? DEFAULT_HTTP_PORT, context, 'rm-dir', { projectName, runtimeCmd, runtimeEnv });
          if (bench.status === 'running') {
            const siteEnv: SiteCommandEnv = { projectName, benchPath: bench.path, runtimeCmd, runtimeEnv };
            await restartBenchProcesses(siteEnv, context).catch((err) =>
              context.log('warning', `Failed to restart bench processes: ${errorMessage(err)}`)
            );
          }
          context.completeStep('rm-dir', `Site directory removed`);
        } catch (fsError) {
          context.log('warning', `Failed to remove site directory: ${errorMessage(fsError)}`, 'rm-dir');
        }

        await dependencies.sites.delete(siteId);
        if (options?.onDeleted) {
          try {
            await options.onDeleted(site);
          } catch (error) {
            context.log('warning', `Post-delete site cleanup failed: ${errorMessage(error)}`);
          }
        }
      } catch (error) {
        const message = errorMessage(error);
        context.log('error', message, 'drop-site');
        await dependencies.sites.update(siteId, { status: site.status });
        throw error;
      }
    }
  });

  return true;
};

export const orchestrateSiteCleanCache = async (
  dependencies: {
    sites: { findById: (id: string) => Promise<Site | null> };
    benches: { findById: (id: string) => Promise<Bench | null> };
  },
  siteId: string
): Promise<boolean> => {
  const site = await dependencies.sites.findById(siteId);
  if (!site) return false;

  const bench = await dependencies.benches.findById(site.benchId);
  if (!bench) return false;

  const taskRunner = getTaskRunner();
  taskRunner.enqueue({
    name: `Clean Cache: ${site.name}`,
    resource: { type: 'site', id: site.id },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      context.log('info', 'Cancelling site cache cleaning...', 'clear-cache');
    },
    run: async (context) => {
      try {
        const projectName = getComposeProjectName(bench.id);
        const command = getBinaryPath('docker-compose');
        const runtimeEnv = await getRuntimeEnv();

        context.startStep('clear-cache', 'Clear cache');
        let args = composeBenchSiteArgs(projectName, site.name, ['clear-cache']);
        let result = await execPromise(command, args, bench.path, (out) => context.log('info', out, 'clear-cache'), runtimeEnv, { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS });
        
        if (result.code !== 0) {
           throw new Error(`clear-cache failed: ${result.stderr}`);
        }

        context.startStep('clear-website-cache', 'Clear website cache');
        args = composeBenchSiteArgs(projectName, site.name, ['clear-website-cache']);
        result = await execPromise(command, args, bench.path, (out) => context.log('info', out, 'clear-website-cache'), runtimeEnv, { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS });
        
        if (result.code !== 0) {
           throw new Error(`clear-website-cache failed: ${result.stderr}`);
        }

      } catch (error) {
        context.log('error', errorMessage(error));
        throw error;
      }
    }
  });

  return true;
};

export const orchestrateSiteMigrate = async (
  dependencies: {
    sites: { findById: (id: string) => Promise<Site | null> };
    benches: { findById: (id: string) => Promise<Bench | null> };
  },
  siteId: string
): Promise<boolean> => {
  const site = await dependencies.sites.findById(siteId);
  if (!site) return false;

  const bench = await dependencies.benches.findById(site.benchId);
  if (!bench) return false;

  const taskRunner = getTaskRunner();
  taskRunner.enqueue({
    name: `Migrate Site: ${site.name}`,
    resource: { type: 'site', id: site.id },
    cancellable: false,
    cancellableAfterMs: MIGRATE_TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      context.log('info', 'Cancelling site migration...', 'migrate');
    },
    run: async (context) => {
      try {
        const projectName = getComposeProjectName(bench.id);
        const command = getBinaryPath('docker-compose');
        const runtimeEnv = await getRuntimeEnv();

        context.startStep('migrate', 'Migrate site');
        const args = composeBenchSiteArgs(projectName, site.name, ['migrate']);
        const result = await execPromise(command, args, bench.path, (out) => context.log('info', out, 'migrate'), runtimeEnv, { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS });
        
        if (result.code !== 0) {
           throw new Error(`migrate failed: ${result.stderr}`);
        }
      } catch (error) {
        context.log('error', errorMessage(error));
        throw error;
      }
    }
  });

  return true;
};

/**
 * Modifies the installed apps for an existing site.
 * Computes the delta of apps to install and uninstall, then runs the
 * corresponding bench commands. Automatically migrates the site and clears
 * caches afterward.
 */
export const orchestrateSiteAppsUpdate = (
  dependencies: {
    benches: {
      findById: (id: string) => Promise<Bench | null>;
      update?: (id: string, payload: Partial<Bench>) => Promise<Bench | null>;
    };
    sites: {
      update: (id: string, input: { apps?: string[]; status?: 'queued' | 'ready' | 'failure' }) => Promise<Site | null>;
    };
    appCatalog?: {
      findById?: (id: string) => Promise<AppCatalogItem | null>;
    };
    customApps?: {
      findAll?: () => Promise<CustomAppItem[]>;
      create?: (input: CreateCustomAppInput) => Promise<CustomAppItem>;
    };
  },
  site: Site,
  targetApps: readonly string[],
  options?: {
    onCompleted?: (site: Site) => Promise<void> | void;
  }
): void => {
  const taskRunner = getTaskRunner();

  const normalizedTarget = new Set(targetApps.map((app) => app.trim().toLowerCase()));
  const normalizedExisting = new Set(site.apps.map((app) => app.trim().toLowerCase()));
  const installDelta = targetApps.filter((app) => !normalizedExisting.has(app.trim().toLowerCase()));
  const uninstallDelta = site.apps.filter(
    (app) => app.trim().toLowerCase() !== 'frappe' && !normalizedTarget.has(app.trim().toLowerCase())
  );
  
  if (installDelta.length === 0 && uninstallDelta.length === 0) return;

  const appName = installDelta[0] || uninstallDelta[0] || 'apps';
  const actionVerb = installDelta.length > 0 ? 'Install' : 'Uninstall';
  
  let recoveryEnv: SiteCommandEnv | null = null;
  let cleanupCompleted = false;
  const attemptedInstalls: string[] = [];
  const attemptedUninstalls: string[] = [];

  const cleanupFailedSiteAppUpdate = async (context: TaskExecutionContext) => {
    if (cleanupCompleted) return;
    cleanupCompleted = true;
    const toUninstall = [...attemptedInstalls];
    const toReinstall = [...attemptedUninstalls];
    attemptedInstalls.length = 0;
    attemptedUninstalls.length = 0;
    if (recoveryEnv && (toUninstall.length > 0 || toReinstall.length > 0)) {
      const logRecovery = (level: 'info' | 'warning', message: string) => {
        if (!context.signal.aborted) {
          context.log(level, message, 'rollback-apps');
        }
      };

      try {
        if (!context.signal.aborted) {
          context.startStep('rollback-apps', 'Rollback apps');
        }

        for (const app of toUninstall.reverse()) {
          const rollbackResult = await execPromise(
            recoveryEnv.runtimeCmd,
            composeBenchSiteArgs(recoveryEnv.projectName, site.name, ['uninstall-app', app, '--yes', '--no-backup']),
            recoveryEnv.benchPath,
            undefined,
            recoveryEnv.runtimeEnv,
            { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
          );
          if (rollbackResult.code !== 0) {
            logRecovery('warning', `Could not rollback app ${app}: ${rollbackResult.stderr || rollbackResult.stdout}`);
          }
        }

        for (const app of toReinstall.reverse()) {
          const rollbackResult = await execPromise(
            recoveryEnv.runtimeCmd,
            composeBenchSiteArgs(recoveryEnv.projectName, site.name, ['install-app', app]),
            recoveryEnv.benchPath,
            undefined,
            recoveryEnv.runtimeEnv,
            { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
          );
          if (rollbackResult.code !== 0) {
            logRecovery('warning', `Could not restore app ${app}: ${rollbackResult.stderr || rollbackResult.stdout}`);
          }
        }

        const recoveryCommands = ['migrate', 'clear-cache', 'clear-website-cache'];
        for (const commandName of recoveryCommands) {
          const recoveryResult = await execPromise(
            recoveryEnv.runtimeCmd,
            composeBenchSiteArgs(recoveryEnv.projectName, site.name, [commandName]),
            recoveryEnv.benchPath,
            undefined,
            recoveryEnv.runtimeEnv,
            { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
          );
          if (recoveryResult.code !== 0) {
            logRecovery(
              'warning',
              `Site recovery command ${commandName} failed: ${recoveryResult.stderr || recoveryResult.stdout}`
            );
          }
        }

        await execPromise(
          recoveryEnv.runtimeCmd,
          ['-p', recoveryEnv.projectName, 'exec', '-T', 'frappe', 'pkill', '-f', 'honcho'],
          recoveryEnv.benchPath,
          undefined,
          recoveryEnv.runtimeEnv,
          { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS, signal: null }
        ).catch(() => ({ code: 0, stdout: '', stderr: '' }));

        const restartResult = await execPromise(
          recoveryEnv.runtimeCmd,
          ['-p', recoveryEnv.projectName, 'exec', '-d', 'frappe', 'sh', '-c', 'nohup honcho start > logs/honcho.log 2>&1'],
          recoveryEnv.benchPath,
          undefined,
          recoveryEnv.runtimeEnv,
          { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS, signal: null }
        );
        if (restartResult.code !== 0) {
          logRecovery(
            'warning',
            `Could not restart bench processes after rollback: ${restartResult.stderr || restartResult.stdout}`
          );
        }

        if (!context.signal.aborted) {
          context.completeStep('rollback-apps', 'Previous site apps restored');
        }
      } catch (rollbackError) {
        logRecovery('warning', `Site app rollback did not complete: ${errorMessage(rollbackError)}`);
      }
    }

    await dependencies.sites.update(site.id, { status: site.status });
  };

  taskRunner.enqueue({
    name: `${actionVerb} app ${appName} on ${site.name}`,
    resource: { type: 'site', id: site.id },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      context.log('info', 'Cancelling app installation and cleaning up partial state...', 'rollback-apps');
      await cleanupFailedSiteAppUpdate(context);
    },
    run: async (context) => {
      try {
        context.startStep('apps', 'Update apps');
        let bench = await dependencies.benches.findById(site.benchId);
        if (!bench) {
          throw new Error('Cannot update site apps: parent bench was not found.');
        }

        const customAppsList = dependencies.customApps?.findAll ? await dependencies.customApps.findAll() : [];

        if (uninstallDelta.length > 0) {
          const conflicts = await findDependentApps({
            removingApps: uninstallDelta,
            remainingApps: targetApps,
            benchPath: bench.path,
            appCatalogRepo: dependencies.appCatalog,
            customAppsList,
          });
          if (conflicts.length > 0) {
            const detail = conflicts
              .map((c) => `"${c.appName}" is required by ${c.requiredBy.join(', ')}`)
              .join('; ');
            throw new Error(`Cannot uninstall app from site ${site.name}: ${detail}. Uninstall the dependent app(s) first.`);
          }
        }

        const runtimeCmd = getBinaryPath('docker-compose');
        const projectName = getComposeProjectName(site.benchId);
        const runtimeEnv = await getRuntimeEnv();
        const siteEnv: SiteCommandEnv = { projectName, benchPath: bench.path, runtimeCmd, runtimeEnv };
        recoveryEnv = siteEnv;

        if (installDelta.length > 0) {
          const currentBench = bench;
          // Deterministic pre-flight plan built against actual `apps/` on disk
          // (never trusting cached DB `bench.apps` alone).
          const plan = await resolveAppPlan({
            requestedApps: installDelta,
            benchPath: currentBench.path,
            benchFrappeVersion: currentBench.frappeVersion,
            installedApps: currentBench.apps ?? [],
            appCatalogRepo: dependencies.appCatalog,
            customAppsList,
            onMissingRequiredApp: (dep, requiredBy, requiredBySource) =>
              autoAddMissingRequiredApp({
                dep,
                requiredBy,
                requiredBySource,
                benchBranch: resolveBenchBranch(currentBench.frappeVersion),
                customAppsRepo: dependencies.customApps,
                customAppsList,
                onLog: (level, message) => context.log(level, message, 'apps'),
              }),
          });

          if (plan.blockingErrors.length > 0) {
            throw new Error(plan.blockingErrors.join('\n'));
          }

          const missingBenchApps = plan.missingOnBench;

          if (missingBenchApps.length > 0) {
            const fetchedApps = await fetchBenchApps(context, {
              stepId: 'fetch-apps',
              stepStartDesc: `Fetching ${missingBenchApps.length} missing app${missingBenchApps.length === 1 ? '' : 's'} onto parent bench ${bench.name}`,
              stepCompleteDesc: 'Missing apps fetched onto parent bench',
              apps: missingBenchApps,
              bench,
              appCatalogRepo: dependencies.appCatalog,
              customAppsRepo: dependencies.customApps,
              projectName,
              runtimeCmd,
              runtimeEnv,
              onAttemptedInstall: () => {},
            });

            const nextBenchApps = Array.from(new Set([...bench.apps, ...fetchedApps]));
            if (dependencies.benches.update) {
              await dependencies.benches.update(bench.id, { apps: nextBenchApps });
            }
            const reloadedBench = await dependencies.benches.findById(bench.id);
            if (reloadedBench) {
              bench = reloadedBench;
            } else {
              bench = { ...bench, apps: nextBenchApps };
            }
          }

          const orderedInstallQueue = plan.orderedApps.length > 0
            ? plan.orderedApps.filter((slug) => !normalizedExisting.has(slug.trim().toLowerCase()))
            : installDelta;
          context.startStep('install-apps', `Install ${orderedInstallQueue.length} app${orderedInstallQueue.length === 1 ? '' : 's'}`);

          for (const app of orderedInstallQueue) {
            context.throwIfCancelled();
            const customApp = customAppsList.find((c) => c.id === app || c.name === app);
            const appSlug = customApp ? customApp.name : app;
            context.log('info', `Installing app ${appSlug} on ${site.name}`, 'install-apps');
            // Track before execution because Frappe install-app can leave partial DB state when it fails.
            attemptedInstalls.push(appSlug);

            const args = composeBenchSiteArgs(projectName, site.name, ['install-app', appSlug]);

            const { code, stdout, stderr } = await execPromise(
              runtimeCmd,
              args,
              bench.path,
              (out) => context.log('info', out, 'install-apps'),
              runtimeEnv,
              { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
            );

            if (code !== 0) {
              const detail = (stderr || stdout || '').trim();
              throw new Error(`Failed to install app ${app} on ${site.name}${detail ? `: ${detail}` : ''}`);
            }
          }

          context.completeStep('install-apps', 'App installation completed');
        }

        if (uninstallDelta.length > 0) {
          context.startStep('uninstall-apps', `Uninstall ${uninstallDelta.length} app${uninstallDelta.length === 1 ? '' : 's'}`);

          for (const app of uninstallDelta) {
            context.throwIfCancelled();
            const customApp = customAppsList.find((c) => c.id === app || c.name === app);
            const appSlug = customApp ? customApp.name : app;
            context.log('info', `Uninstalling app ${appSlug} from ${site.name}`, 'uninstall-apps');
            // Track before execution because partial uninstalls still need rollback recovery.
            attemptedUninstalls.push(appSlug);

            // Proactively purge pending jobs to avoid QueueOverloaded errors in local dev environments
            const purgeArgs = composeBenchSiteArgs(projectName, site.name, ['purge-jobs']);

            try {
              context.log('info', `Purging pending background jobs for site ${site.name} to avoid queue overload`, 'uninstall-apps');
              await execPromise(
                runtimeCmd,
                purgeArgs,
                bench.path,
                (out) => context.log('info', out, 'uninstall-apps'),
                runtimeEnv,
                { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS }
              );
            } catch (err) {
              // Ignore failure of purge-jobs (e.g. if the command is not supported on older frappe versions)
              context.log('warning', `Failed to purge jobs: ${errorMessage(err)}`, 'uninstall-apps');
            }

            const args = composeBenchSiteArgs(projectName, site.name, ['uninstall-app', appSlug, '--yes', '--no-backup']);

            const { code, stderr } = await execPromise(
              runtimeCmd,
              args,
              bench.path,
              (out) => context.log('info', out, 'uninstall-apps'),
              runtimeEnv,
              { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
            );

            if (code !== 0) {
              throw new Error(`Failed to uninstall app ${app} from ${site.name}: ${stderr}`);
            }
          }

          context.completeStep('uninstall-apps', 'App uninstallation completed');

          await migrateSite(context, site.name, siteEnv);
        }

        await clearSiteCaches(context, site.name, siteEnv);

        if (installDelta.length > 0 || uninstallDelta.length > 0) {
          await restartBenchProcesses(siteEnv, context);
        }

        let syncedApps: string[] = [...targetApps];
        try {
          const listRes = await execPromise(
            runtimeCmd,
            composeBenchSiteArgs(projectName, site.name, ['list-apps']),
            bench.path,
            undefined,
            runtimeEnv,
            { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS }
          );
          if (listRes.code === 0 && listRes.stdout.trim()) {
            const parsed = listRes.stdout
              .split(/\r?\n/)
              .map((line) => line.trim().split(/\s+/)[0] ?? '')
              .filter((token) => /^[a-z][a-z0-9_]*$/i.test(token));
            if (parsed.length > 0) {
              syncedApps = Array.from(new Set(parsed));
            }
          }
        } catch (err) {
          context.log('warning', `Could not sync site apps via list-apps: ${errorMessage(err)}`, 'apps');
        }

        const updatedSite = await dependencies.sites.update(site.id, { apps: syncedApps, status: 'ready' });
        
        if (options?.onCompleted && updatedSite) {
          try {
            await options.onCompleted(updatedSite);
          } catch (error) {
            context.log('warning', `Post-update site action failed: ${errorMessage(error)}`, 'apps');
          }
        }
        
        context.completeStep('apps', 'Site apps updated');
      } catch (error) {
        await cleanupFailedSiteAppUpdate(context);

        if (!context.signal.aborted) {
          context.log('error', `Failed to update site apps: ${errorMessage(error)}`, 'apps');
        }
        throw error;
      }
    },
  });
};
