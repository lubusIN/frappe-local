import { describe, expect, it } from 'vitest';
import {
  countBenchUpdates,
  getBenchAppUpdateInfo,
  resolveLatestByBranch,
  type AppUpdateSourceInfo,
} from '../../../src/renderer/utils/catalog/app-updates';

describe('app-updates helper', () => {
  it('resolves latestByBranch from catalog, custom releases, and frappeLatestByBranch', () => {
    const bench = {
      frappeLatestByBranch: { 'version-16': { version: '16.68.0', commit: 'fff' } },
    };

    expect(resolveLatestByBranch(bench, 'frappe', {})).toEqual({
      'version-16': { version: '16.68.0', commit: 'fff' },
    });

    expect(
      resolveLatestByBranch(bench, 'helpdesk', {
        latestByBranch: { 'version-16': { version: '16.4.0', commit: 'aaa' } },
      }),
    ).toEqual({
      'version-16': { version: '16.4.0', commit: 'aaa' },
    });

    expect(
      resolveLatestByBranch(bench, 'custom_app', {
        releases: [
          { version: '1.2.0', branch: 'main', commit: 'bbb' },
          { version: '1.1.0', branch: 'main', commit: 'ccc' },
        ],
      }),
    ).toEqual({
      main: { version: '1.2.0', commit: 'bbb' },
    });
  });

  it('counts updates across frappe core and apps while deduplicating aliases', () => {
    const bench = {
      apps: ['frappe', 'helpdesk', 'erpnext'],
      frappeVersion: '16.64.0',
      frappeLatestByBranch: { 'version-16': { version: '16.68.0', commit: 'f2' } },
      installedAppMeta: {
        frappe: { version: '16.64.0', branch: 'version-16', commit: 'f1' },
        helpdesk: { version: '16.2.0', branch: 'version-16', commit: 'h1' },
        erpnext: { version: '16.64.0', branch: 'version-16', commit: 'e1' },
      },
    };

    const catalog: Record<string, AppUpdateSourceInfo> = {
      frappe: { name: 'frappe' },
      helpdesk: {
        name: 'helpdesk',
        latestByBranch: { 'version-16': { version: '16.4.0', commit: 'h2' } },
        compatibility: { frappeCoreByBranch: { 'version-16': '>=16.68.0,<17.0.0' } },
      },
      erpnext: {
        name: 'erpnext',
        latestByBranch: { 'version-16': { version: '16.64.0', commit: 'e1' } },
      },
    };

    expect(countBenchUpdates(bench, (id) => catalog[id] ?? {})).toBe(2);
    expect(getBenchAppUpdateInfo(bench, 'helpdesk', catalog.helpdesk!)?.blocked).toBe(true);
    expect(getBenchAppUpdateInfo(bench, 'erpnext', catalog.erpnext!)?.hasUpdate).toBe(false);
  });

  it('does not flag post-tag commits on the same semver as an update', () => {
    const bench = {
      frappeVersion: '16.64.0',
      installedAppMeta: {
        buzz: {
          version: '1.4.0',
          branch: 'main',
          commit: '41039e51234567890abcdef1234567890abcdef1',
        },
      },
    };

    const info: AppUpdateSourceInfo = {
      name: 'buzz',
      latestByBranch: { main: { version: '1.4.0', commit: '5532d3a' } },
    };

    expect(getBenchAppUpdateInfo(bench, 'buzz', info)?.hasUpdate).toBe(false);
  });
});
