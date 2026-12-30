<template>
  <ScrollArea class="h-full">
    <div class="space-y-7 px-6 py-5 w-full max-w-4xl">
      <!-- Contextual Banners -->
      <div
        v-if="bench.status === 'failure' || updateCount > 0"
        class="space-y-2.5"
      >
        <Alert
          v-if="bench.status === 'failure'"
          theme="red"
          title="This bench encountered an error"
          :description="latestTask?.message || undefined"
          :primary-action="{
            label: 'View logs',
            iconLeft: 'lucide-activity',
            onClick: () => $emit('logs'),
          }"
        />

        <Alert
          v-if="updateCount > 0"
          theme="blue"
          :title="`${updateCount} ${updateCount === 1 ? 'update' : 'updates'} available`"
          :primary-action="{
            label: 'Review updates',
            variant: 'ghost',
            theme: 'gray',
            disabled: updating || deleting || isBusy,
            onClick: () => $emit('reviewUpdates'),
          }"
        />
      </div>

      <!-- Quick Actions Row -->
      <div class="flex flex-wrap items-center gap-2">
        <Tooltip
          v-if="bench.status !== 'running'"
          :text="startDisabledReason"
          :disabled="!startDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-play"
              label="Start"
              :disabled="Boolean(startDisabledReason)"
              @click="$emit('start')"
            />
          </span>
        </Tooltip>
        <Tooltip
          v-else
          :text="restartDisabledReason"
          :disabled="!restartDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-rotate-cw"
              label="Restart"
              :disabled="Boolean(restartDisabledReason)"
              @click="$emit('restart')"
            />
          </span>
        </Tooltip>

        <Tooltip
          :text="stopDisabledReason"
          :disabled="!stopDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-square"
              label="Stop"
              :disabled="Boolean(stopDisabledReason)"
              @click="$emit('stop')"
            />
          </span>
        </Tooltip>

        <Tooltip
          :text="buildDisabledReason"
          :disabled="!buildDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-hammer"
              label="Build"
              :disabled="Boolean(buildDisabledReason)"
              @click="$emit('build')"
            />
          </span>
        </Tooltip>

        <span
          class="hidden h-4 w-px bg-outline-gray-2 sm:inline-block"
          aria-hidden="true"
        />

        <Tooltip
          :text="bench.status !== 'running' ? 'Start the bench first' : ''"
          :disabled="bench.status === 'running'"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-terminal"
              label="Terminal"
              :disabled="bench.status !== 'running'"
              @click="$emit('openShell')"
            />
          </span>
        </Tooltip>

        <Button
          v-if="health?.platform !== 'win32'"
          variant="subtle"
          size="sm"
          icon-left="lucide-folder-open"
          label="Folder"
          :disabled="openingFolder"
          @click="$emit('openFolder')"
        />

        <Tooltip
          v-if="health?.platform !== 'win32'"
          :text="!isEditorInstalled ? 'VS Code is not installed' : ''"
          :disabled="isEditorInstalled"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-code"
              label="VS Code"
              :disabled="!isEditorInstalled"
              @click="$emit('openEditor', false)"
            />
          </span>
        </Tooltip>

        <Tooltip
          :text="devContainerDisabledReason"
          :disabled="!devContainerDisabledReason"
          :hover-delay="0"
        >
          <span class="inline-flex">
            <Button
              variant="subtle"
              size="sm"
              icon-left="lucide-box"
              :label="health?.platform === 'win32' ? 'VS Code' : 'Dev Container'"
              :disabled="Boolean(devContainerDisabledReason)"
              @click="$emit('openEditor', true)"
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
            v-if="frappeDisplayVersion"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5"
          >
            <dt class="text-ink-gray-5">
              Frappe
            </dt>
            <dd class="font-mono text-ink-gray-9">
              {{ frappeDisplayVersion }}
            </dd>
          </div>
          <div class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5 min-w-0">
            <dt class="shrink-0 text-ink-gray-5">
              Path
            </dt>
            <dd class="min-w-0">
              <Tooltip :text="bench.path">
                <button
                  type="button"
                  class="group inline-flex max-w-full items-center gap-1.5 font-mono text-ink-gray-9 transition-colors hover:text-ink-gray-7"
                  @click="copyPath"
                >
                  <span class="truncate">{{ formatShortPath(bench.path) }}</span>
                  <span
                    class="lucide-copy size-3.5 shrink-0 text-ink-gray-4 transition-colors group-hover:text-ink-gray-9"
                    aria-hidden="true"
                  />
                </button>
              </Tooltip>
            </dd>
          </div>
          <div
            v-if="bench.httpPort"
            class="flex items-center justify-between gap-4 border-b border-outline-gray-1 py-2.5"
          >
            <dt class="text-ink-gray-5">
              HTTP Port
            </dt>
            <dd class="font-mono text-ink-gray-9">
              {{ bench.httpPort }}
            </dd>
          </div>
        </dl>
      </div>

      <!-- Sites Section -->
      <div class="flex flex-col">
        <div class="mb-2 flex items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <h3 class="text-base-semibold text-ink-gray-9">
              Sites
            </h3>
            <Badge
              theme="gray"
              variant="subtle"
              class="rounded-full !px-1.5"
            >
              {{ sites.length }}
            </Badge>
          </div>
          <Button
            v-if="sites.length > 0"
            variant="ghost"
            size="sm"
            icon-left="lucide-plus"
            label="Add"
            @click="$emit('addSite')"
          />
        </div>

        <div
          v-if="sites.length === 0"
          class="flex flex-col items-start gap-3.5 pt-2 text-sm text-ink-gray-5"
        >
          <span>No sites created on this bench yet.</span>
          <Button
            variant="subtle"
            size="xs"
            icon-left="lucide-plus"
            label="Add"
            @click="$emit('addSite')"
          />
        </div>

        <div
          v-else
          class="divide-y divide-outline-gray-1 border-t border-b border-outline-gray-1"
        >
          <div
            v-for="site in sites"
            :key="site.id"
            class="group flex cursor-pointer items-center justify-between gap-3 py-2.5 transition-colors hover:bg-surface-gray-1/60 -mx-2 px-2 rounded-6"
            @click="$emit('selectSite', site.id)"
          >
            <div class="flex min-w-0 flex-1 items-center gap-2.5">
              <span
                class="inline-block size-2 shrink-0 rounded-full"
                :class="getSiteDotClass(site)"
              />
              <span class="truncate text-sm-medium text-ink-gray-9 group-hover:underline decoration-outline-gray-4 underline-offset-2">
                {{ site.name }}
              </span>
              <span class="shrink-0 text-xs text-ink-gray-5">
                {{ getSiteStatusText(site) }}
              </span>
            </div>

            <div class="flex shrink-0 items-center gap-1">
              <Tooltip
                :text="getOpenSiteDisabledReason(site)"
                :disabled="!getOpenSiteDisabledReason(site)"
              >
                <span class="inline-flex">
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="lucide-external-link"
                    aria-label="Open site in browser"
                    :disabled="Boolean(getOpenSiteDisabledReason(site))"
                    @click.stop="$emit('openSite', site.id)"
                  />
                </span>
              </Tooltip>
              <Button
                variant="ghost"
                size="sm"
                icon="lucide-chevron-right"
                aria-label="Inspect site"
                @click.stop="$emit('selectSite', site.id)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- Installed Apps Section -->
      <InstalledAppsSection
        :app-ids="bench.apps || []"
        :bench-id="bench.id"
        :bench-status="bench.status"
        :can-remove="bench.status === 'running' && !isBusy"
        :show-manage-button="true"
        context="bench"
        @remove-app="$emit('removeApp', $event)"
        @manage-apps="$emit('manageApps')"
      />
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Alert, Badge, Button, ScrollArea, Tooltip, toast } from 'frappe-ui';
import InstalledAppsSection from '@frappe-local/renderer/components/InstalledAppsSection.vue';
import { formatShortPath } from '@frappe-local/renderer/utils/format';
import type { ProgressTaskSummary } from '@frappe-local/renderer/controllers';
import type { BenchListItem, SiteListItem, AppHealthResponse } from '@frappe-local/shared/core';

