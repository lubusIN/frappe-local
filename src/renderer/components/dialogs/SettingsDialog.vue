<template>
  <SettingsDialog
    v-model:open="isShowing"
    v-model:tab="activeTab"
    size="4xl"
  >
    <template #title>
      Settings
    </template>
    <template #description>
      Manage local bench, update, and runtime settings.
    </template>

    <!-- Sidebar -->
    <SettingsSidebar class="frappe-local-settings-sidebar">
      <SettingsNavGroup
        v-for="group in groups"
        :key="group.label"
        :label="group.label"
      >
        <SettingsNavItem
          v-for="tab in group.tabs"
          :key="tab.value"
          :value="tab.value"
        >
          <template #prefix>
            <span
              :class="[tab.icon, 'size-4 shrink-0']"
              aria-hidden="true"
            />
          </template>
          {{ tab.label }}
        </SettingsNavItem>
      </SettingsNavGroup>
    </SettingsSidebar>

    <!-- Content Pane with Footer -->
    <div class="flex flex-1 flex-col min-w-0 min-h-0">
      <SettingsContent class="flex-1">
        <SettingsPanel
          v-for="tab in tabsList"
          :key="tab.value"
          :value="tab.value"
        >
          <component
            :is="tab.component"
            v-bind="tab.props"
            v-on="tab.events || {}"
          />
        </SettingsPanel>
      </SettingsContent>

      <footer class="flex items-center justify-between gap-4 shrink-0 border-t border-outline-gray-2 px-6 py-3.5 bg-surface-gray-1">
        <div class="flex items-center min-w-0 text-xs text-ink-gray-5">
          <span
            v-if="saving"
            class="flex items-center gap-2"
          >
            <Spinner class="size-3.5" />
            <span>Saving...</span>
          </span>
          <span
            v-else-if="error"
            class="flex items-center gap-1.5 min-w-0 max-w-md text-ink-red-6"
            :title="error"
          >
            <span
              class="lucide-alert-circle size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span class="truncate">{{ error }}</span>
          </span>
          <span
            v-else-if="justSaved"
            class="flex items-center gap-1.5 text-ink-green-6"
          >
            <span
              class="lucide-check size-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>Saved</span>
          </span>
          <span v-else>Saved automatically</span>
        </div>
        <Button
          size="sm"
          variant="outline"
          label="Close"
          @click="isShowing = false"
        />
      </footer>
    </div>
  </SettingsDialog>

  <ConfirmationDialog
    :open="showSshConfirmation"
    title="Restart running benches?"
    :message="sshConfirmationMessage"
    confirm-label="Save & Restart"
    @confirm="onConfirmSshSave"
    @cancel="onCancelSshSave"
  />
</template>

<script setup lang="ts">
import SettingsGeneralTab from '@frappe-local/renderer/components/settings/SettingsGeneralTab.vue';
import SettingsAdvancedTab from '@frappe-local/renderer/components/settings/SettingsAdvancedTab.vue';
import SettingsUpdatesTab from '@frappe-local/renderer/components/settings/SettingsUpdatesTab.vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import { Button, SettingsContent, SettingsDialog, SettingsNavGroup, SettingsNavItem, SettingsPanel, SettingsSidebar, Spinner, toast } from 'frappe-ui';
import { toastTask } from '@frappe-local/renderer/composables/ui/toastTask';
import { markRaw, computed, onBeforeUnmount, onMounted, reactive, ref, watch, type Component } from 'vue';
import type { AvailableTerminal } from '@frappe-local/shared/core';
import { useSettings } from '@frappe-local/renderer/composables/data';
import { useAppHealth, useIpc, useSshKeys } from '@frappe-local/renderer/composables/system';
import { DEFAULT_BREWERY_URL, MIN_PODMAN_MEMORY_MB, type Settings } from '@frappe-local/shared/domain';

interface TabDefinition {
  label: string;
  value: string;
  icon: string;
  component: Component;
  props?: Record<string, unknown>;
  events?: Record<string, unknown>;
}

