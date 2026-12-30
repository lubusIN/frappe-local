<template>
  <DesktopShell
    :scroll="false"
    class="w-screen h-screen overflow-hidden bg-surface-base"
  >
    <template #sidebar>
      <Sidebar
        v-model:collapsed="isCollapsed"
        collapsed-width="4.25rem"
        class="border-r border-outline-gray-1 bg-surface-gray-1"
      >
        <TooltipProvider
          :hover-delay="0"
          :skip-delay="0"
        >
          <div class="flex h-full flex-col py-2">
            <!-- Header -->
            <div
              class="flex items-center mx-2 p-3 transition-all duration-300 [-webkit-app-region:drag]"
              :class="[
                isCollapsed ? 'justify-center' : '',
                isWinOrLinux ? 'pt-3' : 'pt-8'
              ]"
            >
              <AppLogo />
              <div 
                v-if="!isCollapsed"
                class="flex flex-col ml-3 truncate transition-all duration-300"
              >
                <span class="text-sm-bold leading-tight text-ink-gray-9">Frappe Local</span>
                <span class="text-xs-medium text-ink-gray-5 leading-tight mt-0.5">v{{ appVersion }}</span>
              </div>
            </div>

            <!-- Search -->
            <div class="px-2 pb-1">
              <SidebarItem
                label="Search"
                icon="lucide-search"
                @click="openCommandPalette"
              >
                <template #suffix>
                  <KeyboardShortcut
                    combo="Mod+K"
                    class="mr-1.5"
                  />
                </template>
              </SidebarItem>
            </div>

            <!-- Navigation -->
            <ScrollArea
              class="min-h-0 flex-1"
              viewport-class="px-2"
            >
              <div class="flex flex-col gap-0.5 py-0.5">
                <SidebarItem
                  v-for="item in mainNavItems"
                  :key="item.path"
                  :label="item.label"
                  :icon="navigationIconMap[item.path] || 'lucide-globe'"
                  :route="item.path"
                  :active="item.path === '/sites' ? (route.path === '/' || route.path.startsWith('/sites')) : route.path.startsWith(item.path)"
                >
                  <template
                    v-if="item.path === '/diagnostics' && report"
                    #suffix
                  >
                    <div class="flex items-center justify-center shrink-0 mr-1.5">
                      <i
                        v-if="report.hasCriticalIssues"
                        class="lucide-x text-ink-red-5 size-[14px]"
                        aria-hidden="true"
                      />
                      <i
                        v-else-if="report.hasWarnings"
                        class="lucide-alert-triangle text-ink-amber-5 size-[14px]"
                        aria-hidden="true"
                      />
                      <i
                        v-else
                        class="lucide-check text-ink-green-5 size-[14px]"
                        aria-hidden="true"
                      />
                    </div>
                  </template>
                  <template
                    v-else-if="getItemCount(item.path) !== null && getItemCount(item.path)! > 0"
                    #suffix
                  >
                    <Badge
                      variant="ghost"
                      theme="gray"
                      :label="String(getItemCount(item.path))"
                    />
                  </template>
                </SidebarItem>
              </div>
            </ScrollArea>

            <!-- Footer items -->
            <div class="mt-auto flex flex-col gap-1 px-2">
              <Alert
                v-if="!isFrontDoorAvailable"
                class="mb-2 transition-all duration-300"
                :class="isCollapsed ? 'hidden' : 'block'"
                theme="amber"
                title="Port 80 Unavailable"
                description="Using port-based URLs."
                :dismissible="false"
              />

              <Alert
                v-if="updateState !== 'idle'"
                class="mb-2 transition-all duration-300 bg-surface-base"
                :class="isCollapsed ? 'hidden' : 'block'"
                theme="blue"
                :title="updateState === 'available' ? 'Update Available' : updateState === 'downloading' ? 'Downloading Update...' : 'Update Ready'"
                :description="updateVersion ? `v${updateVersion}` : undefined"
                :dismissible="updateState === 'available'"
                @dismiss="dismissUpdate"
              >
                <template #actions>
                  <Button
                    v-if="updateState === 'available'"
                    size="xs"
                    variant="solid"
                    @click="triggerDownload"
                  >
                    Download
                  </Button>
                  <Button
                    v-else-if="updateState === 'downloading'"
                    size="xs"
                    variant="subtle"
                    loading
                    disabled
                  >
                    Downloading...
                  </Button>
                  <Button
                    v-else-if="updateState === 'downloaded'"
                    size="xs"
                    variant="subtle"
                    :loading="isInstalling"
                    :disabled="isInstalling"
                    @click="triggerInstall"
                  >
                    {{ isInstalling ? 'Restarting...' : 'Restart & Install' }}
                  </Button>
                </template>
              </Alert>

              <div class="flex flex-col gap-1 border-t border-outline-gray-1 pt-2">
                <Dropdown
                  side="top"
                  align="start"
                  :offset="6"
                  :match-trigger-width="!isCollapsed"
                  :options="appearanceOptions"
                >
                  <template #trigger="{ open }">
                    <SidebarItem
                      label="Appearance"
                      icon="lucide-sun-moon"
                      :active="open"
                    />
                  </template>
                  <template #item-suffix="{ item }">
                    <i
                      v-if="item.value === currentTheme"
                      class="lucide-check size-4 text-ink-gray-7"
                    />
                  </template>
                </Dropdown>
                <SidebarItem
                  label="Settings"
                  icon="lucide-settings"
                  :active="isSettingsOpen"
                  @click="openSettings"
                />
                <SidebarItem
                  :label="isCollapsed ? 'Expand' : 'Collapse'"
                  @click="isCollapsed = !isCollapsed"
                >
                  <template #prefix>
                    <i
                      class="lucide-panel-right-open size-4 text-ink-gray-6 transition-transform duration-300 ease-in-out"
                      :class="{ 'rotate-180': isCollapsed }"
                    />
                  </template>
                </SidebarItem>
              </div>
            </div>
          </div>
        </TooltipProvider>
      </Sidebar>
    </template>

    <div
      v-if="showIpcWarning"
      class="mx-6 mt-4 shrink-0"
    >
      <ErrorNotice
        :notice="{
          title: 'Desktop services unavailable',
          reason: 'Preload bridge failed. Runtime actions will be unavailable until the connection is restored.',
          steps: [],
          actions: [],
        }"
      />
    </div>

    <main
      class="flex-1 flex flex-col min-h-0 min-w-0"
      :class="['sites', 'benches'].includes(String(route.name)) ? 'overflow-hidden' : 'p-8 overflow-y-auto'"
    >
      <RouterView />
    </main>

    <SettingsDialog
      :open="isSettingsOpen"
      @close="closeSettings"
    />

    <CommandPaletteDialog
      @create-site="showQuickCreateSite = true"
      @create-bench="showQuickCreateBench = true"
      @add-custom-app="openQuickAddCustomApp"
      @reset-environment="showQuickResetConfirm = true"
    />

    <ResetEnvironmentDialog v-model:open="showQuickResetConfirm" />

    <SiteWizardDialog
      v-model:open="showQuickCreateSite"
      @created="onQuickSiteCreated"
    />

    <BenchWizardDialog
      v-model:open="showQuickCreateBench"
      @created="onQuickBenchCreated"
    />

    <AddCustomAppModal
      v-if="showQuickAddCustomApp"
      :initial-source="quickAddCustomAppUrl"
      @close="closeQuickAddCustomApp"
      @enqueued="onQuickCustomAppEnqueued"
    />

    <TaskLogDialog
      v-if="selectedTaskLog"
      :task="selectedTaskLog"
      @close="activeLogTaskId = null"
    />
    <!-- Full Screen WSL Blocking Overlay -->
    <div
      v-if="wslBlocked"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="wsl-overlay-title"
      class="fixed inset-0 z-50 flex items-center justify-center bg-surface-base/95 backdrop-blur-md p-6 [-webkit-app-region:drag]"
    >
      <div class="max-w-md w-full flex flex-col items-center text-center [-webkit-app-region:no-drag]">
        <div class="mb-6 flex items-center justify-center scale-125">
          <AppLogo />
        </div>

        <div class="w-full rounded-7 border border-outline-gray-2 bg-surface-base p-5 text-left shadow-sm flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <i
              class="size-4 shrink-0"
              :class="wslNeedsRestart ? 'lucide-info text-ink-blue-5' : 'lucide-alert-circle text-ink-red-5'"
              aria-hidden="true"
            />
            <h2
              id="wsl-overlay-title"
              class="text-base-semibold text-ink-gray-9"
            >
              {{ wslNeedsRestart ? 'System Restart Required' : 'WSL2 Virtualization Missing' }}
            </h2>
          </div>

          <p class="text-xs text-ink-gray-7 leading-normal">
            {{ wslNeedsRestart
              ? 'Windows Subsystem for Linux (WSL2) has been installed successfully. You must restart your computer before Frappe Local can run containers.'
              : 'Frappe Local requires Windows Subsystem for Linux (WSL2) to run containerized environments on Windows.' }}
          </p>

          <p
            v-if="wslError"
            class="text-xs text-ink-red-7 bg-surface-red-1 p-2 rounded-4 border border-outline-red-2 break-words"
          >
            {{ wslError }}
          </p>

          <Button
            v-if="!wslNeedsRestart"
            variant="solid"
            theme="gray"
            size="sm"
            class="w-full mt-1"
            :loading="wslInstalling"
            :disabled="wslInstalling"
            @click="handleWslOneClickFix"
          >
            {{ wslInstalling ? 'Installing WSL...' : 'Install' }}
          </Button>

          <div
            v-if="wslInstallTask"
            class="mt-2 w-full overflow-hidden rounded-5 bg-surface-base border border-outline-gray-2 flex flex-col text-left"
          >
            <div class="px-3 py-1.5 border-b border-outline-gray-2 bg-surface-gray-1 flex items-center justify-between">
              <span class="text-[11px] font-medium text-ink-gray-6 uppercase tracking-wider">Installation Log</span>
              <LoadingIndicator
                v-if="wslInstallTask.status === 'running' || wslInstallTask.status === 'queued'"
                class="size-3 text-ink-blue-4"
              />
            </div>
            <div
              ref="wslLogsContainer"
              class="p-3 h-32 overflow-y-auto font-mono text-[10px] leading-relaxed text-ink-gray-7 cursor-text select-text whitespace-pre-wrap break-words"
            >
              <div
                v-for="(log, idx) in wslInstallTask.logs"
                :key="`${log.timestamp}-${idx}`"
                :class="{'text-ink-red-5': log.level === 'error'}"
              >
                {{ log.message }}
              </div>
              <div
                v-if="!wslInstallTask.logs?.length"
                class="text-ink-gray-4 italic"
              >
                Waiting for output...
              </div>
            </div>
          </div>

          <Button
            v-if="wslNeedsRestart"
            variant="solid"
            theme="gray"
            size="sm"
            class="w-full mt-1"
            @click="handleSystemRestart"
          >
            Restart Now
          </Button>
        </div>
      </div>
    </div>
  </DesktopShell>
