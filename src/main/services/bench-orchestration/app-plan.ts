import fs from 'node:fs';
import path from 'node:path';
import { extractFrappeDependencies } from '@lubusin/frappe-extract';
import { checkAppFrappeCompatibility, satisfiesFrappeCoreConstraint } from '@frappe-local/shared/core';
import type { AppCatalogItem, CustomAppItem } from '@frappe-local/shared/domain';
import { readBenchInstalledAppsMeta } from '../installed-app-reader';
import { findExistingAppFolder, resolveRequiredAppsOrder } from './apps';
import { resolveBenchBranch, resolveCatalogBranch } from './utils';

export type AppPlanResult = {
  orderedApps: string[];
  missingOnBench: string[];
  existingFolders: Record<string, string>;
  branchByApp: Record<string, string>;
  blockingErrors: string[];
};

export const readDiskFrappeCoreConstraint = (
  benchPath: string | undefined,
  appFolder: string,
): string | null => {
  if (!benchPath) return null;
  const pyprojectPath = path.join(benchPath, 'apps', appFolder, 'pyproject.toml');
  if (!fs.existsSync(pyprojectPath)) return null;
  try {
    const content = fs.readFileSync(pyprojectPath, 'utf8');
    return extractFrappeDependencies(content).frappeCore;
  } catch {
    return null;
  }
};

/**
 * Deterministic pre-flight planner shared by bench and site installs.
 *
 * Always inspects actual `apps/` on disk (via `readBenchInstalledAppsMeta` and
 * `findExistingAppFolder`) rather than relying solely on cached DB `bench.apps`.
 */
export const resolveAppPlan = async (options: {
  requestedApps: readonly string[];
  benchPath: string;
  benchFrappeVersion: string;
  installedApps?: readonly string[];
  appCatalogRepo?: { findById?: (id: string) => Promise<AppCatalogItem | null> };
  customAppsList: readonly CustomAppItem[];
  onMissingRequiredApp?: (dep: string, requiredBy: string, requiredBySource?: string) => Promise<CustomAppItem | null>;
}): Promise<AppPlanResult> => {
  const {
    requestedApps,
    benchPath,
    benchFrappeVersion,
    installedApps = [],
    appCatalogRepo,
    customAppsList,
    onMissingRequiredApp,
  } = options;

  const benchBranch = resolveBenchBranch(benchFrappeVersion);
  const diskMeta = readBenchInstalledAppsMeta(benchPath);
  const diskFrappeVersion = diskMeta.frappe?.version ?? benchFrappeVersion;
  const diskAppNames = Object.keys(diskMeta);

  const effectiveInstalled = Array.from(new Set([...installedApps, ...diskAppNames]));

  const orderedApps = await resolveRequiredAppsOrder({
    requestedApps,
    installedApps: effectiveInstalled,
    benchPath,
    appCatalogRepo,
    customAppsList,
    onMissingRequiredApp,
  });

  const existingFolders: Record<string, string> = {};
  const branchByApp: Record<string, string> = {};
  const missingOnBench: string[] = [];
  const blockingErrors: string[] = [];

  const hasDiskAppsDir = fs.existsSync(path.join(benchPath, 'apps'));
  const knownInstalledSet = new Set(
    (hasDiskAppsDir ? diskAppNames : effectiveInstalled).map((n) => n.toLowerCase()),
  );

  for (const appId of orderedApps) {
    const customApp = customAppsList.find((c) => c.id === appId || c.name === appId);
    const catalogItem = !customApp && appCatalogRepo?.findById
      ? await appCatalogRepo.findById(appId)
      : null;

    const appSlug = customApp ? customApp.name : appId;
    const source = customApp?.source ?? catalogItem?.source;
    const existingFolder = findExistingAppFolder(benchPath, appSlug, source);

    if (existingFolder) {
      existingFolders[appId] = existingFolder;
      // Validate on-disk pyproject.toml [tool.bench.frappe-dependencies] against
      // the bench's actual installed Frappe version (Frappe Pilot parity).
      const diskConstraint = readDiskFrappeCoreConstraint(benchPath, existingFolder);
      if (diskConstraint && !satisfiesFrappeCoreConstraint(diskFrappeVersion, diskConstraint)) {
        blockingErrors.push(
          `Incompatible app "${appSlug}" (apps/${existingFolder}): Requires Frappe ${diskConstraint} (bench is ${diskFrappeVersion}).`
        );
      }
    } else if (!knownInstalledSet.has(appSlug.toLowerCase()) && !knownInstalledSet.has(appId.toLowerCase())) {
      missingOnBench.push(appId);
    }

    const mappedBranch = customApp
      ? (customApp.installBranches?.[benchBranch] ??
          customApp.installBranches?.[benchFrappeVersion.trim().toLowerCase()])
      : resolveCatalogBranch(catalogItem, benchFrappeVersion);

    const targetBranch = mappedBranch ?? customApp?.branch ?? benchBranch;
    branchByApp[appId] = targetBranch;

    if (!existingFolder) {
      const compat = checkAppFrappeCompatibility({
        benchFrappeVersion: diskFrappeVersion,
        targetBranch,
        frappeCoreByBranch:
          customApp?.compatibility?.frappeCoreByBranch ??
          catalogItem?.compatibility?.frappeCoreByBranch,
      });
      if (!compat.compatible && compat.reason) {
        blockingErrors.push(
          `Cannot install "${appSlug}" (${targetBranch}): ${compat.reason}. Update Frappe on this bench or use a compatible branch.`
        );
      }
    }
  }

  return {
    orderedApps,
    missingOnBench,
    existingFolders,
    branchByApp,
    blockingErrors,
  };
};
