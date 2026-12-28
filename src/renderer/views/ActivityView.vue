<template>
  <section class="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-5">
    <PageHeader class="[-webkit-app-region:drag]">
      <div class="flex min-w-0 items-center gap-3">
        <h1 class="text-lg-medium truncate text-ink-gray-9">
          Activity
        </h1>
        <Badge
          v-if="statusCounts.active > 0"
          theme="blue"
          size="md"
          variant="subtle"
          class="shrink-0"
        >
          <template #prefix>
            <i
              class="lucide-loader-circle size-3 animate-spin"
              aria-hidden="true"
            />
          </template>
          {{ statusCounts.active }} active
        </Badge>
      </div>
      <div
        v-if="tasks.length > 0"
        class="flex items-center gap-2 [-webkit-app-region:no-drag]"
      >
        <Button
          v-if="hasCompletedTasks && statusCounts.active > 0"
          variant="subtle"
          theme="gray"
          icon-left="lucide-check-check"
          @click="onClearCompleted"
        >
          Clear completed
        </Button>
        <Button
          variant="subtle"
          theme="red"
          icon-left="lucide-trash-2"
          @click="showClearConfirm = true"
        >
          Clear all
        </Button>
      </div>
    </PageHeader>

    <ActivityList
      class="flex-1"
      empty-state-class="flex-1 !min-h-0 pb-28"
      :tasks="tasks"
      :loading="progressLoading"
      :error="progressError"
      :show-resource-filter="true"
      :default-recent-only="true"
      @select-task="activeLogTaskId = $event"
      @retry="retryProgressSubscription"
    />

    <ConfirmationDialog
      :open="showClearConfirm"
      title="Clear All Activity"
      message="Are you sure you want to clear all activity history, including items outside the current filters? This action cannot be undone."
      @confirm="onConfirmClear"
      @cancel="showClearConfirm = false"
    />
  </section>
</template>

<script setup lang="ts">
import { Badge, Button, PageHeader, toast } from 'frappe-ui';
import { computed, ref } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import ActivityList from '@frappe-local/renderer/components/ui/ActivityList.vue';
import { useProgressCenter } from '@frappe-local/renderer/composables/system';
import {
  countProgressTaskStatuses,
  isProgressTaskActive,
} from '@frappe-local/renderer/controllers';

const {
  tasks,
  loading: progressLoading,
  error: progressError,
  clearTasks,
  clearCompletedTasks,
  activeLogTaskId,
  reconnect,
} = useProgressCenter();

const showClearConfirm = ref(false);

const onConfirmClear = () => {
  clearTasks();
  showClearConfirm.value = false;
};

const onClearCompleted = () => {
  clearCompletedTasks();
  toast.success('Completed activity cleared.');
};

const statusCounts = computed(() => countProgressTaskStatuses(tasks.value, false));

const hasCompletedTasks = computed(() =>
  tasks.value.some((task) => !isProgressTaskActive(task))
);

const retryProgressSubscription = async (): Promise<void> => {
  await reconnect();
};
</script>
