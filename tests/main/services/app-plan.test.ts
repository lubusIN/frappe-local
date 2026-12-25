import { describe, expect, it, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveAppPlan } from '../../../src/main/services/bench-orchestration/app-plan';
import type { CustomAppItem } from '@frappe-local/shared/domain';

const makeCustomApp = (id: string, name: string, source: string): CustomAppItem => ({
  id,
  name,
  type: 'github',
  source,
  timestamps: {
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
});

describe('resolveAppPlan', () => {
  const dirs: string[] = [];

  const makeTmpBench = (frappeVersion: string) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'frappe-app-plan-'));
    dirs.push(dir);
    const frappeDir = path.join(dir, 'apps', 'frappe', 'frappe');
    fs.mkdirSync(frappeDir, { recursive: true });
    fs.writeFileSync(path.join(frappeDir, '__init__.py'), `__version__ = "${frappeVersion}"\n`);
    return dir;
  };

  afterEach(() => {
    for (const dir of dirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('discovers required_apps from hooks.py on disk and marks missing deps', async () => {
    const benchDir = makeTmpBench('16.68.0');
    const lmsDir = path.join(benchDir, 'apps', 'lms', 'lms');
    fs.mkdirSync(lmsDir, { recursive: true });
    fs.writeFileSync(path.join(lmsDir, 'hooks.py'), 'required_apps = ["frappe/payments"]\n');

    const paymentsApp = makeCustomApp('pay-id', 'payments', 'https://github.com/frappe/payments');
    const lmsApp = makeCustomApp('lms-id', 'lms', 'https://github.com/frappe/lms');

    const plan = await resolveAppPlan({
      requestedApps: ['lms-id'],
      benchPath: benchDir,
      benchFrappeVersion: '16.0.0', // stale DB version; disk is 16.68.0
      installedApps: [], // stale DB list
      customAppsList: [lmsApp],
      onMissingRequiredApp: async (dep) => (dep === 'payments' ? paymentsApp : null),
    });

    expect(plan.orderedApps).toEqual(['pay-id', 'lms-id']);
    expect(plan.missingOnBench).toEqual(['pay-id']);
    expect(plan.existingFolders['lms-id']).toBe('lms');
    expect(plan.blockingErrors).toEqual([]);
  });

  it('blocks incompatible app based on on-disk pyproject.toml frappe_core', async () => {
    const benchDir = makeTmpBench('16.64.0');
    const helpdeskDir = path.join(benchDir, 'apps', 'helpdesk');
    fs.mkdirSync(path.join(helpdeskDir, 'helpdesk'), { recursive: true });
    fs.writeFileSync(path.join(helpdeskDir, 'helpdesk', 'hooks.py'), 'app_title = "Helpdesk"\n');
    fs.writeFileSync(
      path.join(helpdeskDir, 'pyproject.toml'),
      '[tool.bench.frappe-dependencies]\nfrappe = ">=16.68.0,<17.0.0"\n',
    );

    const plan = await resolveAppPlan({
      requestedApps: ['helpdesk'],
      benchPath: benchDir,
      benchFrappeVersion: '16.0.0',
      customAppsList: [],
    });

    expect(plan.blockingErrors).toHaveLength(1);
    expect(plan.blockingErrors[0]).toContain('Requires Frappe >=16.68.0,<17.0.0 (bench is 16.64.0)');
  });

  it('passes when bench on-disk Frappe version satisfies pyproject.toml', async () => {
    const benchDir = makeTmpBench('16.68.0');
    const helpdeskDir = path.join(benchDir, 'apps', 'helpdesk');
    fs.mkdirSync(path.join(helpdeskDir, 'helpdesk'), { recursive: true });
    fs.writeFileSync(path.join(helpdeskDir, 'helpdesk', 'hooks.py'), 'app_title = "Helpdesk"\n');
    fs.writeFileSync(
      path.join(helpdeskDir, 'pyproject.toml'),
      '[tool.bench.frappe-dependencies]\nfrappe = ">=16.68.0,<17.0.0"\n',
    );

    const plan = await resolveAppPlan({
      requestedApps: ['helpdesk'],
      benchPath: benchDir,
      benchFrappeVersion: '16.0.0',
      customAppsList: [],
    });

    expect(plan.blockingErrors).toEqual([]);
    expect(plan.missingOnBench).toEqual([]);
  });
});
