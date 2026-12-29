import { ref } from 'vue';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';
import { useStatusPolling } from '@frappe-local/renderer/composables/system/useStatusPolling';
import type { LifecycleLogItem, SiteCreateInput, SiteListItem, SiteUpdateInput } from '@frappe-local/shared/core';

import { humanizeCreateFailure, stripIpcPrefix } from '@frappe-local/shared/core';

const sites = ref<SiteListItem[]>([]);
const loading = ref(false);
const creating = ref(false);
const updating = ref(false);
const deleting = ref(false);
const loadingLogs = ref(false);
const openingFolder = ref(false);
const error = ref<string | null>(null);
const successMessage = ref<string | null>(null);
const deletingIds = ref<Map<string, string>>(new Map());

export const useSites = () => {

  const load = async (silent = false) => {
    if (!silent) {
      loading.value = true;
      error.value = null;
    }

    try {
      const ipc = useIpc();
      const newList = await ipc.listSites();

      // Check for completed deletions
      for (const [id] of deletingIds.value.entries()) {
        if (!newList.some((s) => s.id === id)) {
          deletingIds.value.delete(id);
        }
      }

      sites.value = newList;
      if (!silent) {
        error.value = null;
      }
    } catch (err) {
      // Keep current rows rendered during background refresh failures.
      if (!silent || sites.value.length === 0) {
        error.value = stripIpcPrefix(String(err));
        if (sites.value.length === 0) {
          sites.value = [];
        }
      }
    } finally {
      if (!silent) {
        loading.value = false;
      }
    }
  };

  const create = async (input: SiteCreateInput) => {
    creating.value = true;
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const created = await ipc.createSite(input);
      if (created) {
        sites.value = [created, ...sites.value.filter((s) => s.id !== created.id)];
        return created;
      }
    } catch (err) {
      error.value = humanizeCreateFailure('site', stripIpcPrefix(String(err)));
    } finally {
      creating.value = false;
    }
  };

  const update = async (id: string, input: SiteUpdateInput) => {
    updating.value = true;
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const updated = await ipc.updateSite(id, input);

      if (!updated) {
        error.value = 'Unable to update site.';
        return false;
      }

      sites.value = sites.value.map((site) => (site.id === id ? updated : site));
      const isAppsOnlyUpdate =
        Array.isArray(input.apps) &&
        input.status === undefined &&
        input.name === undefined &&
        input.path === undefined &&
        input.benchId === undefined;

      if (!isAppsOnlyUpdate && input.status !== 'ready') {
        successMessage.value = `Updated site ${updated.name}.`;
      }
      return true;
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
      return false;
    } finally {
      updating.value = false;
    }
  };

  const remove = async (id: string) => {
    deleting.value = true;
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const site = sites.value.find((s) => s.id === id);
      if (site) {
        deletingIds.value.set(id, site.name);
      }

      const deleted = await ipc.deleteSite(id);
      if (!deleted) {
        deletingIds.value.delete(id);
        error.value = 'Failed to delete site.';
        return false;
      }
      await load();
      return true;
    } catch (err) {
      deletingIds.value.delete(id);
      const message = err instanceof Error ? err.message : String(err);
      error.value = stripIpcPrefix(message);
      return false;
    } finally {
      deleting.value = false;
    }
  };

  const listLogs = async (id: string): Promise<LifecycleLogItem[]> => {
    loadingLogs.value = true;
    error.value = null;

    try {
      const ipc = useIpc();
      return await ipc.listSiteLogs(id);
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
      return [];
    } finally {
      loadingLogs.value = false;
    }
  };

  const cleanCache = async (id: string) => {
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const started = await ipc.cleanSiteCache(id);
      if (!started) {
        error.value = 'Unable to clean cache. Ensure the site is valid.';
        return false;
      }
      return true;
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
      return false;
    }
  };

  const migrate = async (id: string) => {
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const started = await ipc.migrateSite(id);
      if (!started) {
        error.value = 'Unable to start site migration. Ensure the site is valid.';
        return false;
      }
      return true;
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
      return false;
    }
  };

  const openFolder = async (id: string) => {
    openingFolder.value = true;
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const opened = await ipc.openSiteFolder(id);
      if (!opened) {
        error.value = 'Unable to open site folder. Verify the path exists.';
        return;
      }
      const site = sites.value.find((s) => s.id === id);
      successMessage.value = site ? `Site ${site.name} folder opened.` : 'Site folder opened.';
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
    } finally {
      openingFolder.value = false;
    }
  };

  const openShell = async (id: string) => {
    error.value = null;
    successMessage.value = null;

    try {
      const ipc = useIpc();
      const opened = await ipc.openSiteShell(id);
      if (!opened) {
        error.value = 'Unable to open site shell. Verify the bench is running.';
        return;
      }
      const site = sites.value.find((s) => s.id === id);
      successMessage.value = site ? `Shell opened for ${site.name}.` : 'Site shell opened.';
    } catch (err) {
      error.value = stripIpcPrefix(String(err));
    }
  };

  return {
    sites,
    loading,
    creating,
    updating,
    deleting,
    loadingLogs,
    openingFolder,
    error,
    successMessage,
    create,
    update,
    remove,
    cleanCache,
    migrate,
    listLogs,
    openFolder,
    openShell,
    refresh: load,
  };
};

// AppShell owns polling; other consumers only access the shared state.
export const useSitesPolling = () => {
  const { refresh } = useSites();
  useStatusPolling(sites, deletingIds, refresh);
};
