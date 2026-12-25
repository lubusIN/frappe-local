import { describe, expect, it, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readBenchInstalledAppsMeta } from '../../../src/main/services/installed-app-reader';

describe('readBenchInstalledAppsMeta', () => {
  const dirs: string[] = [];

  const makeTmpBench = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frappe-installed-reader-'));
    dirs.push(dir);
    return dir;
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('reads version from __init__.py and branch/commit from .git files', () => {
    const benchDir = makeTmpBench();
    const frappeDir = path.join(benchDir, 'apps', 'frappe');
    fs.mkdirSync(path.join(frappeDir, 'frappe'), { recursive: true });
    fs.writeFileSync(path.join(frappeDir, 'frappe', '__init__.py'), '__version__ = "16.64.0"\n');

    fs.mkdirSync(path.join(frappeDir, '.git', 'refs', 'heads'), { recursive: true });
    fs.writeFileSync(path.join(frappeDir, '.git', 'HEAD'), 'ref: refs/heads/version-16\n');
    fs.writeFileSync(
      path.join(frappeDir, '.git', 'refs', 'heads', 'version-16'),
      'abcdef1234567890abcdef1234567890abcdef12\n',
    );

    const meta = readBenchInstalledAppsMeta(benchDir);
    expect(meta.frappe).toEqual({
      version: '16.64.0',
      branch: 'version-16',
      commit: 'abcdef1234567890abcdef1234567890abcdef12',
    });
  });

  it('falls back to pyproject.toml version when __init__.py is missing', () => {
    const benchDir = makeTmpBench();
    const appDir = path.join(benchDir, 'apps', 'my_app');
    fs.mkdirSync(appDir, { recursive: true });
    fs.writeFileSync(path.join(appDir, 'pyproject.toml'), '[project]\nname = "my_app"\nversion = "1.2.3"\n');

    const meta = readBenchInstalledAppsMeta(benchDir);
    expect(meta.my_app?.version).toBe('1.2.3');
  });

  it('reads packed-refs when loose branch ref does not exist', () => {
    const benchDir = makeTmpBench();
    const appDir = path.join(benchDir, 'apps', 'erpnext');
    fs.mkdirSync(path.join(appDir, 'erpnext'), { recursive: true });
    fs.writeFileSync(path.join(appDir, 'erpnext', '__init__.py'), '__version__ = "16.64.0"\n');
    fs.mkdirSync(path.join(appDir, '.git'), { recursive: true });
    fs.writeFileSync(path.join(appDir, '.git', 'HEAD'), 'ref: refs/heads/version-16\n');
    fs.writeFileSync(
      path.join(appDir, '.git', 'packed-refs'),
      '# pack-refs with: peeled\n1111111111111111111111111111111111111111 refs/heads/version-16\n',
    );

    const meta = readBenchInstalledAppsMeta(benchDir);
    expect(meta.erpnext).toEqual({
      version: '16.64.0',
      branch: 'version-16',
      commit: '1111111111111111111111111111111111111111',
    });
  });
});