</template>

<script setup lang="ts">
import { Alert, Badge, Button, DesktopShell, Dropdown, KeyboardShortcut, ScrollArea, Sidebar, SidebarItem, TooltipProvider, toast, LoadingIndicator, useKeyboardShortcut } from 'frappe-ui';
import type { DropdownOption } from 'frappe-ui';
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RouterView, useRoute, useRouter } from 'vue-router';
import AppLogo from '@frappe-local/renderer/components/ui/AppLogo.vue';
import AddCustomAppModal from '@frappe-local/renderer/components/dialogs/AddCustomAppModal.vue';
import BenchWizardDialog from '@frappe-local/renderer/components/dialogs/BenchWizardDialog.vue';
import CommandPaletteDialog from '@frappe-local/renderer/components/dialogs/CommandPaletteDialog.vue';
import ResetEnvironmentDialog from '@frappe-local/renderer/components/dialogs/ResetEnvironmentDialog.vue';
import SettingsDialog from '@frappe-local/renderer/components/dialogs/SettingsDialog.vue';
import SiteWizardDialog from '@frappe-local/renderer/components/dialogs/SiteWizardDialog.vue';
import TaskLogDialog from '@frappe-local/renderer/components/dialogs/TaskLogDialog.vue';
import ErrorNotice from '@frappe-local/renderer/components/ui/ErrorNotice.vue';
import { handledFailureTaskIds, handledSuccessTaskIds, isIpcBridgeAvailable, useFrontDoorStatus, useProgressCenter, useResourceTaskState, useDiagnostics, useTheme, type ThemeMode } from '@frappe-local/renderer/composables/system';
import { useAppCatalog, useBenches, useBenchesPolling, useCustomApps, useSites, useSitesPolling } from '@frappe-local/renderer/composables/data';
import { trackSiteCreationToast, useCommandPalette, usePersistedBoolean, useSettingsDialog } from '@frappe-local/renderer/composables/ui';
import type { BenchListItem, SiteListItem } from '@frappe-local/shared/core';