const props = withDefaults(defineProps<{
  bench: BenchListItem;
  health: AppHealthResponse | null;
  updating: boolean;
  deleting: boolean;
  openingFolder: boolean;
  isEditorInstalled: boolean;
  isBusy: boolean;
  sites?: SiteListItem[];
  tasks?: ProgressTaskSummary[];
  updateCount?: number;
}>(), {
  sites: () => [],
  tasks: () => [],
  updateCount: 0,
});

defineEmits([
  'start',
  'restart',
  'stop',
  'build',
  'logs',
  'openFolder',
  'openShell',
  'openEditor',
  'removeApp',
  'addSite',
  'selectSite',
  'openSite',
  'reviewUpdates',
  'manageApps',
]);

const frappeDisplayVersion = computed(() => {
  const exact = props.bench.installedAppMeta?.frappe?.version;
  if (exact) return exact.startsWith('v') ? exact : `v${exact}`;
  return props.bench.frappeVersion || '';
});

const latestTask = computed(() => {
  if (props.tasks.length === 0) return null;
  const sorted = [...props.tasks].sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp));
  return sorted.find((t) => t.status === 'failure') ?? sorted[0] ?? null;
});

const copyPath = async () => {
  try {
    await navigator.clipboard.writeText(props.bench.path);
    toast.success('Bench path copied to clipboard');
  } catch {
    toast.error('Failed to copy path');
  }
};

const getSiteDotClass = (site: SiteListItem) => {
  if (site.status === 'queued') return 'bg-surface-yellow-7 animate-pulse';
  if (site.status === 'failure') return 'bg-surface-red-7';
  return props.bench.status === 'running' ? 'bg-surface-green-7' : 'bg-surface-gray-5';
};

const getSiteStatusText = (site: SiteListItem) => {
  if (site.status === 'queued') return 'Creating...';
  if (site.status === 'failure') return 'Failed';
  return props.bench.status === 'running' ? 'Online' : 'Offline';
};

const getOpenSiteDisabledReason = (site: SiteListItem) => {
  if (props.bench.status !== 'running') return 'Start the bench first';
  if (site.status !== 'ready' && site.status !== 'failure') return 'Wait for site to be ready';
  return '';
};

const startDisabledReason = computed(() => {
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (props.bench.status === 'queued') return 'Bench is queued';
  return '';
});

const restartDisabledReason = computed(() => {
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  return '';
});

const stopDisabledReason = computed(() => {
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (props.bench.status === 'stopped') return 'Bench is already stopped';
  if (props.bench.status === 'queued') return 'Bench is queued';
  return '';
});

const buildDisabledReason = computed(() => {
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (props.deleting) return 'Bench is being deleted';
  if (props.bench.status !== 'running') return 'Start the bench first';
  return '';
});

const devContainerDisabledReason = computed(() => {
  if (!props.isEditorInstalled) return 'VS Code is not installed';
  if (props.bench.status !== 'running') return 'Start the bench first';
  return '';
});
</script>
