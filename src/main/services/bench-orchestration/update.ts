import fs from 'node:fs';
import path from 'node:path';
import { execPromise, getBinaryPath } from '@frappe-local/main/utils';
import { checkAppFrappeCompatibility } from '@frappe-local/shared/core';
import type { AppCatalogItem, Bench, CustomAppItem, Site } from '@frappe-local/shared/domain';
import { IDLE_TIMEOUT_MS, MAX_WALL_CLOCK_MS, TASK_CANCELLABLE_AFTER_MS } from '@frappe-local/main/constants';
import { composeBenchArgs, composeExecArgs, getComposeProjectName } from '@frappe-local/main/utils/podman';
import { getTaskRunner, type TaskExecutionContext } from '../task-runner';
import { ensureRuntimeRunning, getLastRuntimeError, getRuntimeEnv } from '../runtime-service';
import { readBenchInstalledAppsMeta } from '../installed-app-reader';
import { findExistingAppFolder, resolveRequiredAppsOrder } from './apps';
import { restartBenchProcesses } from './utils';

const getAppSlug = (appId: string, customAppsList: readonly CustomAppItem[]): string => {
  const customApp = customAppsList.find((c) => c.id === appId || c.name === appId);
  return customApp ? customApp.name : appId;
};

export const orchestrateBenchUpdate = (
  bench: Bench,
  benchesRepo: { update: (id: string, input: Partial<Bench>) => Promise<Bench | null> },
  sitesRepo: { findAll: () => Promise<Site[]> },
  appCatalogRepo?: { findById?: (id: string) => Promise<AppCatalogItem | null> },
  customAppsRepo?: { findAll?: () => Promise<CustomAppItem[]> },
  targetApps?: readonly string[],
): void => {
  const runner = getTaskRunner();
  const isUpdateAll = !targetApps || targetApps.length === 0;
  const taskName = isUpdateAll
    ? `Update all apps on ${bench.name}`
    : `Update ${targetApps.join(', ')} on ${bench.name}`;

  runner.enqueue({
    name: taskName,
    resource: { type: 'bench', id: bench.id },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    run: async (context: TaskExecutionContext) => {
      const runtimeCmd = getBinaryPath('docker-compose');
      const runtimeEnv = await getRuntimeEnv();
      const projectName = getComposeProjectName(bench.id);

      // 1. Verify runtime
      context.startStep('ensure-runtime', 'Check runtime');
      const runtimeReady = await ensureRuntimeRunning((msg) => context.log('info', msg, 'ensure-runtime'));
      if (!runtimeReady) {
        throw new Error(getLastRuntimeError() || 'Podman runtime is not available.');
      }
      context.completeStep('ensure-runtime', 'Runtime is ready.');

      // 2. Plan update order (frappe first, then dependencies)
      context.startStep('resolve-order', 'Resolve updates');
      const customAppsList = customAppsRepo?.findAll ? await customAppsRepo.findAll() : [];
      const installedMetaBefore = readBenchInstalledAppsMeta(bench.path);
      const currentFrappeVersion = installedMetaBefore.frappe?.version ?? bench.frappeVersion;

      const requested = isUpdateAll
        ? Array.from(new Set(['frappe', ...(bench.apps ?? [])]))
        : Array.from(new Set(targetApps));

      const includeFrappe = requested.some((app) => app.trim().toLowerCase() === 'frappe');
      const nonFrappeRequested = requested.filter((app) => app.trim().toLowerCase() !== 'frappe');

      const resolvedNonFrappe = await resolveRequiredAppsOrder({
        requestedApps: nonFrappeRequested,
        installedApps: bench.apps ?? [],
        benchPath: bench.path,
        appCatalogRepo,
        customAppsList,
      });

      const updateOrder = [
        ...(includeFrappe ? ['frappe'] : []),
        ...resolvedNonFrappe,
      ];

      // Pre-flight compatibility check for single/targeted non-frappe updates
      if (!includeFrappe) {
        for (const appId of updateOrder) {
          const customApp = customAppsList.find((c) => c.id === appId || c.name === appId);
          const catalogItem = !customApp && appCatalogRepo?.findById
            ? await appCatalogRepo.findById(appId)
            : null;
          const appSlug = getAppSlug(appId, customAppsList);
          const branch = installedMetaBefore[appSlug]?.branch;
          const compat = checkAppFrappeCompatibility({
            benchFrappeVersion: currentFrappeVersion,
            targetBranch: branch,
            frappeCoreByBranch: customApp?.compatibility?.frappeCoreByBranch ?? catalogItem?.compatibility?.frappeCoreByBranch,
          });
          if (!compat.compatible) {
            throw new Error(
              `Cannot update "${appSlug}" (${branch ?? 'unknown'}): ${compat.reason}. Update Frappe first.`
            );
          }
        }
      }

      const updateSlugs = updateOrder.map((appId) => getAppSlug(appId, customAppsList));
      context.log('info', `Update order: ${updateSlugs.join(' → ')}`, 'resolve-order');
      context.completeStep('resolve-order', `Planned update for ${updateSlugs.length} app(s).`);

      // 3. Update each app sequentially with git pull --ff-only
      context.startStep('update-apps', `Update ${updateSlugs.length} app${updateSlugs.length === 1 ? '' : 's'}`);
      for (const [index, appSlug] of updateSlugs.entries()) {
        const resolvedFolder = process.platform === 'win32'
          ? appSlug
          : findExistingAppFolder(bench.path, appSlug) ?? appSlug;
        const appDir = path.join(bench.path, 'apps', resolvedFolder);
        if (process.platform === 'win32') {
          const checkRes = await execPromise(
            runtimeCmd,
            composeExecArgs(projectName, 'frappe', ['test', '-d', `apps/${resolvedFolder}`]),
            bench.path,
            undefined,
            runtimeEnv,
            { idleTimeout: 15_000, maxTimeout: 30_000 },
          );
          if (checkRes.code !== 0) {
            context.log('warning', `[${index + 1}/${updateSlugs.length}] Skipping ${appSlug}: directory apps/${resolvedFolder} not found in container.`, 'update-apps');
            continue;
          }
        } else if (!fs.existsSync(appDir)) {
          context.log('warning', `[${index + 1}/${updateSlugs.length}] Skipping ${appSlug}: directory apps/${resolvedFolder} not found.`, 'update-apps');
          continue;
        }

        context.log('info', `[${index + 1}/${updateSlugs.length}] Pulling latest changes for ${resolvedFolder}...`, 'update-apps');
        const pullArgs = composeExecArgs(projectName, 'frappe', ['git', '-C', `apps/${resolvedFolder}`, 'pull', '--ff-only']);
        const pullRes = await execPromise(
          runtimeCmd,
          pullArgs,
          bench.path,
          (out) => context.log('info', out, 'update-apps'),
          runtimeEnv,
          { idleTimeout: 5 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS },
        );
        if (pullRes.code !== 0) {
          throw new Error(
            `Failed to pull "${resolvedFolder}" with --ff-only (check for local changes or diverged history): ${pullRes.stderr || pullRes.stdout}`
          );
        }

        let hasPythonMeta = false;
        if (process.platform === 'win32') {
          const metaCheck = await execPromise(
            runtimeCmd,
            composeExecArgs(projectName, 'frappe', ['sh', '-c', 'test -f "$1/pyproject.toml" || test -f "$1/setup.py"', '_', `apps/${resolvedFolder}`]),
            bench.path,
            undefined,
            runtimeEnv,
            { idleTimeout: 15_000, maxTimeout: 30_000 },
          );
          hasPythonMeta = metaCheck.code === 0;
        } else {
          hasPythonMeta =
            fs.existsSync(path.join(appDir, 'pyproject.toml')) ||
            fs.existsSync(path.join(appDir, 'setup.py'));
        }
        if (hasPythonMeta) {
          context.log('info', `Refreshing Python package for ${resolvedFolder}...`, 'update-apps');
          const pipArgs = composeBenchArgs(projectName, ['pip', 'install', '-e', `apps/${resolvedFolder}`]);
          const pipRes = await execPromise(
            runtimeCmd,
            pipArgs,
            bench.path,
            (out) => context.log('info', out, 'update-apps'),
            runtimeEnv,
            { idleTimeout: 5 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS },
          );
          if (pipRes.code !== 0) {
            throw new Error(`Failed to refresh Python dependencies for "${resolvedFolder}": ${pipRes.stderr || pipRes.stdout}`);
          }
        }

        context.log('info', `Building assets for ${resolvedFolder}...`, 'update-apps');
        const buildArgs = composeBenchArgs(projectName, ['build', '--app', resolvedFolder]);
        const buildRes = await execPromise(
          runtimeCmd,
          buildArgs,
          bench.path,
          (out) => context.log('info', out, 'update-apps'),
          runtimeEnv,
          { idleTimeout: 10 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS },
        );
        if (buildRes.code !== 0) {
          context.log('warning', `Asset build reported an issue for ${resolvedFolder}: ${buildRes.stderr || buildRes.stdout}`, 'update-apps');
        }

        // Persist updated Frappe version immediately after frappe finishes so partial failures don't leave DB stale.
        if (appSlug === 'frappe') {
          const metaAfterFrappe = readBenchInstalledAppsMeta(bench.path);
          if (metaAfterFrappe.frappe?.version && metaAfterFrappe.frappe.version !== bench.frappeVersion) {
            await benchesRepo.update(bench.id, { frappeVersion: metaAfterFrappe.frappe.version });
          }
        }
      }

      // Sync detected Frappe version back to DB
      const installedMetaAfter = readBenchInstalledAppsMeta(bench.path);
      if (installedMetaAfter.frappe?.version && installedMetaAfter.frappe.version !== bench.frappeVersion) {
        await benchesRepo.update(bench.id, { frappeVersion: installedMetaAfter.frappe.version });
      }
      context.completeStep('update-apps', `Updated ${updateSlugs.length} app(s).`);

      // 4. Migrate ready sites on this bench
      context.startStep('migrate-sites', 'Migrate sites');
      const allSites = await sitesRepo.findAll();
      const readySites = allSites.filter((s) => s.benchId === bench.id && s.status === 'ready');
      for (const site of readySites) {
        context.log('info', `Migrating site ${site.name}...`, 'migrate-sites');
        const migrateArgs = composeBenchArgs(projectName, ['--site', site.name, 'migrate']);
        const migrateRes = await execPromise(
          runtimeCmd,
          migrateArgs,
          bench.path,
          (out) => context.log('info', out, 'migrate-sites'),
          runtimeEnv,
          { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS },
        );
        if (migrateRes.code !== 0) {
          throw new Error(`Migration failed for site "${site.name}": ${(migrateRes.stderr || migrateRes.stdout || `exit code ${migrateRes.code}`).trim()}`);
        }
      }
      context.completeStep('migrate-sites', `Migrated ${readySites.length} site(s).`);

      // 5. Restart bench processes if bench was running
      if (bench.status === 'running') {
        await restartBenchProcesses(
          {
            projectName,
            benchPath: bench.path,
            runtimeCmd,
            runtimeEnv,
          },
          context,
        );
      }
    },
  });
};
