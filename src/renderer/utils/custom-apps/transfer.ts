import { z } from 'zod';
import {
  CreateCustomAppInputSchema,
  type CreateCustomAppInput,
} from '@frappe-local/shared/domain';
import type { CustomAppListItem } from '@frappe-local/shared/core';

export const CUSTOM_APPS_EXPORT_VERSION = 1;

export const CustomAppsExportFileSchema = z.object({
  version: z.literal(CUSTOM_APPS_EXPORT_VERSION),
  exportedAt: z.string().optional(),
  apps: z.array(CreateCustomAppInputSchema).min(1, 'File does not contain any apps.'),
});

export type CustomAppsExportFile = z.infer<typeof CustomAppsExportFileSchema>;

export type CustomAppImportConflict = {
  existing: CustomAppListItem;
  incoming: CreateCustomAppInput;
  reason: 'id' | 'name' | 'source';
};

export type CustomAppImportAnalysis = {
  newApps: CreateCustomAppInput[];
  conflicts: CustomAppImportConflict[];
};

const normalizeName = (name: string): string => name.trim().toLowerCase();

const normalizeSource = (type: 'github' | 'local', source: string): string => {
  const trimmed = source.trim().replace(/[\\/]+$/, '');
  if (type === 'github') {
    return trimmed
      .toLowerCase()
      .replace(/\.git$/, '')
      .replace(/^(?:https?:\/\/(?:www\.)?github\.com\/|ssh:\/\/git@github\.com\/|git@github\.com:)/, '');
  }
  return trimmed;
};

const toExportedApp = (app: CustomAppListItem): CreateCustomAppInput => {
  const payload: CreateCustomAppInput = {
    id: app.id,
    name: app.name,
    type: app.type,
    source: app.source,
    ...(app.title !== undefined ? { title: app.title } : {}),
    ...(app.description !== undefined ? { description: app.description } : {}),
    ...(app.branch !== undefined ? { branch: app.branch } : {}),
    ...(app.installBranches !== undefined ? { installBranches: app.installBranches } : {}),
    ...(app.requiredApps !== undefined ? { requiredApps: app.requiredApps } : {}),
    ...(app.releases !== undefined ? { releases: app.releases } : {}),
    ...(app.compatibility !== undefined ? { compatibility: app.compatibility } : {}),
    ...(app.icon !== undefined ? { icon: app.icon } : {}),
    ...(app.license !== undefined ? { license: app.license } : {}),
  };

  return payload;
};

export const serializeCustomAppsExport = (apps: readonly CustomAppListItem[]): string => {
  const payload: CustomAppsExportFile = {
    version: CUSTOM_APPS_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    apps: apps.map(toExportedApp),
  };

  return JSON.stringify(payload, null, 2);
};

export const parseAndValidateCustomAppsImport = (
  rawJson: string
): { ok: true; apps: CreateCustomAppInput[] } | { ok: false; error: string } => {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Please select a valid My Apps export file.' };
  }

  const result = CustomAppsExportFileSchema.safeParse(parsedJson);
  if (!result.success) {
    const firstIssue = result.error.issues[0];
    const location = firstIssue?.path.length ? ` (${firstIssue.path.join('.')})` : '';
    const message = firstIssue?.message ?? 'Invalid file format.';
    return {
      ok: false,
      error: `Invalid My Apps export file${location}: ${message}`,
    };
  }

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const seenSources = new Set<string>();

  for (const app of result.data.apps) {
    const label = app.title || app.name;
    const normalizedName = normalizeName(app.name);
    const sourceKey = `${app.type}:${normalizeSource(app.type, app.source)}`;

    if (app.id) {
      if (seenIds.has(app.id)) {
        return { ok: false, error: `Duplicate app ID "${app.id}" found in import file (${label}).` };
      }
      seenIds.add(app.id);
    }

    if (seenNames.has(normalizedName)) {
      return { ok: false, error: `Duplicate app name "${app.name}" found in import file.` };
    }
    seenNames.add(normalizedName);

    if (seenSources.has(sourceKey)) {
      return { ok: false, error: `Duplicate app source "${app.source}" found in import file (${label}).` };
    }
    seenSources.add(sourceKey);
  }

  return { ok: true, apps: result.data.apps };
};

export const analyzeCustomAppsImport = (
  incomingApps: readonly CreateCustomAppInput[],
  existingApps: readonly CustomAppListItem[]
): CustomAppImportAnalysis => {
  const newApps: CreateCustomAppInput[] = [];
  const conflicts: CustomAppImportConflict[] = [];

  for (const incoming of incomingApps) {
    const incomingName = normalizeName(incoming.name);
    const incomingSource = normalizeSource(incoming.type, incoming.source);

    const matchById = incoming.id
      ? existingApps.find((existing) => existing.id === incoming.id)
      : undefined;
    if (matchById) {
      conflicts.push({ existing: matchById, incoming, reason: 'id' });
      continue;
    }

    const matchByName = existingApps.find(
      (existing) => normalizeName(existing.name) === incomingName
    );
    if (matchByName) {
      conflicts.push({ existing: matchByName, incoming, reason: 'name' });
      continue;
    }

    const matchBySource = existingApps.find(
      (existing) =>
        existing.type === incoming.type &&
        normalizeSource(existing.type, existing.source) === incomingSource
    );
    if (matchBySource) {
      conflicts.push({ existing: matchBySource, incoming, reason: 'source' });
      continue;
    }

    newApps.push(incoming);
  }

  return { newApps, conflicts };
};