import { navigationIconMap, navigationItems } from '@frappe-local/renderer/router/navigation';

import { findUnhandledCancelledTask, findUnhandledFailedTask, findUnhandledSuccessfulTasks } from '@frappe-local/renderer/controllers';

const { formatTaskTitle } = useAppCatalog();
useBenchesPolling();
useSitesPolling();
const { sites, refresh: refreshSites } = useSites();
const { benches, refresh: refreshBenches } = useBenches();
const { customApps } = useCustomApps();
const { report } = useDiagnostics();

const isCollapsed = usePersistedBoolean('frappeLocal:sidebarCollapsed', false);

const getItemCount = (path: string) => {
  if (path === '/sites') return sites.value.length;
  if (path === '/benches') return benches.value.length;
  if (path === '/custom-apps') return customApps.value.length;
  return null;
};

const route = useRoute();
const router = useRouter();
const isWinOrLinux = computed(() => {
  const ua = navigator.userAgent.toLowerCase();
  return ua.includes('win') || ua.includes('linux');
});
const showIpcWarning = computed(() => !isIpcBridgeAvailable());
const { isOpen: isSettingsOpen, open: openSettings, close: closeSettings } = useSettingsDialog();
const { theme: currentTheme, setTheme } = useTheme();
const appearanceOptions = computed<DropdownOption[]>(() => [
  {
    label: 'Light',
    value: 'light',
    icon: 'lucide-sun',
    onClick: () => void setTheme('light' as ThemeMode),
  },
  {
    label: 'Dark',
    value: 'dark',
    icon: 'lucide-moon',
    onClick: () => void setTheme('dark' as ThemeMode),
  },
  {
    label: 'System',
    value: 'system',
    icon: 'lucide-monitor',
    onClick: () => void setTheme('system' as ThemeMode),
  },
]);
const { open: openCommandPalette, toggle: toggleCommandPalette } = useCommandPalette();
const { tasks, activeLogTaskId } = useProgressCenter();
const { isFrontDoorAvailable } = useFrontDoorStatus();

