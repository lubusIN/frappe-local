<template>
  <Badge
    class="w-fit shrink-0"
    :size="size"
    variant="outline"
    :theme="resolvedTheme"
  >
    <span class="inline-flex items-center gap-1.5">
      <i
        v-if="status === 'running' || status === 'cancelling'"
        class="lucide-loader-circle size-3 animate-spin"
        :class="status === 'cancelling' ? 'text-ink-amber-5' : 'text-ink-blue-5'"
        aria-hidden="true"
      />
      <i
        v-else-if="status === 'queued'"
        class="lucide-clock size-3 text-ink-blue-5"
        aria-hidden="true"
      />
      <span
        v-else
        class="size-1.5 shrink-0 rounded-full"
        :class="dotClass"
        aria-hidden="true"
      />
      <span>{{ resolvedLabel }}</span>
    </span>
  </Badge>
</template>

<script setup lang="ts">
import { Badge } from 'frappe-ui';
import { computed } from 'vue';
import { formatStatus, statusTheme } from '@frappe-local/renderer/utils';

const props = withDefaults(defineProps<{
  status: string;
  size?: 'sm' | 'md' | 'lg';
  matchBorder?: boolean;
  label?: string;
}>(), {
  size: 'sm',
  matchBorder: false,
  label: undefined,
});

const resolvedTheme = computed(() => {
  if (props.matchBorder) {
    return statusTheme(props.status, 'task');
  }
  return props.status === 'failure' ? 'red' : 'gray';
});

const resolvedLabel = computed(() =>
  props.label ?? formatStatus(props.status, 'task')
);

const dotClass = computed(() => {
  if (props.status === 'success') return 'bg-surface-green-7';
  if (props.status === 'failure') return 'bg-surface-red-7';
  return 'bg-surface-gray-5';
});
</script>
