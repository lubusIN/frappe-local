import { beforeEach, describe, expect, it } from 'vitest';
import { useCommandPalette } from '../../../src/renderer/composables/ui/useCommandPalette';
import { isAppRepoUrl, matchesQuery } from '../../../src/renderer/utils/command-palette';

describe('useCommandPalette', () => {
  beforeEach(() => {
    useCommandPalette().close();
  });

  it('opens, closes, and toggles state', () => {
    const palette = useCommandPalette();
    expect(palette.isOpen.value).toBe(false);

    palette.open();
    expect(palette.isOpen.value).toBe(true);

    palette.toggle();
    expect(palette.isOpen.value).toBe(false);

    palette.toggle();
    expect(palette.isOpen.value).toBe(true);

    palette.close();
    expect(palette.isOpen.value).toBe(false);
  });
});

describe('command-palette utils', () => {
  it('detects valid HTTP(S) and SSH git repository URLs', () => {
    expect(isAppRepoUrl('https://github.com/frappe/hrms')).toBe(true);
    expect(isAppRepoUrl('http://github.com/frappe/erpnext.git')).toBe(true);
    expect(isAppRepoUrl('git@github.com:frappe/crm.git')).toBe(true);
    expect(isAppRepoUrl('  https://github.com/frappe/helpdesk  ')).toBe(true);
  });

  it('rejects plain search queries and malformed URLs', () => {
    expect(isAppRepoUrl('')).toBe(false);
    expect(isAppRepoUrl('hrms')).toBe(false);
    expect(isAppRepoUrl('create site')).toBe(false);
    expect(isAppRepoUrl('ftp://example.com/repo')).toBe(false);
    expect(isAppRepoUrl('https://github.com/frappe/hrms extra')).toBe(false);
  });

  it('matches queries case-insensitively across multiple fields', () => {
    expect(matchesQuery('', 'alpha', 'beta')).toBe(true);
    expect(matchesQuery('  ', 'alpha')).toBe(true);
    expect(matchesQuery('HRMS', 'Frappe HR', 'hrms')).toBe(true);
    expect(matchesQuery('v15', 'bench-one', 'version-15')).toBe(false);
    expect(matchesQuery('version-15', 'bench-one', null, undefined, 'version-15')).toBe(true);
  });
});