const { getLatestRelevantTaskId: getLatestRelevantSiteTaskId } = useResourceTaskState(
  'site',
  computed(() => tasks.value || [])
);

const showQuickCreateSite = ref(false);
const showQuickCreateBench = ref(false);
const showQuickAddCustomApp = ref(false);
const showQuickResetConfirm = ref(false);
const quickAddCustomAppUrl = ref<string | undefined>(undefined);

const openQuickAddCustomApp = (url?: string) => {
  quickAddCustomAppUrl.value = url;
  showQuickAddCustomApp.value = true;
};

const closeQuickAddCustomApp = () => {
  showQuickAddCustomApp.value = false;
  quickAddCustomAppUrl.value = undefined;
};

const onQuickSiteCreated = (site: SiteListItem) => {
  trackSiteCreationToast(site, {
    refreshSites,
    selectedTaskId: activeLogTaskId,
    getLatestRelevantTaskId: getLatestRelevantSiteTaskId,
  });
  void router.push({ path: '/sites', query: { siteId: site.id } });
};

const onQuickBenchCreated = (bench: BenchListItem) => {
  void refreshBenches(true);
  void router.push({ path: '/benches', query: { benchId: bench.id, created: '1', benchName: bench.name } });
};

const onQuickCustomAppEnqueued = () => {
  void router.push('/custom-apps');
};

