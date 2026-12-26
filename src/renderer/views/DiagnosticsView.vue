<template>
  <div class="flex flex-col gap-6">
    <PageHeader class="[-webkit-app-region:drag]">
      <h1 class="text-lg-medium truncate text-ink-gray-9">
        Diagnostics
      </h1>
      <div class="flex items-center gap-3 [-webkit-app-region:no-drag]">
        <Button
          variant="solid"
          :disabled="running || resetting"
          :loading="running"
          :icon-left="'lucide-play'"
          @click="run"
        >
          {{ running ? 'Running' : 'Run' }}
        </Button>
      </div>
    </PageHeader>

    <DiagnosticsPanel
      :report="report"
      :running="running"
      :fixing="fixing"
      :error="error"
      @run="run"
      @fix="fix"
    >
      <template #summary-action>
        <div class="flex flex-col gap-4 rounded-6 border border-outline-red-3 bg-surface-red-2 p-4 sm:flex-row sm:items-start sm:justify-between">
          <div class="flex items-start gap-3">
            <div class="flex size-10 shrink-0 items-center justify-center rounded-6 text-ink-red-7">
              <span
                class="lucide-rotate-ccw size-5"
                aria-hidden="true"
              />
            </div>
            <div class="min-w-0">
              <h3 class="text-base-semibold text-ink-red-7">
                Reset Environment
              </h3>
              <p class="mt-1 text-sm leading-5 text-ink-gray-6">
                Clear local data and runtime containers.
              </p>
            </div>
          </div>
          <div class="flex justify-end">
            <Button
              theme="red"
              variant="solid"
              :icon="'lucide-rotate-ccw'"
              :loading="resetting"
              :disabled="running || fixing || resetting"
              @click="onOpenResetConfirm"
            >
              Reset
            </Button>
          </div>
        </div>
      </template>
    </DiagnosticsPanel>

    <ResetEnvironmentDialog v-model:open="showResetConfirm" />
  </div>
</template>

<script setup lang="ts">
import { Button, PageHeader } from 'frappe-ui';
import { ref } from 'vue';
import DiagnosticsPanel from '@frappe-local/renderer/components/DiagnosticsPanel.vue';
import ResetEnvironmentDialog from '@frappe-local/renderer/components/dialogs/ResetEnvironmentDialog.vue';
import { useDiagnostics } from '@frappe-local/renderer/composables/system';

const { report, running, fixing, resetting, error, run, fix } = useDiagnostics();

const showResetConfirm = ref(false);

const onOpenResetConfirm = (): void => {
  showResetConfirm.value = true;
};
</script>
