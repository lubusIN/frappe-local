import { describe, expect, it } from 'vitest';
import type { CustomAppListItem } from '@frappe-local/shared/core';
import {
  mapCustomAppDomainToRecord,
  mapCustomAppRecordToDomain,
  type CustomAppItem,
} from '@frappe-local/shared/domain';
import {
  CUSTOM_APPS_EXPORT_VERSION,
  analyzeCustomAppsImport,
  parseAndValidateCustomAppsImport,
  serializeCustomAppsExport,
} from '@frappe-local/renderer/utils/custom-apps/transfer';

const sampleApp: CustomAppListItem = {
  id: 'app-1',
  name: 'my_app',
  title: 'My App',
  description: 'A sample custom app',
  type: 'github',
  source: 'https://github.com/org/my_app',
  branch: 'version-15',
  installBranches: { 'version-15': 'version-15' },
  requiredApps: ['frappe'],
  releases: [
    {
      version: '1.0.0',
      branch: 'version-15',
      commit: 'abc123',
      frappe_core: '15.0.0',
      channel: 'stable',
    },
  ],
  compatibility: {
    minimumFrappeVersion: '15.0.0',
    supportedBenchVersions: ['15'],
    frappeCoreByBranch: { 'version-15': '15.0.0' },
  },
  icon: 'data:image/png;base64,abc',
  license: 'MIT',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

describe('custom apps export/import transfer utils', () => {
  it('exports all app metadata without timestamps', () => {
    const raw = serializeCustomAppsExport([sampleApp]);
    const parsed = JSON.parse(raw);

    expect(parsed.version).toBe(CUSTOM_APPS_EXPORT_VERSION);
    expect(parsed.exportedAt).toBeTypeOf('string');
    expect(parsed.apps).toHaveLength(1);
    expect(parsed.apps[0]).toEqual({
      id: 'app-1',
      name: 'my_app',
      title: 'My App',
      description: 'A sample custom app',
      type: 'github',
      source: 'https://github.com/org/my_app',
      branch: 'version-15',
      installBranches: { 'version-15': 'version-15' },
      requiredApps: ['frappe'],
      releases: sampleApp.releases,
      compatibility: sampleApp.compatibility,
      icon: 'data:image/png;base64,abc',
      license: 'MIT',
    });
    expect(parsed.apps[0].createdAt).toBeUndefined();
    expect(parsed.apps[0].updatedAt).toBeUndefined();
  });

  it('rejects invalid JSON and malformed export files', () => {
    expect(parseAndValidateCustomAppsImport('{invalid')).toMatchObject({ ok: false });
    expect(parseAndValidateCustomAppsImport(JSON.stringify({ version: 2, apps: [] }))).toMatchObject({ ok: false });
    expect(parseAndValidateCustomAppsImport(JSON.stringify({ version: 1, apps: [] }))).toMatchObject({ ok: false });
    expect(
      parseAndValidateCustomAppsImport(
        JSON.stringify({ version: 1, apps: [{ name: 'only_name' }] })
      )
    ).toMatchObject({ ok: false });
  });

  it('rejects duplicate apps within an import file', () => {
    const dupByName = JSON.stringify({
      version: 1,
      apps: [
        { name: 'dup_app', type: 'github', source: 'https://github.com/org/a' },
        { name: 'DUP_APP', type: 'github', source: 'https://github.com/org/b' },
      ],
    });
    expect(parseAndValidateCustomAppsImport(dupByName)).toMatchObject({ ok: false });

    const dupBySource = JSON.stringify({
      version: 1,
      apps: [
        { name: 'app_a', type: 'github', source: 'https://github.com/org/repo.git' },
        { name: 'app_b', type: 'github', source: 'https://github.com/org/repo/' },
      ],
    });
    expect(parseAndValidateCustomAppsImport(dupBySource)).toMatchObject({ ok: false });
  });

  it('detects conflicts with existing apps by id, name, or source', () => {
    const existing: CustomAppListItem[] = [sampleApp];
    const analysis = analyzeCustomAppsImport(
      [
        { name: 'new_app', type: 'local', source: '/tmp/new_app' },
        { id: 'app-1', name: 'renamed', type: 'github', source: 'https://github.com/org/other' },
        { name: 'MY_APP', type: 'github', source: 'https://github.com/org/another' },
        { name: 'alias_app', type: 'github', source: 'https://github.com/org/my_app.git' },
      ],
      existing
    );

    expect(analysis.newApps).toHaveLength(1);
    expect(analysis.newApps[0]?.name).toBe('new_app');
    expect(analysis.conflicts.map((c) => c.reason)).toEqual(['id', 'name', 'source']);
  });

  it('detects conflicts between https and ssh github URLs for the same repo', () => {
    const analysis = analyzeCustomAppsImport(
      [{ name: 'alias_ssh', type: 'github', source: 'git@github.com:org/my_app.git' }],
      [sampleApp]
    );

    expect(analysis.newApps).toHaveLength(0);
    expect(analysis.conflicts).toHaveLength(1);
    expect(analysis.conflicts[0]?.reason).toBe('source');
  });

  it('preserves all metadata through storage record mapping round-trip', () => {
    const domainApp: CustomAppItem = {
      id: sampleApp.id,
      name: sampleApp.name,
      title: sampleApp.title,
      description: sampleApp.description,
      type: sampleApp.type,
      source: sampleApp.source,
      branch: sampleApp.branch,
      installBranches: sampleApp.installBranches,
      requiredApps: sampleApp.requiredApps,
      releases: sampleApp.releases,
      compatibility: {
        ...sampleApp.compatibility,
        maximumFrappeVersion: '16.0.0',
      },
      icon: sampleApp.icon,
      license: sampleApp.license,
      timestamps: {
        createdAt: sampleApp.createdAt!,
        updatedAt: sampleApp.updatedAt!,
      },
    };

    const record = mapCustomAppDomainToRecord(domainApp);
    const roundTripped = mapCustomAppRecordToDomain(record);

    expect(roundTripped).toEqual(domainApp);
  });
});
