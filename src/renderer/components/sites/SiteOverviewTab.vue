<template>
  <ScrollArea class="h-full">
    <div class="space-y-8 px-6 py-5 w-full">
      <!-- Manage Section -->
      <div class="flex flex-col gap-3 max-w-3xl">
        <h3 class="text-base-semibold text-ink-gray-9">
          Manage
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          <Tooltip
            :text="actionDisabledReason"
            :disabled="!actionDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-eraser"
                label="Clean Cache"
                class="!justify-start w-full"
                :disabled="Boolean(actionDisabledReason)"
                @click="$emit('cleanCache')"
              />
            </span>
          </Tooltip>
          <Tooltip
            :text="actionDisabledReason"
            :disabled="!actionDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-database"
                label="Migrate"
                class="!justify-start w-full"
                :disabled="Boolean(actionDisabledReason)"
                @click="$emit('migrate')"
              />
            </span>
          </Tooltip>
          <Button
            variant="outline"
            size="md"
            icon-left="lucide-activity"
            label="Task Logs"
            class="!justify-start w-full"
            @click="$emit('logs')"
          />
          <Tooltip
            v-if="site.status === 'failure'"
            :text="resetDisabledReason"
            :disabled="!resetDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-rotate-ccw"
                label="Reset Status"
                class="!justify-start w-full"
                :disabled="Boolean(resetDisabledReason)"
                @click="$emit('resetStatus')"
              />
            </span>
          </Tooltip>
        </div>
      </div>

      <!-- Open in Section -->
      <div class="flex flex-col gap-3 max-w-3xl">
        <h3 class="text-base-semibold text-ink-gray-9">
          Open in
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          <Tooltip
            v-if="isBenchRunning"
            :text="openExternalDisabledReason"
            :disabled="!openExternalDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-external-link"
                label="Browser"
                class="!justify-start w-full"
                :disabled="Boolean(openExternalDisabledReason)"
                @click="$emit('openExternal')"
              />
            </span>
          </Tooltip>
          <Button
            variant="outline"
            size="md"
            icon-left="lucide-folder-open"
            label="Folder"
            class="!justify-start w-full"
            @click="$emit('openFolder')"
          />
          <Tooltip
            :text="openShellDisabledReason"
            :disabled="!openShellDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-terminal"
                label="Terminal"
                class="!justify-start w-full"
                :disabled="Boolean(openShellDisabledReason)"
                @click="$emit('openShell')"
              />
            </span>
          </Tooltip>
        </div>
      </div>

      <!-- Installed Apps Section -->
      <InstalledAppsSection
        :app-ids="site.apps || []"
        :bench-id="site.benchId"
        :bench-status="benchStatus"
        :can-remove="canMutateApps"
        context="site"
        @remove-app="$emit('removeApp', $event)"
      />
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Button, ScrollArea, Tooltip } from 'frappe-ui';
import InstalledAppsSection from '@frappe-local/renderer/components/InstalledAppsSection.vue';
import type { SiteListItem } from '@frappe-local/shared/core';

const props = defineProps<{
  site: SiteListItem;
  isBenchRunning: boolean;
  benchStatus: string | undefined;
  updating: boolean;
  deleting: boolean;
  isBusy: boolean;
  canMutateApps: boolean;
}>();

defineEmits(['cleanCache', 'migrate', 'logs', 'resetStatus', 'openExternal', 'openFolder', 'openShell', 'removeApp']);

const isSiteReady = computed(() => props.site.status === 'ready' || props.site.status === 'failure');

const actionDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.deleting) return 'Site is being deleted';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  return '';
});

const resetDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  return '';
});

const openExternalDisabledReason = computed(() => {
  if (props.isBusy || props.updating) return 'Wait for current operation to finish';
  if (!isSiteReady.value) return 'Wait for site to be ready';
  return '';
});

const openShellDisabledReason = computed(() => {
  if (!props.isBenchRunning) return 'Start the bench first';
  if (props.isBusy) return 'Wait for current operation to finish';
  if (!isSiteReady.value) return 'Wait for site to be ready';
  return '';
});
</script>