useKeyboardShortcut({
  combo: 'Mod+K',
  description: 'Open command palette',
  allowInInput: true,
  allowInDialog: true,
  handler: () => toggleCommandPalette(),
});

const wslBlocked = ref(false);
const wslInstalling = ref(false);
const wslNeedsRestart = ref(false);
const wslError = ref<string | null>(null);
const wslInstallTaskId = ref<string | null>(null);
const wslInstallTask = computed(() => wslInstallTaskId.value ? tasks.value.find(t => t.taskId === wslInstallTaskId.value) : null);
const wslLogsContainer = ref<HTMLElement | null>(null);

watch(() => wslInstallTask.value?.logs?.length, async () => {
  await nextTick();
  if (wslLogsContainer.value) {
    wslLogsContainer.value.scrollTop = wslLogsContainer.value.scrollHeight;
  }
});

watch(() => wslInstallTask.value?.status, (status) => {
  if (status === 'success') {
    wslInstalling.value = false;
    localStorage.setItem('frappe_local_wsl_pending_restart', 'true');
    wslNeedsRestart.value = true;
  } else if (status === 'failure') {
    wslInstalling.value = false;
    wslError.value = 'Installation failed. Administrator permissions may have been denied or an error occurred.';
  } else if (status === 'cancelled') {
    wslInstalling.value = false;
    wslError.value = 'Installation was cancelled.';
  }
});

const handleWslOneClickFix = async () => {
  wslInstalling.value = true;
  wslError.value = null;
  wslInstallTaskId.value = null;
  try {
    const result = await window.frappeLocal?.fixRuntime('wsl');
    if (typeof result === 'string') {
      wslInstallTaskId.value = result;
      // Let the watch handle completion
    } else if (result === true) {
      // Fallback
      localStorage.setItem('frappe_local_wsl_pending_restart', 'true');
      wslNeedsRestart.value = true;
      wslInstalling.value = false;
    } else {
      wslError.value = 'Installation cancelled or failed.';
      wslInstalling.value = false;
    }
  } catch (err) {
    wslError.value = err instanceof Error ? err.message : String(err);
    wslInstalling.value = false;
  }
};

const handleSystemRestart = async () => {
  try {
    await window.frappeLocal?.fixRuntime('system-restart');
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Failed to restart system.');
  }
};
const updateState = ref<'idle' | 'available' | 'downloading' | 'downloaded'>('idle');
const updateVersion = ref<string>('');
const appVersion = __APP_VERSION__;

const dismissUpdate = () => {
  updateState.value = 'idle';
};

const triggerDownload = async () => {
  updateState.value = 'downloading';
  try {
    await window.frappeLocal?.downloadUpdate?.();
  } catch {
    toast.error('Failed to download update package.');
    updateState.value = 'available';
  }
};

const isInstalling = ref(false);

const triggerInstall = async () => {
  if (isInstalling.value) return;
  isInstalling.value = true;
  try {
    await window.frappeLocal?.installUpdate?.();
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Failed to install update.';
    toast.error(msg);
    isInstalling.value = false;
  }
};

const selectedTaskLog = computed(() => {
  if (!activeLogTaskId.value) return null;
  return tasks.value.find((task) => task.taskId === activeLogTaskId.value) ?? null;
});