interface GroupDefinition {
  label: string;
  tabs: TabDefinition[];
}

const appVersion = __APP_VERSION__;

const groups = computed<GroupDefinition[]>(() => [
  {
    label: 'Settings',
    tabs: [
      {
        label: 'General',
        value: 'general',
        icon: 'lucide-settings',
        component: markRaw(SettingsGeneralTab),
        props: {
          form: isCustomTerminalMode.value
            ? { ...form.value, terminalPreference: customTerminalDraft.value }
            : form.value,
          loading: loading.value,
          error: error.value,
          terminalOptions: terminalOptions.value,
          selectedTerminalOption: selectedTerminalOption.value,
        },
        events: {
          'update:selectedTerminalOption': (v: string) => (selectedTerminalOption.value = v),
          'update:field': updateFormField,
          refresh,
          pickStoragePath: onPickStoragePath,
        },
      },
      {
        label: 'Advanced',
        value: 'advanced',
        icon: 'lucide-sliders-horizontal',
        component: markRaw(SettingsAdvancedTab),
        props: {
          form: form.value,
          loading: loading.value,
          error: error.value,
          saving: saving.value,
          systemResources,
          isRestartingSsh: isRestartingSsh.value,
          isWindows: isWindows.value,
          currentMemoryMb: currentMemoryMb.value,
          memorySliderValue: memorySliderValue.value,
          memoryHasChanged: memoryHasChanged.value,
          formatMemory,
          validatingBrewery: validatingBrewery.value,
          breweryValidationMessage: breweryValidationMessage.value,
          breweryValidationSuccess: breweryValidationSuccess.value,
        },
        events: {
          refresh,
          'update:field': updateFormField,
          'update:memorySliderValue': (v: number[]) => (memorySliderValue.value = v),
          useRecommendedMemory,
          resetMemory: () => (pendingMemoryMb.value = null),
          applyMemory: onApplyMemory,
          resetBrewery: resetToDefaultBrewery,
        },
      },
      {
        label: 'Updates',
        value: 'updates',
        icon: 'lucide-download',
        component: markRaw(SettingsUpdatesTab),
        props: {
          form: form.value,
          loading: loading.value,
          error: error.value,
          appVersion,
          updateMessage: updateMessage.value,
          updateStatusTone: updateStatusTone.value,
          isUpdateAvailable: isUpdateAvailable.value,
          isCheckingForUpdates: isCheckingForUpdates.value,
          isDownloadingUpdate: isDownloadingUpdate.value,
          formattedLastChecked: formattedLastChecked.value,
        },
        events: {
          refresh,
          'update:field': updateFormField,
          checkForUpdates: onCheckForUpdates,
          downloadUpdate: onDownloadUpdate,
        },
      },
    ],
  },
]);

const tabsList = computed(() => groups.value.flatMap((g) => g.tabs));

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
}>();

const ipc = useIpc();
const activeTab = ref('general');

const isCheckingForUpdates = ref(false);
const isUpdateAvailable = ref(false);
const isDownloadingUpdate = ref(false);
const updateMessage = ref<string | null>(null);
const updateStatusTone = ref<'idle' | 'available' | 'success' | 'error' | 'info'>('idle');
const lastCheckedAt = ref<string | null>(localStorage.getItem('frappeLocal:lastUpdateCheck'));

const formattedLastChecked = computed(() => {
  if (!lastCheckedAt.value) return 'Never';
  const parsed = new Date(lastCheckedAt.value);
  if (Number.isNaN(parsed.getTime())) return 'Never';
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(parsed);
});

