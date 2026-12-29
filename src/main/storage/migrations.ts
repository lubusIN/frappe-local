import type { StorageSnapshot } from '@frappe-local/main/storage';

export type StorageMigrationContext = {
  readonly now: () => string;
};

export type StorageMigration = {
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly description: string;
  readonly migrate: (snapshot: unknown, context: StorageMigrationContext) => StorageSnapshot;
};

export const storageMigrations: readonly StorageMigration[] = [];

export const runStorageMigrations = (
  snapshot: unknown,
  targetVersion: number,
  migrations: readonly StorageMigration[] = storageMigrations,
  context: StorageMigrationContext = { now: () => new Date().toISOString() }
): StorageSnapshot => {
  let currentSnapshot = snapshot as { schemaVersion: number };
  if (
    !currentSnapshot ||
    typeof currentSnapshot !== 'object' ||
    typeof currentSnapshot.schemaVersion !== 'number' ||
    !Number.isInteger(currentSnapshot.schemaVersion)
  ) {
    throw new Error('Invalid storage snapshot: missing integer schemaVersion.');
  }

  let steps = 0;
  const maxSteps = migrations.length + 1;
  while (currentSnapshot.schemaVersion < targetVersion) {
    if (++steps > maxSteps) {
      throw new Error(`Storage migration loop detected while migrating to version ${targetVersion}.`);
    }
    const currentVersion = currentSnapshot.schemaVersion;
    const migration = migrations.find((entry) => entry.fromVersion === currentVersion);
    if (!migration) {
      throw new Error(`No storage migration found from version ${currentVersion} to ${targetVersion}.`);
    }
    if (migration.toVersion <= currentVersion || migration.toVersion > targetVersion) {
      throw new Error(
        `Invalid storage migration target version ${migration.toVersion} from ${currentVersion} (target ${targetVersion}).`
      );
    }

    const nextSnapshot = migration.migrate(currentSnapshot, context);
    if (nextSnapshot.schemaVersion !== migration.toVersion) {
      throw new Error(
        `Storage migration ${currentVersion}->${migration.toVersion} returned unexpected schemaVersion ${nextSnapshot.schemaVersion}.`
      );
    }
    currentSnapshot = nextSnapshot;
  }

  return currentSnapshot as StorageSnapshot;
};
