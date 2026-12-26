<template>
  <div class="grid min-w-max grid-cols-[32px_minmax(0,1fr)] gap-2.5 pl-2 pr-4 py-px hover:bg-surface-gray-1/60 transition-colors">
    <span
      class="text-right tabular-nums text-ink-gray-4/70 select-none pr-2 border-r border-outline-gray-1"
      :title="formatFullTime(log.timestamp)"
    >
      {{ log.lineNumber }}
    </span>
    <div class="min-w-0 whitespace-pre flex items-start gap-2">
      <span
        v-if="log.logLevel && log.logLevel !== 'info'"
        class="shrink-0 uppercase text-[10px] font-semibold px-1 rounded-4 mt-0.5 leading-4"
        :class="levelBadgeClass(log.logLevel)"
      >
        {{ log.logLevel }}
      </span>
      <span :class="messageClass(log.logLevel, log.message)">{{ log.message }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { TaskLogLevel } from '@frappe-local/shared/domain';

defineProps<{
  log: {
    lineNumber: number;
    message: string;
    timestamp: string;
    logLevel: TaskLogLevel | null;
  };
}>();

const formatFullTime = (timestamp: string) => new Date(timestamp).toLocaleString();

const levelBadgeClass = (level: TaskLogLevel | null) => {
  if (level === 'error') return 'bg-surface-red-2 text-ink-red-5';
  if (level === 'warning') return 'bg-surface-amber-2 text-ink-amber-5';
  return 'bg-surface-gray-3 text-ink-gray-6';
};

const messageClass = (level: TaskLogLevel | null, message: string) => {
  if (level === 'error') return 'text-ink-red-7';
  if (level === 'warning') return 'text-ink-amber-5';
  if (message.trimStart().startsWith('$ ')) return 'font-medium text-ink-gray-9';
  return 'text-ink-gray-8';
};
</script>
