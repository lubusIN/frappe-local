import fs from 'node:fs';
import path from 'node:path';
import type { InstalledAppMeta } from '@frappe-local/shared/core';

const extractVersionFromInit = (content: string): string | undefined => {
  const match = content.match(/^[ \t]*__version__\s*=\s*["']([^"']+)["']/m);
  return match?.[1]?.trim() || undefined;
};

const extractVersionFromPyproject = (content: string): string | undefined => {
  const match = content.match(/^[ \t]*version\s*=\s*["']([^"']+)["']/m);
  return match?.[1]?.trim() || undefined;
};

const readPackedRef = (gitDir: string, refName: string): string | undefined => {
  const packedRefsPath = path.join(gitDir, 'packed-refs');
  if (!fs.existsSync(packedRefsPath)) return undefined;
  const lines = fs.readFileSync(packedRefsPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    if (!line || line.startsWith('#') || line.startsWith('^')) continue;
    const [sha, ref] = line.trim().split(/\s+/);
    if (ref === refName && sha && /^[0-9a-f]{7,40}$/i.test(sha)) {
      return sha;
    }
  }
  return undefined;
};

const readGitHeadMeta = (appDir: string): { branch?: string; commit?: string } => {
  const gitEntryPath = path.join(appDir, '.git');
  if (!fs.existsSync(gitEntryPath)) return {};

  let gitDir = gitEntryPath;
  try {
    const stat = fs.statSync(gitEntryPath);
    if (stat.isFile()) {
      const pointer = fs.readFileSync(gitEntryPath, 'utf8').trim();
      const match = pointer.match(/^gitdir:\s*(.+)$/i);
      if (match?.[1]) {
        gitDir = path.resolve(appDir, match[1].trim());
      }
    }
  } catch {
    return {};
  }

  const headPath = path.join(gitDir, 'HEAD');
  if (!fs.existsSync(headPath)) return {};

  try {
    const head = fs.readFileSync(headPath, 'utf8').trim();
    const refMatch = head.match(/^ref:\s*(.+)$/);
    if (refMatch?.[1]) {
      const refName = refMatch[1].trim();
      const branch = refName.replace(/^refs\/heads\//, '');
      const refFilePath = path.join(gitDir, refName);
      let commit: string | undefined;
      if (fs.existsSync(refFilePath)) {
        const sha = fs.readFileSync(refFilePath, 'utf8').trim();
        if (/^[0-9a-f]{7,40}$/i.test(sha)) commit = sha;
      } else {
        commit = readPackedRef(gitDir, refName);
      }
      return { branch, commit };
    }
    if (/^[0-9a-f]{7,40}$/i.test(head)) {
      return { commit: head };
    }
  } catch {
    // Ignore unreadable git metadata
  }
  return {};
};

export const readInstalledAppMeta = (appDir: string, appName: string): InstalledAppMeta | null => {
  if (!fs.existsSync(appDir)) return null;

  let version: string | undefined;
  try {
    const initPath = path.join(appDir, appName, '__init__.py');
    if (fs.existsSync(initPath)) {
      version = extractVersionFromInit(fs.readFileSync(initPath, 'utf8'));
    }
    if (!version) {
      const pyprojectPath = path.join(appDir, 'pyproject.toml');
      if (fs.existsSync(pyprojectPath)) {
        version = extractVersionFromPyproject(fs.readFileSync(pyprojectPath, 'utf8'));
      }
    }
  } catch {
    // Ignore unreadable version files
  }

  const { branch, commit } = readGitHeadMeta(appDir);
  if (!version && !branch && !commit) return null;

  return { version, branch, commit };
};

export const readBenchInstalledAppsMeta = (benchPath: string): Record<string, InstalledAppMeta> => {
  const appsDir = path.join(benchPath, 'apps');
  const result: Record<string, InstalledAppMeta> = {};

  if (!fs.existsSync(appsDir)) return result;

  try {
    const entries = fs.readdirSync(appsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      const meta = readInstalledAppMeta(path.join(appsDir, entry.name), entry.name);
      if (meta) {
        result[entry.name] = meta;
      }
    }
  } catch {
    // Ignore unreadable apps directory
  }

  return result;
};
