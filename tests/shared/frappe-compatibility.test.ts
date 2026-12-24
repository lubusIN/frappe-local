import { describe, expect, it } from 'vitest';
import {
  checkAppFrappeCompatibility,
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