watch(
  tasks,
  (items) => {
    const failedTask = findUnhandledFailedTask(items, handledFailureTaskIds);
    if (failedTask) {
      handledFailureTaskIds.add(failedTask.taskId);
      toast.error(`${formatTaskTitle(failedTask.taskName)} failed.`, {
        duration: 10000,
        action: {
          label: 'View logs',
          altText: `View logs for ${formatTaskTitle(failedTask.taskName)}`,
          onClick: () => {
            activeLogTaskId.value = failedTask.taskId;
          },
        },
      });
    }

    const cancelledTask = findUnhandledCancelledTask(items, handledFailureTaskIds);
    if (cancelledTask) {
      handledFailureTaskIds.add(`cancelled:${cancelledTask.taskId}`);
      toast.info(`${formatTaskTitle(cancelledTask.taskName)} cancelled.`);
    }

    const successfulTasks = findUnhandledSuccessfulTasks(items, handledSuccessTaskIds);
    if (successfulTasks.length > 0) {
      let shouldRefreshBenches = false;
      let shouldRefreshSites = false;
      for (const task of successfulTasks) {
        handledSuccessTaskIds.add(task.taskId);
        if (task.resource === 'bench' || task.resource === 'site') {
          shouldRefreshBenches = true;
          shouldRefreshSites = true;
        }
      }
      if (shouldRefreshBenches) {
        void refreshBenches(true);
      }
      if (shouldRefreshSites) {
        void refreshSites(true);
      }
    }
  },
  { deep: true }
);

const mainNavItems = computed(() => navigationItems);
const updateDisposers: Array<() => void> = [];

onUnmounted(() => {
  for (const dispose of updateDisposers.splice(0)) {
    dispose();
  }
});

onMounted(async () => {
  const availableDispose = window.frappeLocal?.onUpdateAvailable?.((version) => {
    if (!version || version === appVersion) return;
    if (updateState.value === 'idle') {
      updateVersion.value = version;
      updateState.value = 'available';
    }
  });
  if (availableDispose) updateDisposers.push(availableDispose);

  const downloadingDispose = window.frappeLocal?.onUpdateDownloading?.(() => {
    updateState.value = 'downloading';
  });
  if (downloadingDispose) updateDisposers.push(downloadingDispose);

  const downloadedDispose = window.frappeLocal?.onUpdateDownloaded?.((version) => {
    updateVersion.value = version;
    updateState.value = 'downloaded';
    isInstalling.value = false;
  });
  if (downloadedDispose) updateDisposers.push(downloadedDispose);

  const errorDispose = window.frappeLocal?.onUpdateError?.((errorMsg) => {
    toast.error(`Update failed: ${errorMsg}`);
    if (updateState.value === 'downloading') {
      updateState.value = 'available';
    } else if (updateState.value !== 'available' || !updateVersion.value) {
      updateState.value = 'idle';
    }
    isInstalling.value = false;
  });
  if (errorDispose) updateDisposers.push(errorDispose);

  try {
    await window.frappeLocal?.getSettings();
    if (navigator.userAgent.toLowerCase().includes('win')) {
      const report = await window.frappeLocal?.runDiagnostics();
      const wslCheck = report?.checks?.find((check) => check.title.includes('Windows Subsystem') || check.title.includes('WSL'));
      if (wslCheck && wslCheck.status === 'failed') {
        wslBlocked.value = true;
        if (localStorage.getItem('frappe_local_wsl_pending_restart') === 'true') {
          wslNeedsRestart.value = true;
        }
      } else if (wslCheck && wslCheck.status === 'passed') {
        localStorage.removeItem('frappe_local_wsl_pending_restart');
        wslBlocked.value = false;
      }
    }
  } catch {
    // The inline warning already covers a missing preload bridge.
  } finally {
    await window.frappeLocal?.uiReady();
  }
});
</script>

<style scoped>
:deep([data-slot='sidebar'] [data-slot='sidebar-item'][data-state='inactive']:hover) {
  @apply bg-surface-gray-3;
}

:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item']) {
  width: 2.25rem;
  height: 2.25rem;
  margin-inline: auto;
}

:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > a),
:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > button) {
  justify-content: center;
  padding-inline: 0;
}

:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > a > span:first-child),
:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > button > span:first-child) {
  width: 100%;
  height: 100%;
}

:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > a > span:last-child),
:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] > button > span:last-child),
:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item-suffix']) {
  display: none;
}

:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] svg),
:deep([data-slot='sidebar'][data-state='collapsed'] [data-slot='sidebar-item'] i) {
  width: 1.125rem;
  height: 1.125rem;
  font-size: 1.125rem;
}
</style>
