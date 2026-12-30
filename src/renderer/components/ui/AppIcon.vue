<template>
  <div
    class="flex shrink-0 items-center justify-center overflow-hidden bg-surface-gray-2 font-semibold text-ink-gray-6 ring-1 ring-outline-gray-2"
    :class="sizeClass"
  >
    <img
      v-if="src && !imageError"
      :src="src"
      alt=""
      class="size-full object-cover"
      @error="imageError = true"
    >
    <span v-else>
      {{ fallbackLetter }}
    </span>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = withDefaults(
  defineProps<{
    src?: string | null;
    name: string;
    size?: 'sm' | 'md' | 'lg';
  }>(),
  {
    src: null,
    size: 'md',
  }
);

const imageError = ref(false);

watch(
  () => props.src,
  () => {
    imageError.value = false;
  }
);

const sizeClass = computed(() => {
  if (props.size === 'sm') return 'size-8 rounded-5 text-xs';
  if (props.size === 'lg') return 'size-12 rounded-6 text-base-semibold';
  return 'size-10 rounded-6 text-sm-semibold';
});

const fallbackLetter = computed(() => (props.name || '?').trim().charAt(0).toUpperCase() || '?');
</script>
