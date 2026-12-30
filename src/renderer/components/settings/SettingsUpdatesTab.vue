<template>
  <SettingsHeader
    title="Updates"
    description="Version and release settings."
  >
    <template #actions>
      <Badge
        variant="subtle"
        theme="gray"
        :label="`v${appVersion}`"
      />
    </template>
  </SettingsHeader>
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
        <SettingsRow
          title="Auto Update"
          description="Check and download in the background."
        >
          <Switch
            :model-value="form.autoUpdateEnabled"
            size="sm"
            @update:model-value="updateField('autoUpdateEnabled', $event)"
          />
        </SettingsRow>

        <SettingsRow
          title="Update Channel"
          description="Release track for new versions."
        >
          <Select
            :model-value="form.updateChannel"
            class="min-w-28"
            :options="[
              { label: 'Stable', value: 'stable' },
              { label: 'Dev', value: 'dev' }
            ]"
            @update:model-value="updateField('updateChannel', $event === 'dev' ? 'dev' : 'stable')"
          />
        </SettingsRow>

        <SettingsRow title="Check for Updates">
          <template #description>
            <span>Last checked: {{ formattedLastChecked }}</span>
            <span
              v-if="updateMessage"
              class="mt-1.5 flex items-center gap-1.5 text-xs font-medium"
              :class="updateStatusMeta.colorClass"
            >
              <span
                :class="[updateStatusMeta.icon, 'size-3.5 shrink-0']"
                aria-hidden="true"
              />
              <span>{{ updateMessage }}</span>
            </span>
          </template>
          <Button
            v-if="isUpdateAvailable"
            size="sm"
            variant="solid"
            icon-left="lucide-download"
            :loading="isDownloadingUpdate"
            @click="$emit('downloadUpdate')"
          >
            Download & Install
          </Button>
          <Button
            v-else
            size="sm"
            variant="subtle"
            icon-left="lucide-refresh-cw"
            :loading="isCheckingForUpdates"
            :disabled="isDownloadingUpdate"
            @click="$emit('checkForUpdates')"
          >
            Check Now
          </Button>
        </SettingsRow>
      </div>
    </div>
  </SettingsBody>
</template>

<script setup lang="ts">
import { Badge, Button, Select, SettingsHeader, SettingsBody, SettingsRow, Switch } from 'frappe-ui';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import type { Settings } from '@frappe-local/shared/domain';
import { computed } from 'vue';

const props = defineProps<{
  form: Settings;
  loading: boolean;
  error: string | null;
  appVersion: string;
  updateMessage: string | null;
  updateStatusTone: 'idle' | 'available' | 'success' | 'error' | 'info';
  isUpdateAvailable: boolean;
  isCheckingForUpdates: boolean;
  isDownloadingUpdate: boolean;
  formattedLastChecked: string;
}>();

const statusMetaMap = {
  available: { icon: 'lucide-download', colorClass: 'text-ink-blue-6' },
  success: { icon: 'lucide-check-circle-2', colorClass: 'text-ink-green-6' },
  error: { icon: 'lucide-alert-circle', colorClass: 'text-ink-red-6' },
  info: { icon: 'lucide-info', colorClass: 'text-ink-gray-6' },
  idle: { icon: 'lucide-info', colorClass: 'text-ink-gray-6' },
} as const;

const updateStatusMeta = computed(() => statusMetaMap[props.updateStatusTone]);

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'checkForUpdates'): void;
  (e: 'downloadUpdate'): void;
  (e: 'update:field', key: keyof Settings, value: Settings[keyof Settings]): void;
}>();

const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
  emit('update:field', key, value);
};
</script>