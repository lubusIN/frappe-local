<template>
  <ScrollArea class="h-full">
    <div class="space-y-7 px-6 py-5 w-full max-w-4xl">
      <!-- Contextual Banners -->
      <div
        v-if="!isBenchRunning || site.status === 'failure'"
        class="space-y-2.5"
      >
        <Alert
          v-if="!isBenchRunning"
          theme="amber"
          :title="`Bench ${benchName || 'parent bench'} is stopped`"
          :primary-action="showStartBench ? {
            label: 'Start',
            iconLeft: 'lucide-play',
            variant: 'outline',
            theme: 'gray',
            disabled: updating,
            onClick: () => $emit('startBench'),
          } : undefined"
        />

        <Alert
          v-if="site.status === 'failure'"
          theme="red"
          title="This site encountered an error"
          :description="latestTask?.message || undefined"
          :primary-action="{
            label: 'View logs',
            iconLeft: 'lucide-activity',
            onClick: () => $emit('logs'),
          }"
          :secondary-action="{
            label: 'Reset Status',
            iconLeft: 'lucide-rotate-ccw',
            disabled: Boolean(resetDisabledReason),
            onClick: () => $emit('resetStatus'),
          }"
        />
      </div>

      <!-- Quick Actions Row -->
      <div class="flex flex-wrap items-center gap-2">
        <Tooltip
          :text="openExternalDisabledReason"
          :disabled="!openExternalDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-layout-dashboard"
              label="Desk"
              :disabled="Boolean(openExternalDisabledReason)"
              @click="$emit('openDesk')"
            />
          </span>
        </Tooltip>

        <Tooltip
          :text="openShellDisabledReason"
          :disabled="!openShellDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-terminal"
              label="Terminal"
              :disabled="Boolean(openShellDisabledReason)"
              @click="$emit('openShell')"
            />
          </span>
        </Tooltip>

        <Button
          variant="subtle"
          size="sm"
          icon-left="lucide-folder-open"
          label="Folder"
          @click="$emit('openFolder')"
        />

        <span
          class="hidden h-4 w-px bg-outline-gray-2 sm:inline-block"
          aria-hidden="true"
        />

        <Tooltip
          :text="actionDisabledReason"
          :disabled="!actionDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-database"
              label="Migrate"
              :disabled="Boolean(actionDisabledReason)"
              @click="$emit('migrate')"
            />
          </span>
        </Tooltip>

        <Tooltip
          :text="actionDisabledReason"
          :disabled="!actionDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-eraser"
              label="Clean Cache"
              :disabled="Boolean(actionDisabledReason)"
              @click="$emit('cleanCache')"
            />
          </span>
        </Tooltip>

        <Tooltip
          v-if="site.status === 'failure'"
          :text="resetDisabledReason"
          :disabled="!resetDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-rotate-ccw"
              label="Reset Status"
              :disabled="Boolean(resetDisabledReason)"
              @click="$emit('resetStatus')"
            />
          </span>
        </Tooltip>
      </div>

      <!-- Details Section -->
      <div class="flex flex-col">
        <h3 class="mb-2 text-base-semibold text-ink-gray-9">
          Details
        </h3>
        <dl class="grid grid-cols-1 sm:grid-cols-2 gap-x-8 border-t border-outline-gray-1 text-sm">
          <div
            v-if="benchName"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5"
          >
            <dt class="text-ink-gray-5">
              Bench
            </dt>
            <dd>
              <button
                type="button"
                class="group inline-flex items-center gap-1 font-medium text-ink-gray-9 transition-colors hover:text-ink-gray-7"
                @click="$emit('goToBench')"
              >
                <span>{{ benchName }}</span>
                <span
                  class="lucide-arrow-up-right size-3.5 text-ink-gray-4 transition-colors group-hover:text-ink-gray-7"
                  aria-hidden="true"
                />
              </button>
            </dd>
          </div>
          <div
            v-if="benchVersion"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5"
          >
            <dt class="text-ink-gray-5">
              Version
            </dt>
            <dd class="font-mono text-ink-gray-9">
              {{ benchVersion }}
            </dd>
          </div>
          <div
            v-if="siteUrl"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5 min-w-0"
          >
            <dt class="shrink-0 text-ink-gray-5">
              URL
            </dt>
            <dd class="flex min-w-0 items-center gap-1.5">
              <Tooltip :text="openExternalDisabledReason || 'Open site in browser'">
                <span class="inline-flex min-w-0">
                  <button
                    type="button"
                    class="truncate font-mono transition-colors"
                    :class="canOpenExternal ? 'text-ink-gray-9 hover:underline decoration-outline-gray-4 underline-offset-2 cursor-pointer' : 'text-ink-gray-6 cursor-default'"
                    :disabled="!canOpenExternal"
                    @click="$emit('openExternal')"
                  >
                    {{ siteUrl }}
                  </button>
                </span>
              </Tooltip>
              <Tooltip text="Copy URL">
                <Button
                  variant="ghost"
                  size="xs"
                  icon="lucide-copy"
                  class="shrink-0 text-ink-gray-4 hover:text-ink-gray-9"
                  aria-label="Copy site URL"
                  @click="copyText(siteUrl, 'Site URL copied to clipboard')"
                />
              </Tooltip>
            </dd>
          </div>
          <div
            v-if="site.path"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5 min-w-0"
          >
            <dt class="shrink-0 text-ink-gray-5">
              Path
            </dt>
            <dd class="min-w-0">
              <Tooltip :text="site.path">
                <button
                  type="button"
                  class="group inline-flex max-w-full items-center gap-1.5 font-mono text-ink-gray-9 transition-colors hover:text-ink-gray-7"
                  @click="copyText(site.path, 'Site path copied to clipboard')"
                >
                  <span class="truncate">{{ formatShortPath(site.path) }}</span>
                  <span
                    class="lucide-copy size-3.5 shrink-0 text-ink-gray-4 transition-colors group-hover:text-ink-gray-9"
                    aria-hidden="true"
                  />
                </button>
              </Tooltip>
            </dd>
          </div>
        </dl>
      </div>

      <!-- Installed Apps Section -->
      <InstalledAppsSection
        :app-ids="site.apps || []"
        :bench-id="site.benchId"
        :bench-status="benchStatus"
        :can-remove="canMutateApps"
        :show-manage-button="true"
        context="site"
        @remove-app="$emit('removeApp', $event)"
        @manage-apps="$emit('manageApps')"
      />
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Alert, Button, ScrollArea, Tooltip, toast } from 'frappe-ui';
import InstalledAppsSection from '@frappe-local/renderer/components/InstalledAppsSection.vue';
import { useFrontDoorStatus } from '@frappe-local/renderer/composables/system/useFrontDoorStatus';
import { formatShortPath } from '@frappe-local/renderer/utils/format';
import { normalizeSiteHost } from '@frappe-local/shared/utils/site-hostname';
import type { ProgressTaskSummary } from '@frappe-local/renderer/controllers';
import type { SiteListItem } from '@frappe-local/shared/core';