const onCheckForUpdates = async () => {
  isCheckingForUpdates.value = true;
  updateMessage.value = null;
  updateStatusTone.value = 'idle';
  isUpdateAvailable.value = false;
  try {
    const result = await ipc.checkForUpdates();
    lastCheckedAt.value = result.checkedAt;
    localStorage.setItem('frappeLocal:lastUpdateCheck', result.checkedAt);

    if (result.status === 'update-available') {
      updateMessage.value = result.message;
      updateStatusTone.value = 'available';
      isUpdateAvailable.value = true;
      toast.info('Update Available', { description: result.message });
    } else if (result.status === 'up-to-date') {
      const message = result.message || 'You are on the latest version.';
      updateMessage.value = message;
      updateStatusTone.value = 'success';
      toast.success('Up to date', { description: message });
    } else {
      updateMessage.value = result.message;
      updateStatusTone.value = 'info';
      toast.info('Update Check', { description: result.message });
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to check for updates.';
    updateMessage.value = errorMsg;
    updateStatusTone.value = 'error';
    toast.error('Error checking for updates', { description: errorMsg });
  } finally {
    isCheckingForUpdates.value = false;
  }
};

const onDownloadUpdate = async () => {
  isDownloadingUpdate.value = true;
  updateMessage.value = 'Downloading update...';
  updateStatusTone.value = 'info';
  try {
    await ipc.downloadUpdate();
    isUpdateAvailable.value = false;
    updateMessage.value = 'Update downloaded and ready to install.';
    updateStatusTone.value = 'success';
  } catch (err) {
    updateMessage.value = err instanceof Error ? err.message : 'Failed to download update.';
    updateStatusTone.value = 'error';
  } finally {
    isDownloadingUpdate.value = false;
  }
};

const { form, loading, saving, error, originalSettings, refresh, save, configured } = useSettings();
const systemResources = reactive({
  totalMemoryMb: MIN_PODMAN_MEMORY_MB,
  recommendedPodmanMemoryMb: MIN_PODMAN_MEMORY_MB,
  podmanMachineRequired: false,
});
const systemResourcesLoaded = ref(false);
const { health } = useAppHealth();
const isWindows = computed(() => health.value?.platform === 'win32');

const pendingMemoryMb = ref<number | null>(null);

const currentMemoryMb = computed(() => pendingMemoryMb.value ?? form.value.podmanMemoryMb);

const memorySliderValue = computed<number[]>({
  get: () => [currentMemoryMb.value],
  set: ([memoryMb]) => {
    if (typeof memoryMb === 'number') {
      pendingMemoryMb.value = memoryMb;
    }
  },
});

const memoryHasChanged = computed(() => {
  return pendingMemoryMb.value !== null && pendingMemoryMb.value !== form.value.podmanMemoryMb;
});

const justSaved = ref(false);
let savedFeedbackTimeout: ReturnType<typeof setTimeout> | null = null;

const markSaved = () => {
  justSaved.value = true;
  if (savedFeedbackTimeout) clearTimeout(savedFeedbackTimeout);
  savedFeedbackTimeout = setTimeout(() => {
    justSaved.value = false;
  }, 2500);
};

const isShowing = computed({
  get: () => props.open,
  set: (val) => {
    if (!val) {
      isCustomTerminalMode.value = false;
      if (saveTimeout) {
        clearTimeout(saveTimeout);
        saveTimeout = null;
        void onSave();
      }
      emit('close');
    }
  },
});

const onPickStoragePath = async () => {
  const selectedPath = await ipc.pickBenchFolder();
  if (selectedPath) {
    updateFormField('storagePath', selectedPath);
  }
};

const availableTerminals = ref<AvailableTerminal[]>([{ id: 'default', name: 'System Default' }]);
const terminalsLoaded = ref(false);
const isCustomTerminalMode = ref(false);
const customTerminalDraft = ref('');
const terminalOptions = computed(() => [
  ...availableTerminals.value.map((t) => ({ label: t.name, value: t.id })),
  { label: 'Custom...', value: 'custom' },
]);

const selectedTerminalOption = computed({
  get: () => {
    if (isCustomTerminalMode.value) return 'custom';
    const pref = form.value.terminalPreference?.trim() || 'default';
    const exists = availableTerminals.value.some((t) => t.id === pref);
    if (exists) return pref;
    return terminalsLoaded.value ? 'custom' : 'default';
  },
  set: (val: string) => {
    if (val === 'custom') {
      isCustomTerminalMode.value = true;
      const pref = form.value.terminalPreference?.trim() || 'default';
      customTerminalDraft.value = availableTerminals.value.some((t) => t.id === pref) ? '' : pref;
    } else {
      isCustomTerminalMode.value = false;
      customTerminalDraft.value = '';
      form.value = { ...form.value, terminalPreference: val };
    }
  },
});

const formatMemory = (memoryMb: number): string => {
  const memoryGb = memoryMb / 1024;
  return `${Number.isInteger(memoryGb) ? memoryGb : memoryGb.toFixed(1)} GB`;
};

const useRecommendedMemory = (): void => {
  pendingMemoryMb.value = systemResources.recommendedPodmanMemoryMb;
};

const onApplyMemory = async () => {
  if (!memoryHasChanged.value || pendingMemoryMb.value === null) return;

  const previousMemoryMb = form.value.podmanMemoryMb;
  const nextMemoryMb = pendingMemoryMb.value;
  suppressNextAutoSave = true;
  updateFormField('podmanMemoryMb', nextMemoryMb);

  const promise = save().then(() => {
    if (error.value) {
      throw new Error(error.value);
    }
    pendingMemoryMb.value = null;
    markSaved();
  }).catch((err: unknown) => {
    suppressNextAutoSave = true;
    updateFormField('podmanMemoryMb', previousMemoryMb);
    throw err;
  });

  toastTask(promise, {
    loading: 'Updating memory and restarting environment',
    success: 'Memory updated and environment restarted.',
    error: (err: unknown) => `Failed to apply memory changes: ${(err as Error)?.message || err}`,
  });
};

const { showSshConfirmation, pendingSshValue, isRestartingSsh, handleSshToggle, performSshSave } = useSshKeys();

const sshConfirmationMessage = computed(() => {
  const action = pendingSshValue.value ? 'Enabling' : 'Disabling';
  return `${action} SSH key sharing will restart all running benches.`;
});

const validatingBrewery = ref(false);
const breweryValidationMessage = ref('');
const breweryValidationSuccess = ref(true);

const resetToDefaultBrewery = () => {
  updateFormField('breweryUrl', DEFAULT_BREWERY_URL);
  breweryValidationMessage.value = '';
};

const performSave = async () => {
  await save();
  if (!error.value) {
    markSaved();
  }
};

const updateFormField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
  if (key === 'terminalPreference' && isCustomTerminalMode.value) {
    const nextDraft = String(value ?? '');
    customTerminalDraft.value = nextDraft;
    if (!nextDraft.trim()) {
      return;
    }
  }
  form.value = {
    ...form.value,
    [key]: value,
  };
};

