<template>
  <SettingsHeader
    title="Advanced"
    description="Technical and runtime configuration."
  />
  <SettingsBody>
    <div class="pt-4">
      <StatePanel
        v-if="error"
        kind="error"
        title="Unable to load settings"
        :body="error"
        action-label="Retry"
        @action="$emit('refresh')"
      />
      <StatePanel
        v-else-if="loading"
        kind="loading"
        title="Loading settings"
        body="Reading current preferences and runtime defaults."
      />
      <div
        v-else
        class="divide-y divide-outline-gray-2"
      >
        <SettingsRow title="App Registry URL">
          <template #description>
            <span>Custom catalog endpoint.</span>
            <span
              v-if="breweryValidationMessage"
              class="mt-1.5 flex items-center gap-1.5 text-xs font-medium"
              :class="breweryStatusClass"
            >
              <Spinner
                v-if="validatingBrewery"
                class="size-3 shrink-0"
              />
              <span
                v-else-if="breweryValidationSuccess"
                class="lucide-check-circle-2 size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span
                v-else
                class="lucide-alert-circle size-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{{ breweryValidationMessage }}</span>
            </span>
          </template>
          <div class="flex flex-col items-end gap-2 w-full sm:w-72">
            <FormControl
              :model-value="form.breweryUrl"
              type="text"
              :placeholder="DEFAULT_BREWERY_URL"
              class="w-full"
              :disabled="saving || validatingBrewery"
              @update:model-value="updateField('breweryUrl', $event)"
            />
            <Button
              v-if="form.breweryUrl && form.breweryUrl !== DEFAULT_BREWERY_URL"
              variant="ghost"
              size="xs"
              icon-left="lucide-rotate-ccw"
              :disabled="saving || validatingBrewery"
              @click="$emit('resetBrewery')"
            >
              Reset to default
            </Button>
          </div>
        </SettingsRow>

        <SettingsRow
          title="Share SSH Keys"
          description="Mount ~/.ssh in benches for private Git repos."
        >
          <div class="flex items-center gap-2">
            <Spinner
              v-if="isRestartingSsh"
              class="size-3.5 shrink-0"
            />
            <Switch
              :model-value="form.shareSshKeys"
              size="sm"
              :disabled="saving || isRestartingSsh"
              @update:model-value="updateField('shareSshKeys', $event)"
            />
          </div>
        </SettingsRow>

        <div
          v-if="systemResources.podmanMachineRequired"
          class="py-3.5 space-y-3"
        >
          <SettingsRow
            title="Memory"
            description="Allocated to benches and sites."
            class="!py-0"
          >
            <div class="flex items-center gap-2">
              <Badge
                v-if="currentMemoryMb === systemResources.recommendedPodmanMemoryMb"
                variant="subtle"
                theme="green"
                label="Recommended"
              />
              <span class="shrink-0 rounded-5 border border-outline-gray-2 bg-surface-base px-2.5 py-1 text-sm-semibold text-ink-gray-8 tabular-nums">
                {{ formatMemory(currentMemoryMb) }}
              </span>
            </div>
          </SettingsRow>

          <div class="pt-1">
            <Slider
              :model-value="memorySliderValue"
              class="cursor-pointer [&_[role=slider]]:cursor-pointer"
              :disabled="saving"
              :min="MIN_PODMAN_MEMORY_MB"
              :max="systemResources.totalMemoryMb"
              :step="1024"
              aria-label="Container memory allocation"
              @update:model-value="$emit('update:memorySliderValue', $event)"
            />
            <div class="mt-2 flex justify-between text-[11px] text-ink-gray-5 tabular-nums">
              <span>{{ formatMemory(MIN_PODMAN_MEMORY_MB) }}</span>
              <span>{{ formatMemory(systemResources.totalMemoryMb) }}</span>
            </div>
          </div>

          <div class="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <div class="text-xs leading-5">
              <p class="font-medium text-ink-gray-7">
                Recommended: {{ formatMemory(systemResources.recommendedPodmanMemoryMb) }}
              </p>
              <p class="text-ink-gray-5">
                {{ isWindows
                  ? 'Applies to WSL2 and restarts running distros.'
                  : 'Restarts the container environment on apply.' }}
              </p>
            </div>
            <div class="flex items-center gap-2 shrink-0">
              <Button
                v-if="memoryHasChanged"
                size="sm"
                variant="ghost"
                :disabled="saving"
                @click="$emit('resetMemory')"
              >
                Cancel
              </Button>
              <Button
                v-else
                size="sm"
                variant="subtle"
                :disabled="saving || currentMemoryMb === systemResources.recommendedPodmanMemoryMb"
                @click="$emit('useRecommendedMemory')"
              >
                Use recommended
              </Button>
              <Button
                v-if="memoryHasChanged"
                size="sm"
                variant="solid"
                :loading="saving"
                @click="$emit('applyMemory')"
              >
                Apply
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </SettingsBody>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { Badge, Button, FormControl, Switch, Slider, Spinner, SettingsHeader, SettingsBody, SettingsRow } from 'frappe-ui';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import type { Settings } from '@frappe-local/shared/domain';
import { MIN_PODMAN_MEMORY_MB, DEFAULT_BREWERY_URL } from '@frappe-local/shared/domain';

const props = defineProps<{
  form: Settings;
  loading: boolean;
  error: string | null;
  saving: boolean;
  systemResources: {
    totalMemoryMb: number;
    recommendedPodmanMemoryMb: number;
    podmanMachineRequired: boolean;
  };
  isRestartingSsh: boolean;
  isWindows: boolean;
  currentMemoryMb: number;
  memorySliderValue: number[];
  memoryHasChanged: boolean;
  formatMemory: (val: number) => string;
  validatingBrewery: boolean;
  breweryValidationMessage: string;
  breweryValidationSuccess: boolean;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'update:memorySliderValue', value: number[]): void;
  (e: 'update:field', key: keyof Settings, value: Settings[keyof Settings]): void;
  (e: 'useRecommendedMemory'): void;
  (e: 'resetMemory'): void;
  (e: 'applyMemory'): void;
  (e: 'resetBrewery'): void;
}>();

const breweryStatusClass = computed(() => {
  if (props.validatingBrewery) return 'text-ink-gray-6';
  return props.breweryValidationSuccess ? 'text-ink-green-6' : 'text-ink-red-6';
});

const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
  emit('update:field', key, value);
};
</script>