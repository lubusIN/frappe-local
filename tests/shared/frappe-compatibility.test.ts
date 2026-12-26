import { describe, expect, it } from 'vitest';
import {
  checkAppFrappeCompatibility,
  getAppUpdateInfo,
  satisfiesFrappeCoreConstraint,
} from '../../src/shared/core/frappe-compatibility';

describe('satisfiesFrappeCoreConstraint', () => {
  it('checks exact patch-version ranges', () => {
    expect(satisfiesFrappeCoreConstraint('16.64.0', '>=16.68.0,<17.0.0')).toBe(false);
    expect(satisfiesFrappeCoreConstraint('16.68.0', '>=16.68.0,<17.0.0')).toBe(true);
    expect(satisfiesFrappeCoreConstraint('16.99.1', '>=16.68.0,<17.0.0')).toBe(true);
    expect(satisfiesFrappeCoreConstraint('17.0.0', '>=16.68.0,<17.0.0')).toBe(false);
  });

  it('allows develop or unparseable versions', () => {
    expect(satisfiesFrappeCoreConstraint('develop', '>=16.68.0,<17.0.0')).toBe(true);
    expect(satisfiesFrappeCoreConstraint('', '>=16.68.0,<17.0.0')).toBe(true);
  });
});

describe('checkAppFrappeCompatibility', () => {
  it('blocks incompatible bench version with clear inline message', () => {
    const result = checkAppFrappeCompatibility({
      benchFrappeVersion: '16.64.0',
      targetBranch: 'version-16',
      frappeCoreByBranch: {
        'version-16': '>=16.68.0,<17.0.0',
      },
    });

    expect(result.compatible).toBe(false);
    expect(result.reason).toBe('Requires Frappe >=16.68.0,<17.0.0');
  });

  it('allows compatible bench version', () => {
    const result = checkAppFrappeCompatibility({
      benchFrappeVersion: '16.70.0',
      targetBranch: 'version-16',
      frappeCoreByBranch: {
        'version-16': '>=16.68.0,<17.0.0',
      },
    });

    expect(result.compatible).toBe(true);
    expect(result.reason).toBeUndefined();
  });
});

describe('getAppUpdateInfo', () => {
  it('detects newer semver version and flags compatibility block', () => {
    const info = getAppUpdateInfo({
      installed: { version: '16.2.0', branch: 'version-16', commit: 'aaa' },
      latestByBranch: { 'version-16': { version: '16.4.0', commit: 'bbb' } },
      benchFrappeVersion: '16.64.0',
      frappeCoreByBranch: { 'version-16': '>=16.68.0,<17.0.0' },
    });

    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe('16.4.0');
    expect(info.blocked).toBe(true);
    expect(info.blockReason).toBe('Requires Frappe >=16.68.0,<17.0.0');
  });

  it('reports no update when version and commit match', () => {
    const info = getAppUpdateInfo({
      installed: { version: '16.4.0', branch: 'version-16', commit: 'bbb' },
      latestByBranch: { 'version-16': { version: '16.4.0', commit: 'bbb' } },
      benchFrappeVersion: '16.70.0',
    });

    expect(info.hasUpdate).toBe(false);
    expect(info.blocked).toBe(false);
  });

  it('does not flag an update when semver matches even if commit differs', () => {
    const info = getAppUpdateInfo({
      installed: { version: '16.4.0', branch: 'version-16', commit: 'aaa' },
      latestByBranch: { 'version-16': { version: '16.4.0', commit: 'bbb' } },
      benchFrappeVersion: '16.70.0',
    });

    expect(info.hasUpdate).toBe(false);
    expect(info.blocked).toBe(false);
  });

  it('detects update by commit when versions are not semver', () => {
    const info = getAppUpdateInfo({
      installed: { version: 'develop', branch: 'develop', commit: 'aaa' },
      latestByBranch: { develop: { version: 'develop', commit: 'bbb' } },
      benchFrappeVersion: 'develop',
    });

    expect(info.hasUpdate).toBe(true);
    expect(info.blocked).toBe(false);
  });
});
