import { DEFAULT_HTTP_PORT, execPromise, getBinaryPath } from '@frappe-local/main/utils';
import { checkAppFrappeCompatibility, errorMessage } from '@frappe-local/shared/core';
import path from 'node:path';
import fs from 'node:fs';
import { getTaskRunner, type TaskExecutionContext } from '../task-runner';
import { ensureRuntimeRunning, getRuntimeEnv, getLastRuntimeError } from '../runtime-service';
import type { AppCatalogItem, Bench, CreateCustomAppInput, CustomAppItem } from '@frappe-local/shared/domain';
import { extractRequiredApps, getRemoteBranches } from '@lubusin/frappe-extract';
import { bundledGitRunner, extractGithubAppMetadata } from '../custom-app-extractor';
import { readInstalledAppMeta } from '../installed-app-reader';
import { IDLE_TIMEOUT_MS, MAX_WALL_CLOCK_MS, QUICK_IDLE_TIMEOUT_MS, QUICK_MAX_TIMEOUT_MS, TASK_CANCELLABLE_AFTER_MS } from '@frappe-local/main/constants';
import { benchComposeArgs, composeBenchArgs, composeExecArgs, ensureBenchComposeWritten, getBenchComposePath, getComposeProjectName } from '@frappe-local/main/utils/podman';
import {
  resolveBenchBranch,
  resolveCatalogBranch,
  cleanupBenchAppArtifacts,
  updateContainerAppsTxt,
  ensureBenchProcfile,
  getLocalAppVolumes,
  getAppDelta,
  ensureBenchDevcontainer,
  ensureBenchSocketioPort
} from './utils';

const extractGithubOwner = (source?: string): string | null => {
  if (!source) return null;
  const trimmed = source.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  const httpsMatch = trimmed.match(/^https?:\/\/github\.com\/([^/]+)\/[^/]+$/i);
  if (httpsMatch?.[1]) return httpsMatch[1];
  const sshMatch = trimmed.match(/^git@github\.com:([^/]+)\/[^/]+$/i);
  if (sshMatch?.[1]) return sshMatch[1];
  return null;
};

const inferRequiredAppRepoUrls = (dep: string, requiredBySource?: string): string[] => {
  const trimmed = dep.trim();
  if (/^https?:\/\//i.test(trimmed) || /^git@/i.test(trimmed)) {
    return [trimmed];
  }
  if (/^[a-z\d_.-]+\/[a-z\d_.-]+$/i.test(trimmed)) {
    return [`https://github.com/${trimmed.replace(/\.git$/i, '')}`];
  }
  const urls: string[] = [];
  const owner = extractGithubOwner(requiredBySource);
  if (owner && owner.toLowerCase() !== 'frappe') {
    urls.push(`https://github.com/${owner}/${trimmed}`);
  }
  urls.push(`https://github.com/frappe/${trimmed}`);
  return urls;
};

export const readDiskRequiredApps = (benchPath: string | undefined, appSlug: string): string[] => {
  if (!benchPath) return [];
  const candidates = [
    path.join(benchPath, 'apps', appSlug, appSlug, 'hooks.py'),
    path.join(benchPath, 'apps', appSlug, 'hooks.py'),
  ];
  for (const hooksPath of candidates) {
    if (fs.existsSync(hooksPath)) {
      try {
        return extractRequiredApps(fs.readFileSync(hooksPath, 'utf8'));
      } catch {
        return [];
      }
    }
  }
  return [];
};

const extractRepoFolderName = (source: string): string | null => {
  const clean = source.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  const segments = clean.split(/[/:]/).filter(Boolean);
  const last = segments[segments.length - 1];
  return last ? last.trim() : null;
};

const normalizeRequiredAppSlug = (dep: string): string => {
  const trimmed = dep.trim();
  if (trimmed.includes('/') || trimmed.includes(':')) {
    return (extractRepoFolderName(trimmed) ?? trimmed).toLowerCase();
  }
  return trimmed.toLowerCase();
};

const findCustomAppByIdOrName = (
  customAppsList: readonly CustomAppItem[],
  idOrName: string
): CustomAppItem | undefined => {
  const normalized = idOrName.trim().toLowerCase();
  const slug = normalizeRequiredAppSlug(idOrName);
  return customAppsList.find(
    (candidate) =>
      candidate.id.toLowerCase() === normalized ||
      candidate.name.toLowerCase() === normalized ||
      candidate.name.toLowerCase() === slug
  );
};

