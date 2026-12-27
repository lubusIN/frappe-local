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
            v-if="bench.status !== 'running'"
            :text="startDisabledReason"
            :disabled="!startDisabledReason"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-play"
                label="Start"
                class="!justify-start w-full"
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
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-rotate-cw"
                label="Restart"
                class="!justify-start w-full"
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
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-square"
                label="Stop"
                class="!justify-start w-full"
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
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-hammer"
                label="Build"
                class="!justify-start w-full"
                :disabled="Boolean(buildDisabledReason)"
                @click="$emit('build')"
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
        </div>
      </div>

      <!-- Open in Section -->
      <div class="flex flex-col gap-3 max-w-3xl">
        <h3 class="text-base-semibold text-ink-gray-9">
          Open in
        </h3>
        <div class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
          <Button
            v-if="health?.platform !== 'win32'"
            variant="outline"
            size="md"
            icon-left="lucide-folder-open"
            label="Folder"
            class="!justify-start w-full"
            :disabled="openingFolder"
            @click="$emit('openFolder')"
          />
          <Tooltip
            :text="bench.status !== 'running' ? 'Start the bench first' : ''"
            :disabled="bench.status === 'running'"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-terminal"
                label="Terminal"
                class="!justify-start w-full"
                :disabled="bench.status !== 'running'"
                @click="$emit('openShell')"
              />
            </span>
          </Tooltip>
          <Tooltip
            v-if="health?.platform !== 'win32'"
            :text="!isEditorInstalled ? 'VS Code is not installed' : ''"
            :disabled="isEditorInstalled"
            :hover-delay="0"
          >
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-code"
                label="VS Code"
                class="!justify-start w-full"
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
            <span class="block w-full">
              <Button
                variant="outline"
                size="md"
                icon-left="lucide-box"
                :label="health?.platform === 'win32' ? 'VS Code' : 'Dev Container'"
                class="!justify-start w-full"
                :disabled="Boolean(devContainerDisabledReason)"
                @click="$emit('openEditor', true)"
              />
            </span>
          </Tooltip>
        </div>
      </div>

      <!-- Installed Apps Section -->
      <InstalledAppsSection
        :app-ids="bench.apps || []"
        :bench-id="bench.id"
        :bench-status="bench.status"
        :can-remove="bench.status === 'running' && !isBusy"
        context="bench"
        @remove-app="$emit('removeApp', $event)"
      />
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Button, ScrollArea, Tooltip } from 'frappe-ui';
import InstalledAppsSection from '@frappe-local/renderer/components/InstalledAppsSection.vue';
import type { BenchListItem, AppHealthResponse } from '@frappe-local/shared/core';

const props = defineProps<{
  bench: BenchListItem;
  health: AppHealthResponse | null;
  updating: boolean;
  deleting: boolean;
  openingFolder: boolean;
  isEditorInstalled: boolean;
  isBusy: boolean;
}>();

defineEmits(['start', 'restart', 'stop', 'build', 'logs', 'openFolder', 'openShell', 'openEditor', 'removeApp']);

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
