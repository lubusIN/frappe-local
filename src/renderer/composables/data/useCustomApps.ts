import { getCurrentInstance, onMounted, ref } from 'vue';
import type { CustomAppListItem } from '@frappe-local/shared/core';
import { stripIpcPrefix } from '@frappe-local/shared/core';
import type { CreateCustomAppInput, UpdateCustomAppInput } from '@frappe-local/shared/domain';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';

export type PendingCustomApp = {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly type: 'github' | 'local';
  readonly source: string;
  readonly status: 'extracting' | 'failed';
  readonly error?: string;
};

const deriveAppNameFromSource = (type: 'github' | 'local', source: string): string => {
  const trimmed = source.trim().replace(/\/+$/, '').replace(/\.git$/i, '');
  if (type === 'github') {
    const parts = trimmed.split(/[/:]/).filter(Boolean);
    return parts[parts.length - 1] || 'custom-app';
  }
  const parts = trimmed.split(/[/\\]/).filter(Boolean);
  return parts[parts.length - 1] || 'custom-app';
};

const customApps = ref<CustomAppListItem[]>([]);
const pendingCustomApps = ref<PendingCustomApp[]>([]);
const loading = ref(false);
const updating = ref(false);
const deleting = ref(false);
const error = ref<string | null>(null);
const successMessage = ref<string | null>(null);

export const useCustomApps = () => {

  const ipc = useIpc();

  const load = async (silent = false) => {
    if (!silent) {
      loading.value = true;
      error.value = null;
    }
    try {
      customApps.value = await ipc.listCustomApps();
      if (!silent) {
        error.value = null;
      }
    } catch (e) {
      if (!silent || customApps.value.length === 0) {
        error.value = stripIpcPrefix(e instanceof Error ? e.message : String(e));
      }
    } finally {
      if (!silent) {
        loading.value = false;
      }
    }
  };

  const create = async (input: CreateCustomAppInput) => {
    updating.value = true;
    error.value = null;
    try {
      const created = await ipc.createCustomApp(input);
      successMessage.value = `Created custom app ${created.title || created.name}`;
      await load();
      return created;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      updating.value = false;
    }
  };

  const update = async (id: string, input: UpdateCustomAppInput) => {
    updating.value = true;
    error.value = null;
    try {
      const updated = await ipc.updateCustomApp(id, input);
      if (updated) {
        successMessage.value = `Updated custom app ${updated.title || updated.name}`;
        await load();
      }
      return updated;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      updating.value = false;
    }
  };

  const checkAppUsage = async (id: string) => {
    try {
      const app = customApps.value.find(a => a.id === id);
      if (!app) return { inUse: false, benches: [], sites: [] };
      
      const identifiers = [app.id, app.name];
      if (app.title && !identifiers.includes(app.title)) {
        identifiers.push(app.title);
      }
      
      return await ipc.checkAppUsage(identifiers);
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    }
  };

  const remove = async (id: string) => {
    deleting.value = true;
    error.value = null;
    try {
      const success = await ipc.deleteCustomApp(id);
      if (success) {
        successMessage.value = `Deleted custom app`;
        await load();
      }
      return success;
    } catch (e) {
      error.value = e instanceof Error ? e.message : String(e);
      throw e;
    } finally {
      deleting.value = false;
    }
  };

  if (getCurrentInstance()) {
    onMounted(() => {
      void load();
    });
  }

  const openInEditor = async (appName: string, inContainer = false) => {
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const opened = await ipc.openAppInEditor(null, appName, inContainer);
      if (customApps.value.length === 0) {
        await load(true);
      }
      const appItem = customApps.value.find((a) => a.id === appName || a.name === appName || a.title === appName);
      const appTitle = appItem?.title || appItem?.name || appName;
      if (!opened) {
        error.value = inContainer
          ? `Unable to open app ${appTitle} in Dev Container. Verify a bench with this app is running.`
          : `Unable to open app ${appTitle} in VS Code. Verify VS Code ("code" CLI) is installed and path exists.`;
        return;
      }
      successMessage.value = `${inContainer ? 'Dev Container' : 'VS Code'} opened for app ${appTitle}.`;
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
    }
  };

  const runPendingExtraction = async (pending: PendingCustomApp) => {
    const task = (async () => {
      const metadata = await ipc.extractCustomApp(pending.type, pending.source);
      if (!metadata) {
        throw new Error('Failed to extract app metadata');
      }
      const created = await ipc.createCustomApp({
        name: metadata.name,
        title: metadata.title,
        description: metadata.description || '',
        type: pending.type,
        source: pending.source,
        branch: metadata.branch,
        license: metadata.license,
        requiredApps: metadata.requiredApps,
        installBranches: metadata.installBranches,
        releases: metadata.releases,
        compatibility: metadata.compatibility,
        icon: metadata.icon,
      });
      customApps.value = [created, ...customApps.value.filter((item) => item.id !== created.id)];
      await load(true);
      pendingCustomApps.value = pendingCustomApps.value.filter((item) => item.id !== pending.id);
      return created;
    })();

    toastTask(task, {
      loading: `Adding ${pending.title}…`,
      success: `Added ${pending.title}`,
      error: `Failed to add ${pending.title}`,
    });

    try {
      await task;
    } catch (err) {
      const message = stripIpcPrefix(err instanceof Error ? err.message : String(err)) || 'Failed to extract app metadata';
      pendingCustomApps.value = pendingCustomApps.value.map((item) =>
        item.id === pending.id
          ? { ...item, status: 'failed', error: message }
          : item
      );
    }
  };

  const enqueue = (type: 'github' | 'local', source: string): PendingCustomApp => {
    const normalizedSource = source.trim().replace(/[\\/]+$/, '').toLowerCase();
    const existingPending = pendingCustomApps.value.find(
      (item) => item.status === 'extracting' && item.type === type && item.source.trim().replace(/[\\/]+$/, '').toLowerCase() === normalizedSource
    );
    if (existingPending) {
      return existingPending;
    }
    const name = deriveAppNameFromSource(type, source);
    const pending: PendingCustomApp = {
      id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name,
      title: name,
      description: 'Fetching app details…',
      type,
      source,
      status: 'extracting',
    };
    pendingCustomApps.value = [pending, ...pendingCustomApps.value];
    void runPendingExtraction(pending);
    return pending;
  };

  const retryPending = (id: string) => {
    const existing = pendingCustomApps.value.find((item) => item.id === id);
    if (!existing || existing.status === 'extracting') return;
    const updated: PendingCustomApp = {
      ...existing,
      status: 'extracting',
      error: undefined,
    };
    pendingCustomApps.value = pendingCustomApps.value.map((item) =>
      item.id === id ? updated : item
    );
    void runPendingExtraction(updated);
  };

  const dismissPending = (id: string) => {
    pendingCustomApps.value = pendingCustomApps.value.filter((item) => item.id !== id);
  };

  return {
    customApps,
    pendingCustomApps,
    loading,
    updating,
    deleting,
    error,
    successMessage,
    create,
    update,
    remove,
    enqueue,
    retryPending,
    dismissPending,
    checkAppUsage,
    openInEditor,
    refresh: load,
  };
};