export const resolveRequiredAppsOrder = async (options: {
  requestedApps: readonly string[];
  installedApps?: readonly string[];
  benchPath?: string;
  appCatalogRepo?: { findById?: (id: string) => Promise<AppCatalogItem | null> };
  customAppsList: readonly CustomAppItem[];
  onMissingRequiredApp?: (dep: string, requiredBy: string, requiredBySource?: string) => Promise<CustomAppItem | null>;
}): Promise<string[]> => {
  const { requestedApps, installedApps = [], benchPath, appCatalogRepo, customAppsList, onMissingRequiredApp } = options;

  const mutableCustomApps = [...customAppsList];
  const installedSet = new Set<string>(['frappe']);
  for (const app of installedApps) {
    installedSet.add(normalizeRequiredAppSlug(app));
  }

  const ordered: string[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();

  const visit = async (appId: string, requiredBy?: string, requiredBySource?: string): Promise<void> => {
    const normalized = normalizeRequiredAppSlug(appId);
    if (!normalized || normalized === 'frappe' || visited.has(normalized) || visiting.has(normalized)) {
      return;
    }

    let customApp = findCustomAppByIdOrName(mutableCustomApps, appId);
    const catalogItem = !customApp && appCatalogRepo?.findById
      ? (await appCatalogRepo.findById(appId)) ?? (normalized !== appId.trim().toLowerCase() ? await appCatalogRepo.findById(normalized) : null)
      : null;

    if (requiredBy && !customApp && !catalogItem && onMissingRequiredApp) {
      const added = await onMissingRequiredApp(appId, requiredBy, requiredBySource);
      if (added) {
        mutableCustomApps.push(added);
        customApp = added;
      }
    }

    if (requiredBy && !customApp && !catalogItem) {
      throw new Error(
        `Missing required app "${appId}" (required by "${requiredBy}"). Could not add it automatically — please add "${appId}" to My Apps first, then try again.`
      );
    }

    const canonicalKey = customApp ? customApp.id.toLowerCase() : normalized;
    const slugKey = customApp ? customApp.name.toLowerCase() : normalized;
    if (visited.has(canonicalKey)) return;

    visiting.add(normalized);
    visiting.add(canonicalKey);

    const storedRequired = customApp?.requiredApps ?? catalogItem?.requiredApps ?? [];
    const diskRequired = readDiskRequiredApps(benchPath, customApp?.name ?? catalogItem?.id ?? normalized);
    const requiredApps = Array.from(new Set([...storedRequired, ...diskRequired]));
    const parentSource = customApp?.source ?? catalogItem?.source;
    for (const dep of requiredApps) {
      const depNormalized = normalizeRequiredAppSlug(dep);
      if (!depNormalized || depNormalized === 'frappe') continue;
      if (installedSet.has(depNormalized)) continue;
      await visit(dep, customApp?.name ?? catalogItem?.id ?? appId, parentSource);
    }

    visiting.delete(normalized);
    visiting.delete(canonicalKey);
    visited.add(normalized);
    visited.add(canonicalKey);
    visited.add(slugKey);

    // Avoid re-installing dependencies that are already present on the bench
    if (requiredBy && (installedSet.has(canonicalKey) || installedSet.has(slugKey))) {
      return;
    }

    ordered.push(customApp ? customApp.id : (catalogItem?.id ?? appId));
  };

  for (const app of requestedApps) {
    await visit(app);
  }

  return ordered;
};

export type AppDependencyConflict = {
  readonly appId: string;
  readonly appName: string;
  readonly requiredBy: string[];
};

export const findDependentApps = async (options: {
  removingApps: readonly string[];
  remainingApps: readonly string[];
  benchPath?: string;
  appCatalogRepo?: { findById?: (id: string) => Promise<AppCatalogItem | null> };
  customAppsList: readonly CustomAppItem[];
}): Promise<AppDependencyConflict[]> => {
  const { removingApps, remainingApps, benchPath, appCatalogRepo, customAppsList } = options;
  if (removingApps.length === 0 || remainingApps.length === 0) {
    return [];
  }

  const resolveSlugAndLabel = async (appId: string): Promise<{ slug: string; label: string; source?: string; storedRequired: string[] }> => {
    const customApp = findCustomAppByIdOrName(customAppsList, appId);
    if (customApp) {
      return {
        slug: normalizeRequiredAppSlug(customApp.name),
        label: customApp.title || customApp.name,
        source: customApp.source,
        storedRequired: customApp.requiredApps ?? [],
      };
    }
    const normalized = normalizeRequiredAppSlug(appId);
    const catalogItem = appCatalogRepo?.findById
      ? (await appCatalogRepo.findById(appId)) ?? (normalized !== appId.trim().toLowerCase() ? await appCatalogRepo.findById(normalized) : null)
      : null;
    return {
      slug: normalizeRequiredAppSlug(catalogItem?.id ?? appId),
      label: catalogItem?.name ?? appId,
      source: catalogItem?.source,
      storedRequired: catalogItem?.requiredApps ?? [],
    };
  };

  const remainingDeps: Array<{ slug: string; label: string; deps: Set<string> }> = [];
  for (const app of remainingApps) {
    if (normalizeRequiredAppSlug(app) === 'frappe') continue;
    const resolved = await resolveSlugAndLabel(app);
    const installedFolder = (benchPath ? findExistingAppFolder(benchPath, resolved.slug, resolved.source) : null) ?? resolved.slug;
    const diskRequired = readDiskRequiredApps(benchPath, installedFolder);
    const deps = new Set(
      [...resolved.storedRequired, ...diskRequired]
        .map(normalizeRequiredAppSlug)
        .filter((dep) => dep && dep !== 'frappe' && dep !== resolved.slug)
    );
    if (deps.size > 0) {
      remainingDeps.push({ slug: resolved.slug, label: resolved.label, deps });
    }
  }

  const conflicts: AppDependencyConflict[] = [];
  for (const target of removingApps) {
    const resolved = await resolveSlugAndLabel(target);
    if (resolved.slug === 'frappe') continue;
    const requiredBy = remainingDeps
      .filter((entry) => entry.deps.has(resolved.slug))
      .map((entry) => entry.label);
    if (requiredBy.length > 0) {
      conflicts.push({
        appId: target,
        appName: resolved.label,
        requiredBy: Array.from(new Set(requiredBy)),
      });
    }
  }

  return conflicts;
};

const readBenchInstalledFrappeVersion = (benchPath: string, fallback: string): string =>
  readInstalledAppMeta(path.join(benchPath, 'apps', 'frappe'), 'frappe')?.version ?? fallback;

const isInstalledAppDirectory = (appFolderPath: string, appSlug: string): boolean => {
  if (!fs.existsSync(appFolderPath)) return false;
  return (
    fs.existsSync(path.join(appFolderPath, 'pyproject.toml')) ||
    fs.existsSync(path.join(appFolderPath, 'setup.py')) ||
    fs.existsSync(path.join(appFolderPath, appSlug, 'hooks.py'))
  );
};

export const findExistingAppFolder = (benchPath: string, appSlug: string, source?: string): string | null => {
  const candidates = new Set<string>([appSlug]);
  if (source) {
    const repoName = extractRepoFolderName(source);
    if (repoName) {
      candidates.add(repoName);
      candidates.add(repoName.replace(/-/g, '_'));
    }
  }
  for (const name of candidates) {
    const folder = path.join(benchPath, 'apps', name);
    if (isInstalledAppDirectory(folder, appSlug) || isInstalledAppDirectory(folder, name)) {
      return name;
    }
  }
  return null;
};

export const autoAddMissingRequiredApp = async (options: {
  dep: string;
  requiredBy: string;
  requiredBySource?: string;
  benchBranch?: string;
  customAppsRepo?: { create?: (input: CreateCustomAppInput) => Promise<CustomAppItem> };
  customAppsList: CustomAppItem[];
  onLog?: (level: 'info' | 'warning', message: string) => void;
}): Promise<CustomAppItem | null> => {
  const { dep, requiredBy, requiredBySource, benchBranch, customAppsRepo, customAppsList, onLog } = options;
  if (!customAppsRepo?.create) return null;

  const candidateUrls = inferRequiredAppRepoUrls(dep, requiredBySource);
  for (const repoUrl of candidateUrls) {
    onLog?.(
      'info',
      `Required app "${dep}" (needed by "${requiredBy}") not found in catalog or My Apps. Attempting to add from ${repoUrl}...`,
    );
    try {
      let preferredBranch: string | undefined;
      if (benchBranch) {
        try {
          const remoteBranches = await getRemoteBranches(repoUrl, bundledGitRunner);
          if (remoteBranches.includes(benchBranch)) {
            preferredBranch = benchBranch;
          }
        } catch {
          // Non-fatal: fall back to extracted branch metadata
        }
      }

      const metadata = await extractGithubAppMetadata(repoUrl);
      const existing = customAppsList.find(
        (c) => c.name.toLowerCase() === metadata.name.toLowerCase()
      );
      if (existing) {
        onLog?.('info', `Required app "${existing.title || existing.name}" already exists in My Apps.`);
        return existing;
      }

      const installBranches = {
        ...(metadata.installBranches ?? {}),
        ...(preferredBranch && !metadata.installBranches?.[preferredBranch]
          ? { [preferredBranch]: preferredBranch }
          : {}),
      };
      const branch = preferredBranch ?? metadata.branch;

      const created = await customAppsRepo.create({
        name: metadata.name,
        title: metadata.title,
        description: metadata.description || '',
        type: 'github',
        source: repoUrl,
        branch,
        license: metadata.license,
        requiredApps: metadata.requiredApps,
        installBranches: Object.keys(installBranches).length > 0 ? installBranches : undefined,
        releases: metadata.releases,
        compatibility: metadata.compatibility,
        icon: metadata.icon,
      });
      customAppsList.push(created);
      onLog?.('info', `Added required app "${created.title || created.name}" (${branch ?? 'default'}) to My Apps.`);
      return created;
    } catch (err) {
      onLog?.(
        'warning',
        `Could not automatically add required app "${dep}" from ${repoUrl}: ${errorMessage(err)}`,
      );
    }
  }

  return null;
};

export const fetchBenchApps = async (
  context: TaskExecutionContext,
  options: {
    stepId: string;
    stepStartDesc: string;
    stepCompleteDesc: string;
    apps: readonly string[];
    bench: Bench;
    appCatalogRepo?: { findById?: (id: string) => Promise<AppCatalogItem | null> };
    customAppsRepo?: {
      findAll?: () => Promise<CustomAppItem[]>;
      create?: (input: CreateCustomAppInput) => Promise<CustomAppItem>;
    };
    projectName: string;
    runtimeCmd: string;
    runtimeEnv: NodeJS.ProcessEnv;
    onAttemptedInstall: (app: string) => void;
    overwriteApps?: readonly string[];
  }
): Promise<string[]> => {
  if (options.apps.length === 0) return [];

  const { stepId, stepStartDesc, stepCompleteDesc, apps, bench, appCatalogRepo, customAppsRepo, projectName, runtimeCmd, runtimeEnv, onAttemptedInstall, overwriteApps = [] } = options;
  const overwriteSet = new Set(overwriteApps.map((id) => id.trim().toLowerCase()));

  context.startStep(stepId, stepStartDesc);

  const appsTxtPath = path.join(bench.path, 'sites', 'apps.txt');
  const containerEnv = { projectName, runtimeCmd, runtimeEnv };
  if (process.platform === 'win32') {
    await updateContainerAppsTxt(bench.path, containerEnv, 'normalize').catch(() => undefined);
  } else if (fs.existsSync(appsTxtPath)) {
    try {
      const existing = fs.readFileSync(appsTxtPath, 'utf8');
      if (existing.length > 0 && !existing.endsWith('\n') && !existing.endsWith('\r')) {
        fs.writeFileSync(appsTxtPath, `${existing}\n`, 'utf8');
      }
    } catch {
      // ignore
    }
  }

  const benchBranch = resolveBenchBranch(bench.frappeVersion);
  const benchInstalledFrappeVersion = readBenchInstalledFrappeVersion(bench.path, bench.frappeVersion);

  const customAppsList = customAppsRepo?.findAll ? await customAppsRepo.findAll() : [];

  const resolvedApps = await resolveRequiredAppsOrder({
    requestedApps: apps,
    installedApps: bench.apps ?? [],
    benchPath: bench.path,
    appCatalogRepo,
    customAppsList,
    onMissingRequiredApp: customAppsRepo?.create
      ? (dep, requiredBy, requiredBySource) =>
          autoAddMissingRequiredApp({
            dep,
            requiredBy,
            requiredBySource,
            benchBranch,
            customAppsRepo,
            customAppsList,
            onLog: (level, message) => context.log(level, message, stepId),
          })
      : undefined,
  });

  if (resolvedApps.length > apps.length) {
    context.log('info', `Resolved required app dependencies: ${resolvedApps.join(', ')}`, stepId);
  }

  const allTargetApps = Array.from(new Set([...(bench.apps ?? []), ...resolvedApps]));
  const localVolumes = await getLocalAppVolumes(allTargetApps, customAppsRepo);
  if (localVolumes.length > 0) {
    context.log('info', 'Ensuring local custom app volumes are mounted into the bench container...', stepId);
    let shareSshKeys = true;
    try {
      const existingCompose = fs.readFileSync(getBenchComposePath(bench.path), 'utf8');
      shareSshKeys = existingCompose.includes('/.ssh:ro');
    } catch {
      // ignore
    }
    const composePath = ensureBenchComposeWritten(
      bench.path,
      bench.frappeVersion,
      bench.httpPort ?? DEFAULT_HTTP_PORT,
      shareSshKeys,
      localVolumes
    );
    const commonArgs = benchComposeArgs(projectName, composePath);
    const serviceResult = await execPromise(
      runtimeCmd,
      [...commonArgs, 'up', '-d', '--force-recreate', '--remove-orphans', 'frappe'],
      bench.path,
      (out) => context.log('info', out, stepId),
      runtimeEnv,
      { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
    );
    if (serviceResult.code !== 0) {
      throw new Error(`Could not update container mounts for local apps: ${serviceResult.stderr || serviceResult.stdout}`);
    }
    await ensureBenchDevcontainer(bench.path, context, stepId, undefined, bench.id);
  }

  const queue = [...resolvedApps];
  const knownKeys = new Set<string>(['frappe']);
  for (const existing of bench.apps ?? []) {
    knownKeys.add(existing.trim().toLowerCase());
    knownKeys.add(normalizeRequiredAppSlug(existing));
  }
  for (const id of resolvedApps) {
    knownKeys.add(id.toLowerCase());
    knownKeys.add(normalizeRequiredAppSlug(id));
    const matched = customAppsList.find((c) => c.id === id || c.name === id);
    if (matched) {
      knownKeys.add(matched.id.toLowerCase());
      knownKeys.add(matched.name.toLowerCase());
    }
  }

  for (let index = 0; index < queue.length; index++) {
    const app = queue[index]!;
    // Check if it's a custom app
    const customApp = customAppsList.find((candidate) => candidate.id === app || candidate.name === app);
    const appSlug = customApp ? customApp.name : app;
    let appSourceForDiscovery: string | undefined = customApp?.source;
    let getAppArgs: string[] = [];

    if (customApp) {
      if (customApp.type === 'local') {
        onAttemptedInstall(appSlug);
        context.log('info', `[${index + 1}/${queue.length}] Installing local app ${appSlug}`, stepId);
        // We use pip install -e and yarn install in the app folder
        const pipArgs = composeExecArgs(projectName, 'frappe', ['bench', 'pip', 'install', '-e', `apps/${appSlug}`]);
        const pipResult = await execPromise(runtimeCmd, pipArgs, bench.path, (out: string) => context.log('info', out, stepId), runtimeEnv, { idleTimeout: 5 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS });
        if (pipResult.code !== 0) {
          const detail = (pipResult.stderr || pipResult.stdout || `exit code ${pipResult.code}`).trim();
          throw new Error(`Failed to pip install local app ${appSlug}: ${detail}`);
        }

        // Add to apps.txt reliably via Node filesystem BEFORE building
        try {
          if (process.platform === 'win32') {
            await updateContainerAppsTxt(bench.path, containerEnv, 'add', appSlug);
          } else {
            const existingApps = fs.existsSync(appsTxtPath) ? fs.readFileSync(appsTxtPath, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean) : [];
            if (!existingApps.includes(appSlug)) {
              fs.writeFileSync(appsTxtPath, `${[...existingApps, appSlug].join('\n')}\n`, 'utf8');
            }
          }
        } catch (err) {
          context.log('warning', `Could not update apps.txt for ${appSlug}: ${errorMessage(err)}`, stepId);
        }

        // Try yarn install and build if package.json exists in root or frontend/ directory
        const yarnScript = [
          'app_dir="/workspace/apps/$1"',
          'if [ -f "$app_dir/package.json" ]; then (cd "$app_dir" && yarn install && (yarn build || true)) || exit $?; fi',
          'if [ -f "$app_dir/frontend/package.json" ]; then (cd "$app_dir/frontend" && yarn install && yarn build) || exit $?; fi',
        ].join('; ');
        const yarnArgs = composeExecArgs(projectName, 'frappe', ['sh', '-c', yarnScript, '_', appSlug]);
        const yarnRes = await execPromise(runtimeCmd, yarnArgs, bench.path, (out: string) => context.log('info', out, stepId), runtimeEnv, { idleTimeout: 10 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS });
        if (yarnRes.code !== 0) {
          context.log('warning', `Frontend build reported an issue for local app ${appSlug}: ${(yarnRes.stderr || yarnRes.stdout || `exit code ${yarnRes.code}`).trim()}`, stepId);
        }

        // Build standard Frappe assets (public/js, public/css) for local app
        context.log('info', `Building standard assets for local app ${appSlug}...`, stepId);
        const buildArgs = composeBenchArgs(projectName, ['build', '--app', appSlug]);
        const buildRes = await execPromise(runtimeCmd, buildArgs, bench.path, (out: string) => context.log('info', out, stepId), runtimeEnv, { idleTimeout: 10 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS });
        if (buildRes.code !== 0) {
          context.log('warning', `Failed to build standard assets for local app ${appSlug}: ${buildRes.stderr}`, stepId);
        }
        continue;
      } else {
        // GitHub Custom App
        const appSource = customApp.source;
        const shouldOverwrite = overwriteSet.has(app.toLowerCase()) || overwriteSet.has(appSlug.toLowerCase()) || overwriteSet.has(customApp.id.toLowerCase());
        const existingFolder = findExistingAppFolder(bench.path, appSlug, appSource);
        if (existingFolder && !shouldOverwrite) {
          context.log('info', `[${index + 1}/${queue.length}] App ${appSlug} already exists in bench (apps/${existingFolder}), skipping get-app.`, stepId);
          continue;
        }
        const mappedBranch =
          customApp.installBranches?.[benchBranch] ??
          customApp.installBranches?.[bench.frappeVersion.trim().toLowerCase()];

        let appBranch = mappedBranch;
        if (!appBranch) {
          try {
            const remoteBranches = await getRemoteBranches(appSource, bundledGitRunner);
            if (remoteBranches.includes(benchBranch)) {
              appBranch = benchBranch;
            } else if (remoteBranches.includes('main')) {
              appBranch = 'main';
            } else if (remoteBranches.includes('master')) {
              appBranch = 'master';
            } else if (customApp.branch && remoteBranches.includes(customApp.branch)) {
              appBranch = customApp.branch;
            } else if (remoteBranches[0]) {
              appBranch = remoteBranches[0];
            }
          } catch {
            // Fall back to stored branch if remote listing fails
          }
        }
        appBranch = appBranch ?? customApp.branch ?? benchBranch;
        const compat = checkAppFrappeCompatibility({
          benchFrappeVersion: benchInstalledFrappeVersion,
          targetBranch: appBranch,
          frappeCoreByBranch: customApp.compatibility?.frappeCoreByBranch,
        });
        if (!compat.compatible) {
          throw new Error(
            `Cannot install "${appSlug}" (${appBranch}): ${compat.reason}. Update Frappe on this bench or use a compatible branch.`
          );
        }
        context.log('info', `[${index + 1}/${queue.length}] Fetching custom app ${appSlug} via bench get-app (${appBranch}${shouldOverwrite ? ', overwrite' : ''})`, stepId);
        onAttemptedInstall(appSlug);
        getAppArgs = ['get-app', ...(shouldOverwrite ? ['--overwrite'] : []), '--branch', appBranch, appSource];
      }
    } else {
      // Standard catalog app
      const catalogItem = appCatalogRepo?.findById ? await appCatalogRepo.findById(app) : null;
      const appSource = catalogItem?.source?.trim() || app;
      appSourceForDiscovery = appSource;
      const shouldOverwrite = overwriteSet.has(app.toLowerCase()) || overwriteSet.has(appSlug.toLowerCase());
      const existingFolder = findExistingAppFolder(bench.path, appSlug, appSource);
      if (existingFolder && !shouldOverwrite) {
        context.log('info', `[${index + 1}/${queue.length}] App ${appSlug} already exists in bench (apps/${existingFolder}), skipping get-app.`, stepId);
        continue;
      }
      const appBranch = resolveCatalogBranch(catalogItem, bench.frappeVersion) ?? benchBranch;
      const compat = checkAppFrappeCompatibility({
        benchFrappeVersion: benchInstalledFrappeVersion,
        targetBranch: appBranch,
        frappeCoreByBranch: catalogItem?.compatibility?.frappeCoreByBranch,
      });
      if (!compat.compatible) {
        throw new Error(
          `Cannot install "${appSlug}" (${appBranch}): ${compat.reason}. Update Frappe on this bench or use a compatible branch.`
        );
      }

      context.log('info', `[${index + 1}/${queue.length}] Fetching app ${app} via bench get-app (${appBranch}${shouldOverwrite ? ', overwrite' : ''})`, stepId);
      onAttemptedInstall(appSlug);
      getAppArgs = ['get-app', ...(shouldOverwrite ? ['--overwrite'] : []), '--branch', appBranch, appSource];
    }

    const args = composeBenchArgs(projectName, getAppArgs);
    let result;
    try {
      try {
        result = await execPromise(
          runtimeCmd,
          args,
          bench.path,
          (out: string) => context.log('info', out, stepId),
          runtimeEnv,
          { idleTimeout: 30 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS }
        );
      } catch (error) {
        if (!errorMessage(error).includes('Command timed out')) {
          throw error;
        }

        context.log('warning', `Fetching app ${app} timed out. Retrying once.`, stepId);
        result = await execPromise(
          runtimeCmd,
          args,
          bench.path,
          (out: string) => context.log('info', out, stepId),
          runtimeEnv,
          { idleTimeout: 30 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS }
        );
      }

      if (result.code !== 0) {
        throw new Error(`Failed to fetch app ${app}: ${result.stderr}`);
      }
    } catch (error) {
      context.log('warning', `Cleaning up failed installation of app: ${appSlug}`, stepId);
      try {
        if (process.platform === 'win32') {
          await cleanupBenchAppArtifacts(bench.path, [appSlug], context, stepId, containerEnv);
        } else {
          const appFolderPath = path.join(bench.path, 'apps', appSlug);
          if (fs.existsSync(appFolderPath)) {
            fs.rmSync(appFolderPath, { recursive: true, force: true });
          }

          if (fs.existsSync(appsTxtPath)) {
            const appSlugLower = appSlug.toLowerCase();
            const existingApps = fs.readFileSync(appsTxtPath, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const filteredApps = existingApps.filter((a) => a.toLowerCase() !== appSlugLower);
            fs.writeFileSync(appsTxtPath, filteredApps.length > 0 ? `${filteredApps.join('\n')}\n` : '', 'utf8');
          }
        }
      } catch (cleanupErr) {
        context.log('warning', `Failed to clean up app ${appSlug}: ${cleanupErr}`, stepId);
      }
      throw error;
    }

    // Re-check hooks.py on disk after cloning in case stored metadata was missing or stale
    // (e.g. a custom app added before required_apps extraction existed).
    const clonedFolder = findExistingAppFolder(bench.path, appSlug, appSourceForDiscovery) ?? appSlug;
    const diskRequired = readDiskRequiredApps(bench.path, clonedFolder);
    const missingDiskDeps = diskRequired.filter((dep) => {
      const depSlug = normalizeRequiredAppSlug(dep);
      if (!depSlug || depSlug === 'frappe') return false;
      if (knownKeys.has(depSlug) || knownKeys.has(dep.trim().toLowerCase())) return false;
      return !findExistingAppFolder(bench.path, depSlug);
    });

    if (missingDiskDeps.length > 0) {
      const discovered = await resolveRequiredAppsOrder({
        requestedApps: missingDiskDeps,
        installedApps: Array.from(knownKeys),
        benchPath: bench.path,
        appCatalogRepo,
        customAppsList,
        onMissingRequiredApp: customAppsRepo?.create
          ? (dep, requiredBy, requiredBySource) =>
              autoAddMissingRequiredApp({
                dep,
                requiredBy: requiredBy || appSlug,
                requiredBySource,
                benchBranch,
                customAppsRepo,
                customAppsList,
                onLog: (level, message) => context.log(level, message, stepId),
              })
          : undefined,
      });

      const toEnqueue = discovered.filter((depId) => {
        const depSlug = normalizeRequiredAppSlug(depId);
        return !knownKeys.has(depId.toLowerCase()) && !knownKeys.has(depSlug);
      });

      if (toEnqueue.length > 0) {
        context.log(
          'info',
          `Discovered required app dependencies for ${appSlug} on disk: ${toEnqueue.join(', ')}`,
          stepId,
        );
        for (const depId of toEnqueue) {
          knownKeys.add(depId.toLowerCase());
          knownKeys.add(normalizeRequiredAppSlug(depId));
          const matched = customAppsList.find((c) => c.id === depId || c.name === depId);
          if (matched) {
            knownKeys.add(matched.id.toLowerCase());
            knownKeys.add(matched.name.toLowerCase());
          }
          queue.push(depId);
        }
      }
    }
  }

  context.completeStep(stepId, stepCompleteDesc);

  if (process.platform === 'win32') {
    return updateContainerAppsTxt(bench.path, containerEnv, 'normalize')
      .then((containerApps) => containerApps.length > 0 ? containerApps : allTargetApps)
      .catch(() => allTargetApps);
  }

  if (fs.existsSync(appsTxtPath)) {
    try {
      const existing = fs.readFileSync(appsTxtPath, 'utf8');
      return existing.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    } catch {
      // fallback
    }
  }

  // fallback if apps.txt read fails
  return allTargetApps;
};


/**
 * Main orchestration logic for creating a new Bench.
 * Handles configuration generation, docker-compose bringing up containers,
 * installing the selected apps, and updating the database state.
 */
export const orchestrateBenchAppChanges = (
  bench: Bench,
  benchesRepo: { update: (id: string, payload: Partial<Bench>) => Promise<Bench | null> },
  appCatalogRepo: { findById?: (id: string) => Promise<AppCatalogItem | null> } | undefined,
  customAppsRepo: { findAll?: () => Promise<CustomAppItem[]>; create?: (input: CreateCustomAppInput) => Promise<CustomAppItem> } | undefined,
  shareSshKeys: boolean = false,
  previousApps: readonly string[],
  nextApps: readonly string[],
  overwriteApps?: readonly string[]
): void => {
  const taskRunner = getTaskRunner();
  const delta = getAppDelta(previousApps, nextApps);

  if (delta.install.length === 0 && delta.remove.length === 0) {
    return;
  }

  const appName = delta.install[0] || delta.remove[0] || 'apps';
  const actionVerb = delta.install.length > 0 ? 'Get' : 'Remove';

  let attemptedInstallAppIds: string[] = [];
  let cleanupCompleted = false;
  let recoveryEnv: {
    command: string;
    projectName: string;
    runtimeEnv: NodeJS.ProcessEnv;
  } | null = null;

  const cleanupFailedBenchAppInstall = async (context: TaskExecutionContext) => {
    if (cleanupCompleted) return;
    cleanupCompleted = true;
    const appsToRollback = [...attemptedInstallAppIds];
    attemptedInstallAppIds = [];
    if (appsToRollback.length > 0) {
      try {
        if (!context.signal.aborted) {
          context.startStep('rollback-apps', 'Rollback apps');
        }

        if (recoveryEnv) {
          for (const app of appsToRollback) {
            const uninstallResult = await execPromise(
              recoveryEnv.command,
              composeBenchArgs(recoveryEnv.projectName, ['pip', 'uninstall', '-y', app]),
              bench.path,
              context.signal.aborted
                ? undefined
                : (out) => context.log('info', out, 'rollback-apps'),
              recoveryEnv.runtimeEnv,
              { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
            );

            if (uninstallResult.code !== 0 && !context.signal.aborted) {
              context.log(
                'warning',
                `Could not uninstall partial Python package ${app}: ${uninstallResult.stderr || uninstallResult.stdout || `exit code ${uninstallResult.code}`
                }`,
                'rollback-apps'
              );
            }
          }
        }

        await cleanupBenchAppArtifacts(
          bench.path,
          appsToRollback,
          context.signal.aborted ? { log: () => undefined } : context,
          'rollback-apps',
          recoveryEnv ? { projectName: recoveryEnv.projectName, runtimeCmd: recoveryEnv.command, runtimeEnv: recoveryEnv.runtimeEnv } : undefined
        );

        if (recoveryEnv) {
          const rebuildResult = await execPromise(
            recoveryEnv.command,
            composeBenchArgs(recoveryEnv.projectName, ['build']),
            bench.path,
            context.signal.aborted
              ? undefined
              : (out) => context.log('info', out, 'rollback-apps'),
            recoveryEnv.runtimeEnv,
            { idleTimeout: 30 * 60 * 1000, maxTimeout: MAX_WALL_CLOCK_MS, signal: null }
          );

          if (rebuildResult.code !== 0 && !context.signal.aborted) {
            context.log(
              'warning',
              `Could not rebuild remaining bench assets: ${rebuildResult.stderr || rebuildResult.stdout || `exit code ${rebuildResult.code}`
              }`,
              'rollback-apps'
            );
          }
        }

        if (!context.signal.aborted) {
          context.completeStep('rollback-apps', 'Bench restored after failed app installation');
        }
      } catch (cleanupError) {
        if (!context.signal.aborted) {
          context.log('error', `Failed to restore bench state: ${errorMessage(cleanupError)}`, 'rollback-apps');
        }
      }
    }

    // Explicitly revert the DB state to the existing apps to ensure the UI removes the failed app
    try {
      await benchesRepo.update(bench.id, { apps: [...previousApps] });
    } catch (dbCleanupError) {
      context.log('warning', `Failed to revert bench apps in DB: ${errorMessage(dbCleanupError)}`, 'apps');
    }
  };

  taskRunner.enqueue({
    name: `${actionVerb} app ${appName} on ${bench.name}`,
    resource: { type: 'bench', id: bench.id },
    cancellable: false,
    cancellableAfterMs: TASK_CANCELLABLE_AFTER_MS,
    onCancel: async (context) => {
      context.log('info', 'Cancelling app installation and cleaning up partial state...', 'rollback-apps');
      await cleanupFailedBenchAppInstall(context);
    },
    run: async (context) => {
      try {
        if (bench.status !== 'running') {
          throw new Error(`Bench ${bench.name} must be running before installed apps can be changed.`);
        }

        if (delta.remove.length > 0) {
          const customAppsList = customAppsRepo?.findAll ? await customAppsRepo.findAll() : [];
          const conflicts = await findDependentApps({
            removingApps: delta.remove,
            remainingApps: nextApps,
            benchPath: bench.path,
            appCatalogRepo,
            customAppsList,
          });
          if (conflicts.length > 0) {
            const detail = conflicts
              .map((c) => `"${c.appName}" is required by ${c.requiredBy.join(', ')}`)
              .join('; ');
            throw new Error(`Cannot remove app from bench ${bench.name}: ${detail}. Remove the dependent app(s) first.`);
          }
        }

        context.startStep('runtime', 'Check runtime');
        const runtimeReady = await ensureRuntimeRunning((msg) => context.log('info', msg, 'runtime'));
        if (!runtimeReady) {
          throw new Error(
            getLastRuntimeError() ||
            'Podman is not running and could not be started automatically.'
          );
        }
        context.completeStep('runtime', 'Podman is ready');

        const command = getBinaryPath('docker-compose');
        const projectName = getComposeProjectName(bench.id);
        const localVolumes = await getLocalAppVolumes(nextApps, customAppsRepo);
        const composePath = ensureBenchComposeWritten(
          bench.path,
          bench.frappeVersion,
          bench.httpPort ?? DEFAULT_HTTP_PORT,
          shareSshKeys,
          localVolumes
        );
        const commonArgs = benchComposeArgs(projectName, composePath);
        const runtimeEnv = await getRuntimeEnv();

        context.startStep('bench-service', 'Ensure containers');
        const serviceResult = await execPromise(
          command,
          [...commonArgs, 'up', '-d', '--force-recreate', '--remove-orphans', 'frappe'],
          bench.path,
          (out) => context.log('info', out, 'bench-service'),
          runtimeEnv,
          { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
        );
        if (serviceResult.code !== 0) {
          throw new Error(
            `Could not start bench containers for ${bench.name}: ${serviceResult.stderr || serviceResult.stdout}`
          );
        }
        context.completeStep('bench-service', 'Bench containers are running');
        recoveryEnv = { command, projectName, runtimeEnv };
        const containerEnv = { projectName, runtimeCmd: command, runtimeEnv };
        await ensureBenchSocketioPort(bench.path, bench.httpPort ?? DEFAULT_HTTP_PORT, context, 'bench-service', containerEnv);
        await ensureBenchProcfile(bench.path, context, 'bench-service', containerEnv);
        await ensureBenchDevcontainer(bench.path, context, 'bench-service', undefined, bench.id);

        // Temporarily pause background bench processes (watch, workers, web) to free up the 4GB VM memory
        // and avoid file lock collisions during yarn install and bench build.
        try {
          context.startStep('pause-bench', 'Pause bench');
          const pauseResult = await execPromise(
            command,
            composeExecArgs(projectName, 'frappe', ['pkill', '-f', 'honcho']),
            bench.path,
            (out) => context.log('info', out, 'pause-bench'),
            runtimeEnv,
            { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS }
          );

          if (pauseResult.code === 0) {
            context.completeStep('pause-bench', 'Background processes paused');
          } else if (pauseResult.code === 1) {
            context.completeStep('pause-bench', 'Background processes were not running');
          } else {
            const detail = (pauseResult.stderr || pauseResult.stdout).trim();
            context.log(
              'warning',
              detail ? `Could not pause background processes: ${detail}` : `Could not pause background processes (exit code ${pauseResult.code})`,
              'pause-bench'
            );
            context.completeStep('pause-bench', 'Background processes were not running');
          }
        } catch (error) {
          context.log('warning', `Could not pause background processes: ${errorMessage(error)}`, 'pause-bench');
          context.completeStep('pause-bench', 'No background processes to pause');
        }

        let fetchedApps: string[] = [];
        if (delta.install.length > 0) {
          fetchedApps = await fetchBenchApps(context, {
            stepId: 'install-apps',
            stepStartDesc: `Installing ${delta.install.length} app${delta.install.length === 1 ? '' : 's'}`,
            stepCompleteDesc: 'Selected apps installed',
            apps: delta.install,
            bench,
            appCatalogRepo,
            customAppsRepo,
            projectName,
            runtimeCmd: command,
            runtimeEnv,
            onAttemptedInstall: (app) => {
              attemptedInstallAppIds = [...attemptedInstallAppIds, app];
            },
            overwriteApps,
          });
        }

        const removedAppSlugs: string[] = [];
        if (delta.remove.length > 0) {
          context.startStep('remove-apps', `Remove ${delta.remove.length} app${delta.remove.length === 1 ? '' : 's'}`);
          const customAppsList = customAppsRepo?.findAll ? await customAppsRepo.findAll() : [];

          for (const app of delta.remove) {
            const customApp = customAppsList.find((c) => c.id === app || c.name === app);
            const appSlug = customApp ? customApp.name : app;
            removedAppSlugs.push(appSlug);

            context.log('info', `Removing app ${appSlug} from bench`, 'remove-apps');
            const { code, stderr, stdout } = await execPromise(
              command,
              composeBenchArgs(projectName, ['remove-app', appSlug]),
              bench.path,
              (out) => context.log('info', out, 'remove-apps'),
              runtimeEnv, { idleTimeout: IDLE_TIMEOUT_MS, maxTimeout: MAX_WALL_CLOCK_MS }
            );

            if (code !== 0) {
              if (stderr.includes('AppNotInstalledError') || stdout?.includes('AppNotInstalledError') || stderr.includes('No app named') || stdout?.includes('No app named')) {
                context.log('info', `App ${appSlug} is already not installed.`, 'remove-apps');
              } else {
                throw new Error(`Failed to remove app ${appSlug}: ${stderr || stdout}`);
              }
            }
          }

          await cleanupBenchAppArtifacts(
            bench.path,
            removedAppSlugs,
            context,
            'remove-apps',
            recoveryEnv ? { projectName: recoveryEnv.projectName, runtimeCmd: recoveryEnv.command, runtimeEnv: recoveryEnv.runtimeEnv } : undefined
          );
          context.completeStep('remove-apps', 'Selected apps removed');
        }

        const removedKeySet = new Set(
          [...delta.remove, ...removedAppSlugs].map((entry) => entry.trim().toLowerCase())
        );
        const finalBenchApps = Array.from(new Set([...delta.next, ...fetchedApps])).filter(
          (entry) => !removedKeySet.has(entry.trim().toLowerCase())
        );
        const persistedBench = await benchesRepo.update(bench.id, { apps: finalBenchApps });
        if (!persistedBench) {
          throw new Error(`Failed to persist updated apps for bench ${bench.name}.`);
        }

        context.startStep('apps', 'Finalize apps');
        context.completeStep('apps', 'Bench apps updated');
      } catch (error) {
        await cleanupFailedBenchAppInstall(context);

        if (!context.signal.aborted) {
          context.log('error', errorMessage(error), 'apps');
        }
        throw error;
      } finally {
        if (recoveryEnv) {
          try {
            if (!context.signal.aborted) {
              context.startStep('resume-bench', 'Restart bench');
            }
            const restartResult = await execPromise(
              recoveryEnv.command,
              ['-p', recoveryEnv.projectName, 'exec', '-d', 'frappe', 'sh', '-c', 'nohup honcho start > logs/honcho.log 2>&1'],
              bench.path,
              context.signal.aborted
                ? undefined
                : (out) => context.log('info', out, 'resume-bench'),
              recoveryEnv.runtimeEnv,
              { idleTimeout: QUICK_IDLE_TIMEOUT_MS, maxTimeout: QUICK_MAX_TIMEOUT_MS, signal: null }
            );

            if (restartResult.code !== 0 && !context.signal.aborted) {
              context.log(
                'warning',
                `Failed to automatically restart bench processes: ${restartResult.stderr || restartResult.stdout || `exit code ${restartResult.code}`
                }`,
                'resume-bench'
              );
            } else if (!context.signal.aborted) {
              context.completeStep('resume-bench', 'Bench processes restarted');
            }
          } catch (recoveryError) {
            if (!context.signal.aborted) {
              context.log(
                'warning',
                `Failed to automatically restart bench processes: ${errorMessage(recoveryError)}`,
                'resume-bench'
              );
            }
          }
        }
      }
    }
  });
};
