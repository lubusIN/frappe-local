<template>
  <SettingsHeader
    title="General"
    description="Defaults for your local environment."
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
        <SettingsRow
          title="Frappe Version"
          description="Default for new benches."
        >
          <FrappeVersionSelect
            :model-value="form.defaultFrappeVersion"
            class="min-w-28"
            @update:model-value="updateField('defaultFrappeVersion', $event)"
          />
        </SettingsRow>

        <SettingsRow
          title="Storage Path"
          description="Directory for benches and sites."
        >
          <TextInput
            :model-value="form.storagePath"
            type="text"
            placeholder="/path/to/storage"
            required
            class="w-full sm:w-72"
            @update:model-value="updateField('storagePath', String($event ?? ''))"
          >
            <template #suffix>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon="lucide-folder-open"
                tooltip="Browse folder"
                aria-label="Browse storage path"
                class="-me-1.5"
                @click="$emit('pickStoragePath')"
              />
            </template>
          </TextInput>
        </SettingsRow>

        <SettingsRow
          title="Terminal"
          description="Used for opening bench shells."
        >
          <div class="flex flex-col items-end gap-2">
            <Select
              :model-value="selectedTerminalOption"
              :options="terminalOptions"
              class="min-w-28"
              @update:model-value="$emit('update:selectedTerminalOption', String($event ?? 'default'))"
            />
            <FormControl
              v-if="selectedTerminalOption === 'custom'"
              :model-value="form.terminalPreference"
              type="text"
              placeholder="e.g. /usr/local/bin/my-term"
              class="w-full sm:w-72"
              @update:model-value="updateField('terminalPreference', $event)"
            />
          </div>
        </SettingsRow>
      </div>
    </div>
  </SettingsBody>
</template>

<script setup lang="ts">
import { Button, FormControl, Select, SettingsHeader, SettingsBody, SettingsRow, TextInput } from 'frappe-ui';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import FrappeVersionSelect from '@frappe-local/renderer/components/ui/FrappeVersionSelect.vue';
import type { Settings } from '@frappe-local/shared/domain';

defineProps<{
  form: Settings;
  loading: boolean;
  error: string | null;
  terminalOptions: Array<{ label: string; value: string }>;
  selectedTerminalOption: string;
}>();

const emit = defineEmits<{
  (e: 'refresh'): void;
  (e: 'pickStoragePath'): void;
  (e: 'update:selectedTerminalOption', value: string): void;
  (e: 'update:field', key: keyof Settings, value: Settings[keyof Settings]): void;
}>();

const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
  emit('update:field', key, value);
};
</script>