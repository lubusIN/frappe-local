import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const FRAPPE_REPO_URL = 'https://github.com/frappe/frappe.git';
const STABLE_TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/;

function compareVersion(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return 0;
}

/**
 * Generates `bin/frappe-releases.json` using pure `git ls-remote` (no GitHub API
 * rate limits) so frappe-local can detect Frappe Core updates without adding
 * `frappe` to frappe-brewery.
 */
export async function cacheFrappeReleases(rootDir) {
  const target = path.join(rootDir, 'bin', 'frappe-releases.json');
  try {
    const headsOut = execFileSync(
      'git',
      ['ls-remote', '--heads', '--', FRAPPE_REPO_URL],
      { encoding: 'utf8', timeout: 20000 },
    );
    const tagsOut = execFileSync(
      'git',
      ['ls-remote', '--tags', '--refs', '--', FRAPPE_REPO_URL],
      { encoding: 'utf8', timeout: 20000 },
    );

    const latestByBranch = {};

    // Pick highest stable semver tag per major (mapped to version-<major>)
    const bestByMajor = new Map();
    for (const line of tagsOut.split(/\r?\n/)) {
      const [commit, ref] = line.trim().split(/\s+/);
      if (!commit || !ref) continue;
      const tag = ref.replace(/^refs\/tags\//, '');
      const match = tag.match(STABLE_TAG_RE);
      if (!match) continue;
      const parts = [Number(match[1]), Number(match[2]), Number(match[3])];
      const major = parts[0];
      const prev = bestByMajor.get(major);
      if (!prev || compareVersion(parts, prev.parts) > 0) {
        bestByMajor.set(major, { parts, version: `${parts[0]}.${parts[1]}.${parts[2]}`, commit });
      }
    }

    for (const [major, info] of bestByMajor.entries()) {
      latestByBranch[`version-${major}`] = {
        version: info.version,
        commit: info.commit,
      };
    }

    // Track develop branch HEAD commit
    for (const line of headsOut.split(/\r?\n/)) {
      const [commit, ref] = line.trim().split(/\s+/);
      if (ref === 'refs/heads/develop' && commit) {
        latestByBranch.develop = {
          version: 'develop',
          commit,
        };
      }
    }

    if (Object.keys(latestByBranch).length === 0) {
      console.warn('No Frappe releases discovered via git ls-remote.');
      return false;
    }

    const payload = {
      generated_at: new Date().toISOString(),
      latest_by_branch: latestByBranch,
    };

    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
    console.log(`Successfully cached bin/frappe-releases.json (${Object.keys(latestByBranch).length} branches)!`);
    return true;
  } catch (err) {
    console.warn(`Skipping Frappe releases cache: ${err instanceof Error ? err.message : String(err)}`);
    return false;
  }
}
