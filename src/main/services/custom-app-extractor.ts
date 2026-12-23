import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';
import { exec as execGit } from 'dugite';
import {
  extractFromGit,
  extractFromLocal,
  type GitRunner,
} from '@lubusin/frappe-extract';
import { createMainLogger } from '@frappe-local/main/logger';

const logger = createMainLogger('custom-app-extractor');

export type ExtractedAppMetadata = {
  name: string;
  title: string;
  description: string;
  icon?: string;
  branch?: string;
  license?: string;
};

function getBundledGitDirectory(): string | undefined {
  const devPath = path.join(app.getAppPath(), 'bin', 'git');
  const prodPath = process.resourcesPath ? path.join(process.resourcesPath, 'bin', 'git') : devPath;
  const gitDirectory = app.isPackaged ? prodPath : devPath;
  return fs.existsSync(gitDirectory) ? gitDirectory : undefined;
}

const bundledGitRunner: GitRunner = async (args, cwd) => {
  const bundledGitDirectory = getBundledGitDirectory();
  return execGit(
    args,
    cwd,
    bundledGitDirectory ? { env: { LOCAL_GIT_DIRECTORY: bundledGitDirectory } } : undefined,
  );
};

function toExtractedAppMetadata(info: {
  name: string;
  title: string;
  description: string;
  icon: string | null;
  branch: string;
  license: string | null;
}): ExtractedAppMetadata {
  return {
    name: info.name,
    title: info.title,
    description: info.description,
    icon: info.icon || undefined,
    branch: info.branch || 'main',
    license: info.license || undefined,
  };
}

export async function extractGithubAppMetadata(repoUrl: string): Promise<ExtractedAppMetadata> {
  logger.info(`Extracting metadata from github repo: ${repoUrl}`);
  const info = await extractFromGit(repoUrl, {
    git: bundledGitRunner,
    iconMode: 'embed',
  });
  return toExtractedAppMetadata(info);
}

export async function extractLocalAppMetadata(localPath: string): Promise<ExtractedAppMetadata> {
  logger.info(`Extracting metadata from local path: ${localPath}`);
  const info = await extractFromLocal(localPath, {
    git: bundledGitRunner,
    iconMode: 'embed',
  });
  return toExtractedAppMetadata(info);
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