const hasNonSshChanges = (): boolean => {
  if (!originalSettings.value) return true;
  return JSON.stringify({ ...form.value, shareSshKeys: false }) !==
    JSON.stringify({ ...originalSettings.value, shareSshKeys: false });
};

const onSave = async () => {
  if (saving.value || validatingBrewery.value) {
    if (saveTimeout) clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => onSave(), 500);
    return;
  }

  breweryValidationMessage.value = '';
  if (form.value.breweryUrl && form.value.breweryUrl.trim() && form.value.breweryUrl !== originalSettings.value?.breweryUrl) {
    validatingBrewery.value = true;
    breweryValidationMessage.value = 'Validating app registry endpoint...';
    try {
      const validation = await ipc.validateBreweryUrl(form.value.breweryUrl.trim());
      if (!validation.valid) {
        breweryValidationSuccess.value = false;
        breweryValidationMessage.value = `Validation failed: ${validation.error || 'Could not fetch app catalog from this URL.'}`;
        return;
      }
      breweryValidationSuccess.value = true;
      breweryValidationMessage.value = `Verified! Found ${validation.appCount} apps.`;
    } catch (err) {
      breweryValidationSuccess.value = false;
      breweryValidationMessage.value = `Validation error: ${err instanceof Error ? err.message : String(err)}`;
      return;
    } finally {
      validatingBrewery.value = false;
    }
  }

  if (originalSettings.value && form.value.shareSshKeys !== originalSettings.value.shareSshKeys) {
    const newSshValue = form.value.shareSshKeys;
    await handleSshToggle(newSshValue, async () => {
      let generalSaveFailed = false;
      if (hasNonSshChanges()) {
        await save();
        generalSaveFailed = Boolean(error.value);
      }
      const ok = await performSshSave(newSshValue, false);
      if (ok && !generalSaveFailed) {
        await refresh();
        markSaved();
      } else if (ok && generalSaveFailed && originalSettings.value) {
        originalSettings.value = { ...originalSettings.value, shareSshKeys: newSshValue };
        error.value = error.value || 'SSH setting saved, but other changes failed to save.';
      }
    });
  } else {
    await performSave();
  }
};

