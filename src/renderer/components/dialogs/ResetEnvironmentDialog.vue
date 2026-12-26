<template>
  <ConfirmationDialog
    :open="open"
    title="Reset"
    message="This will permanently remove all local benches/sites data, containers, and the dedicated Podman VM. Type RESET to continue."
    confirm-label="Reset"
    confirmation-phrase="RESET"
    :typed-value="typedValue"
    @update:typed-value="typedValue = $event"
    @cancel="onCancel"
    @confirm="onConfirm"
  />
</template>

<script setup lang="ts">
import { toast } from 'frappe-ui';
import { ref, watch } from 'vue';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import { ACTIVITIES_STORAGE_KEY, useDiagnostics } from '@frappe-local/renderer/composables/system';

const props = defineProps<{
  open: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void;
}>();

const { Reset } = useDiagnostics();
const typedValue = ref('');

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      typedValue.value = '';
    }
  }
);

const onCancel = (): void => {
  typedValue.value = '';
  emit('update:open', false);
};

const onConfirm = async (): Promise<void> => {
  onCancel();

  const ok = await Reset();
  if (!ok) {
    return;
  }

  localStorage.removeItem(ACTIVITIES_STORAGE_KEY);
  toast.success('Development state reset. Reloading app');
  window.location.reload();
};
</script>
