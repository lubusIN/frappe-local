import type { StorageAdapter } from '@frappe-local/main/storage';
import { SettingsSchema, type Settings, type UpdateSettingsInput } from '@frappe-local/shared/domain';

export class SettingsRepository {
  constructor(private readonly adapter: StorageAdapter) {}

  async get(): Promise<Settings | null> {
    const snapshot = await this.adapter.readSnapshot();
    return snapshot.settings;
  }

  async set(input: UpdateSettingsInput): Promise<Settings> {
    let result: Settings | null = null;

    await this.adapter.transaction(async (snapshot) => {
      const existing = snapshot.settings ?? {};
      const merged = SettingsSchema.parse({ ...existing, ...input });
      result = merged;
      return { snapshot: { ...snapshot, settings: merged }, result: undefined };
    });

    // result is always assigned by the transaction above
    return result!;
  }

  async findAll(): Promise<Settings[]> {
    const s = await this.get();
    return s ? [s] : [];
  }

  async update(input: UpdateSettingsInput): Promise<Settings> {
    return this.set(input);
  }

  async patch(input: UpdateSettingsInput): Promise<Settings | null> {
    return this.adapter.transaction(async (snapshot) => {
      if (!snapshot.settings) {
        return { snapshot, result: null };
      }

      const merged = SettingsSchema.parse({ ...snapshot.settings, ...input });
      return { snapshot: { ...snapshot, settings: merged }, result: merged };
    });
  }
}