let saveTimeout: ReturnType<typeof setTimeout> | null = null;
let suppressNextAutoSave = false;

const scheduleAutoSave = () => {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => {
    saveTimeout = null;
    void onSave();
  }, 500);
};

watch(
  form,
  (newForm) => {
    if (loading.value) return;
    if (suppressNextAutoSave) {
      suppressNextAutoSave = false;
      return;
    }
    if (!originalSettings.value) return;
    if (JSON.stringify(newForm) === JSON.stringify(originalSettings.value)) return;

    scheduleAutoSave();
  },
  { deep: true }
);

const onConfirmSshSave = async () => {
  showSshConfirmation.value = false;
  let generalSaveFailed = false;
  if (hasNonSshChanges()) {
    await save();
    generalSaveFailed = Boolean(error.value);
  }
  const ok = await performSshSave(pendingSshValue.value, true);
  if (ok && !generalSaveFailed) {
    await refresh();
    markSaved();
  } else if (ok && generalSaveFailed && originalSettings.value) {
    originalSettings.value = { ...originalSettings.value, shareSshKeys: pendingSshValue.value };
    error.value = error.value || 'SSH setting saved, but other changes failed to save.';
  }
};

const onCancelSshSave = () => {
  showSshConfirmation.value = false;
  suppressNextAutoSave = true;
  form.value = {
    ...form.value,
    shareSshKeys: originalSettings.value?.shareSshKeys ?? false,
  };
  if (hasNonSshChanges()) {
    scheduleAutoSave();
  }
};

onMounted(async () => {
  try {
    Object.assign(systemResources, await ipc.getSystemResources());
    systemResourcesLoaded.value = true;
  } catch {
    // Keep the safe 4 GB fallback when host resource detection is unavailable.
  }

  try {
    availableTerminals.value = await ipc.getAvailableTerminals();
  } catch {
    availableTerminals.value = [{ id: 'default', name: 'System Default' }];
  } finally {
    terminalsLoaded.value = true;
  }
});

watch(
  [systemResourcesLoaded, loading],
  ([resourcesReady, settingsLoading]) => {
    if (!resourcesReady || settingsLoading) {
      return;
    }
    const clampedMemory = configured.value
      ? Math.min(
        Math.max(form.value.podmanMemoryMb, MIN_PODMAN_MEMORY_MB),
        systemResources.totalMemoryMb
      )
      : systemResources.recommendedPodmanMemoryMb;
    if (form.value.podmanMemoryMb !== clampedMemory) {
      suppressNextAutoSave = true;
      form.value.podmanMemoryMb = clampedMemory;
    }
  },
  { immediate: true }
);

onBeforeUnmount(() => {
  if (saveTimeout) clearTimeout(saveTimeout);
  if (savedFeedbackTimeout) clearTimeout(savedFeedbackTimeout);
});
</script>

<style>
@media (min-width: 640px) {
  div:has(> .frappe-local-settings-sidebar) {
    height: min(560px, calc(100vh - 8rem));
    min-height: 480px;
  }
}
</style>
