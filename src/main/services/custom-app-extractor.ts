import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { exec as execGit } from 'dugite';
import {
  deriveCompatibilityFromReleases,
  extractFromGit,
  extractFromLocal,
  extractReleaseFromDirectory,
  extractReleasesFromGit,
  type AppRelease,
  type GitRunner,
} from '@lubusin/frappe-extract';
import { toBenchVersion } from '@frappe-local/shared/core';
import { createMainLogger } from '@frappe-local/main/logger';

const logger = createMainLogger('custom-app-extractor');

export type ExtractedAppMetadata = {
  name: string;
  title: string;
  description: string;
  icon?: string;
  branch?: string;
  license?: string;
  requiredApps?: string[];
  installBranches?: Record<string, string>;
  releases?: AppRelease[];
  compatibility?: {
    minimumFrappeVersion?: string;
    supportedBenchVersions?: string[];
    frappeCoreByBranch?: Record<string, string>;
  };
};

function getBundledGitDirectory(): string | undefined {
  const devPath = path.join(app.getAppPath(), 'bin', 'git');
  const prodPath = process.resourcesPath ? path.join(process.resourcesPath, 'bin', 'git') : devPath;
  const gitDirectory = app.isPackaged ? prodPath : devPath;
  return fs.existsSync(gitDirectory) ? gitDirectory : undefined;
}

const GIT_COMMAND_TIMEOUT_MS = 60_000;

export const bundledGitRunner: GitRunner = async (args, cwd) => {
  const bundledGitDirectory = getBundledGitDirectory();
  const env: Record<string, string> = {
    GIT_TERMINAL_PROMPT: '0',
    ...(bundledGitDirectory ? { LOCAL_GIT_DIRECTORY: bundledGitDirectory } : {}),
  };

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<{ exitCode: number; stdout: string; stderr: string }>((resolve) => {
    timeoutId = setTimeout(() => {
      resolve({
        exitCode: 124,
        stdout: '',
        stderr: `Git command timed out after ${GIT_COMMAND_TIMEOUT_MS / 1000}s: git ${args[0] ?? ''}`,
      });
    }, GIT_COMMAND_TIMEOUT_MS);
  });

  try {
    return await Promise.race([
      execGit(args, cwd, { env }),
      timeoutPromise,
    ]);
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
};

function buildCompatibilityAndBranches(
  baseRequiredApps: string[],
  releases: AppRelease[],
): Pick<ExtractedAppMetadata, 'requiredApps' | 'installBranches' | 'releases' | 'compatibility'> {
  const derived = deriveCompatibilityFromReleases(releases);
  const requiredAppsSet = new Set(
    [...baseRequiredApps, ...(derived?.requiredApps ?? [])]
      .map((dep) => dep.trim().toLowerCase())
      .filter(Boolean),
  );

  let installBranches: Record<string, string> | undefined;
  let compatibility: ExtractedAppMetadata['compatibility'];

  if (derived) {
    const mapped: Record<string, string> = {};
    for (const [key, value] of Object.entries(derived.installBranches)) {
      mapped[toBenchVersion(key)] = value;
    }
    if (Object.keys(mapped).length > 0) {
      installBranches = mapped;
    }

    compatibility = {
      minimumFrappeVersion: derived.minFrappeVersion,
      supportedBenchVersions: derived.frappeVersions.map(toBenchVersion),
      frappeCoreByBranch:
        Object.keys(derived.frappeCoreByBranch).length > 0
          ? derived.frappeCoreByBranch
          : undefined,
    };
  }

  return {
    requiredApps: requiredAppsSet.size > 0 ? [...requiredAppsSet] : undefined,
    installBranches,
    releases: releases.length > 0 ? releases : undefined,
    compatibility,
  };
}

function toExtractedAppMetadata(
  info: {
    name: string;
    title: string;
    description: string;
    icon: string | null;
    branch: string;
    license: string | null;
    requiredApps: string[];
  },
  releases: AppRelease[],
): ExtractedAppMetadata {
  return {
    name: info.name,
    title: info.title,
    description: info.description,
    icon: info.icon || undefined,
    branch: info.branch || 'main',
    license: info.license || undefined,
    ...buildCompatibilityAndBranches(info.requiredApps, releases),
  };
}

const isAllowedGitRepoUrl = (rawUrl: string): boolean => {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('-') || /[\r\n\0]/.test(trimmed)) {
    return false;
  }
  if (/^git@[a-zA-Z0-9._-]+:[a-zA-Z0-9._/-]+(?:\.git)?$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' || parsed.protocol === 'ssh:';
  } catch {
    return false;
  }
};

export async function extractGithubAppMetadata(repoUrl: string): Promise<ExtractedAppMetadata> {
  if (!isAllowedGitRepoUrl(repoUrl)) {
    throw new Error(`Unsupported or unsafe Git repository URL: ${repoUrl}`);
  }
  logger.info(`Extracting metadata from github repo: ${repoUrl}`);
  const info = await extractFromGit(repoUrl, {
    git: bundledGitRunner,
    iconMode: 'embed',
  });

  let releases: AppRelease[] = [];
  try {
    const releaseResult = await extractReleasesFromGit({
      appName: info.name,
      repoUrl,
      branchNames: info.branches ?? [],
      defaultBranch: info.branch,
      git: bundledGitRunner,
    });
    releases = releaseResult.releases;
    for (const warning of releaseResult.warnings) {
      logger.warn(`Release extraction warning for ${repoUrl}: ${warning}`);
    }
  } catch (err) {
    logger.warn(`Failed to extract releases for ${repoUrl}: ${err}`);
  }

  return toExtractedAppMetadata(info, releases);
}

export async function extractLocalAppMetadata(localPath: string): Promise<ExtractedAppMetadata> {
  logger.info(`Extracting metadata from local path: ${localPath}`);
  const info = await extractFromLocal(localPath, {
    git: bundledGitRunner,
    iconMode: 'embed',
  });

  let releases: AppRelease[] = [];
  try {
    const release = await extractReleaseFromDirectory({
      appName: info.name,
      dir: localPath,
      branch: info.branch,
      channel: info.branch === 'develop' ? 'nightly' : 'stable',
      git: bundledGitRunner,
    });
    releases = [release];
  } catch (err) {
    logger.warn(`Skipping release extraction for local app ${localPath}: ${err}`);
  }

  return toExtractedAppMetadata(info, releases);
}

export async function extractCustomApp(
  type: 'github' | 'local',
  source: string,
): Promise<ExtractedAppMetadata> {
  if (type === 'github') {
    return extractGithubAppMetadata(source);
  }
  return extractLocalAppMetadata(source);
}