const props = withDefaults(defineProps<{
  site: SiteListItem;
  isBenchRunning: boolean;
  benchStatus: string | undefined;
  benchName?: string;
  benchVersion?: string;
  benchHttpPort?: number;
  showStartBench?: boolean;
  updating: boolean;
  deleting: boolean;
  isBusy: boolean;
  canMutateApps: boolean;
  tasks?: ProgressTaskSummary[];
}>(), {
  benchName: undefined,
  benchVersion: undefined,
  benchHttpPort: undefined,
  showStartBench: false,
  tasks: () => [],
});

defineEmits([
  'cleanCache',
  'migrate',
  'logs',
  'resetStatus',
  'openExternal',
  'openDesk',
  'openFolder',
  'openShell',
  'removeApp',
  'goToBench',
  'startBench',
  'manageApps',
]);

const { isFrontDoorAvailable, isFrontDoorSecure } = useFrontDoorStatus();

const DEFAULT_FALLBACK_HTTP_PORT = 8080;

const siteUrl = computed(() => {
  const host = normalizeSiteHost(props.site.name);
  if (!host) return '';
  if (isFrontDoorAvailable.value) {
    const protocol = isFrontDoorSecure.value ? 'https' : 'http';
    return `${protocol}://${host}`;
  }
  const port = props.benchHttpPort ?? DEFAULT_FALLBACK_HTTP_PORT;
  return `http://${host}:${port}`;
});

const latestTask = computed(() => {
  if (props.tasks.length === 0) return null;
  const sorted = [...props.tasks].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  return sorted.find((t) => t.status === 'failure') ?? sorted[0] ?? null;
});

const copyText = async (value: string, successMsg: string) => {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(successMsg);
  } catch {
    toast.error('Failed to copy to clipboard');
  }
};

const isSiteReady = computed(() => props.site.status === 'ready' || props.site.status === 'failure');

const actionDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.deleting) return 'Site is being deleted';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  return '';
});

const resetDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.deleting) return 'Site is being deleted';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  return '';
});

const openExternalDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.deleting) return 'Site is being deleted';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (!isSiteReady.value) return 'Wait for site to be ready';
  return '';
});

const canOpenExternal = computed(() => !openExternalDisabledReason.value);

const openShellDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.deleting) return 'Site is being deleted';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (!isSiteReady.value) return 'Wait for site to be ready';
  return '';
});
</script>
