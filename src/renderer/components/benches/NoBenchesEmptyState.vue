<template>
  <EmptyState
    class="flex-1 !min-h-0 pb-28"
    title="No benches yet"
    description="Create a bench to manage Frappe apps and sites."
    :icon="'lucide-boxes'"
  >
    <Button
      variant="solid"
      :icon-left="'lucide-plus'"
      @click="$emit('create')"
    >
      Create
    </Button>
  </EmptyState>
</template>

<script setup lang="ts">
import { Button } from 'frappe-ui';
import EmptyState from '@frappe-local/renderer/components/ui/EmptyState.vue';

defineEmits<{
  (e: 'create'): void;
}>();
</script>
