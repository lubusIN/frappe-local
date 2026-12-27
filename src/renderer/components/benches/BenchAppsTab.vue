<template>
  <ScrollArea class="h-full">
    <div class="mx-auto w-full max-w-4xl px-6 py-5">
      <AppManager
        class="pt-1 w-full"
        container-class="flex flex-col gap-1 w-full"
        :resource-id="bench.id"
        :resource-name="bench.name"
        :bench-status="bench.status"
        context="bench"
        :active-app-ids="bench.apps || []"
        :disabled="!canMutate || updating"
        :frappe-version="bench.frappeVersion"
        :loading-app-id="updating ? pendingRemoveId || 'adding' : null"
        @add-app="$emit('addApp', $event)"
        @remove-app="$emit('removeApp', $event)"
        @install-app="$emit('addApp', $event)"
        @uninstall-app="$emit('removeApp', $event)"
      />
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { ScrollArea } from 'frappe-ui';
import AppManager from '@frappe-local/renderer/components/AppManager.vue';
import type { BenchListItem } from '@frappe-local/shared/core';

defineProps<{
  bench: BenchListItem;
  canMutate: boolean;
  updating: boolean;
  pendingRemoveId: string | null;
}>();

defineEmits(['addApp', 'removeApp']);
</script>
