<template>
  <Dialog
    :model-value="true"
    title="Add Custom App"
    size="xl"
    @update:model-value="(val) => { if (!val) close() }"
  >
    <template #default>
      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1.5">
          <label class="text-sm font-medium text-ink-gray-9">Source Type</label>
          <TabButtons
            v-model="appType"
            :options="[
              { label: 'GitHub', value: 'github', iconLeft: markRaw(GithubIcon) },
              { label: 'Local', value: 'local', iconLeft: 'lucide-folder' }
            ]"
          />
        </div>

        <div
          v-if="appType === 'github'"
          class="flex flex-col gap-1.5"
        >
          <FormControl
            v-model="source"
            type="text"
            label="GitHub Repository URL"
            placeholder="e.g. https://github.com/frappe/hrms"
            :error="error || undefined"
          />
          
          <div
            v-show="!(source && !isCheckingVisibility && isRepoPrivate && !shareSshKeysEnabled)"
            class="h-5 mt-0.5 flex items-center transition-all duration-200"
          >
            <p
              v-if="!source"
              class="text-xs text-ink-gray-5"
            >
              We'll fetch metadata from it.
            </p>
            <p
              v-else-if="isCheckingVisibility"
              class="text-xs text-ink-gray-5 animate-pulse"
            >
              Checking repository visibility...
            </p>
            <p
              v-else-if="!isRepoPrivate"
              class="text-xs text-ink-green-5 flex items-center gap-1"
            >
              <span
                class="lucide-check w-3.5 h-3.5"
                aria-hidden="true"
              />
              Repository is accessible.
            </p>
            <p
              v-else-if="isRepoPrivate && shareSshKeysEnabled"
              class="text-xs text-ink-green-5 flex items-center gap-1"
            >
              <span
                class="lucide-check w-3.5 h-3.5"
                aria-hidden="true"
              />
              Private repository ready (SSH enabled).
            </p>
          </div>
          
          <div
            v-if="source && !isCheckingVisibility && isRepoPrivate && !shareSshKeysEnabled"
            class="mt-1"
          >
            <Alert
              title="This repository appears to be private or unreachable. You must enable SSH key sharing below to install it."
              theme="amber"
              :dismissible="false"
            />
          </div>
        </div>

        <div
          v-else
          class="flex flex-col gap-1.5"
        >
          <div class="flex gap-2 items-end">
            <FormControl
              v-model="source"
              type="text"
              label="Local Folder Path"
              placeholder="/Users/username/projects/my-app"
              class="flex-1"
            />
            <Button
              @click="pickFolder"
            >
              Browse
            </Button>
          </div>
          <ErrorMessage
            v-if="error"
            :message="error"
          />
        </div>
        
        <div
          v-if="appType === 'github'"
          class="flex flex-row items-center gap-4 border-t border-outline-gray-1 pt-3"
        >
          <Switch
            :model-value="shareSshKeysEnabled"
            size="sm"
            aria-label="Share SSH Keys with Benches"
            @update:model-value="onToggleSshKeys"
          />
          <div class="flex flex-col">
            <span class="text-sm font-medium text-ink-gray-9">Share SSH Keys with Benches</span>
            <p class="text-xs text-ink-gray-5">
              Mounts your local ~/.ssh directory into benches to fetch private GitHub repos.
            </p>
          </div>
        </div>
      </div>
    </template>
    <template #actions>
      <div class="flex justify-end gap-2 w-full">
        <Button
          variant="subtle"
          @click="close"
        >
          Cancel
        </Button>
        <Button
          variant="solid"
          :disabled="!isValid"
          @click="onConfirm"
        >
          Add App
        </Button>
      </div>
    </template>
  </Dialog>
  
  <ConfirmationDialog
    :open="showSshConfirmation"
    title="Restart Running Benches?"
    message="Changing SSH Key sharing requires a restart of all running benches to apply the new volume mounts. Are you sure you want to proceed?"
    confirm-label="Restart & Proceed"
    @confirm="onConfirmSshSave"
    @cancel="onCancelSshSave"
  />
</template>

<script setup lang="ts">
import { Alert, Button, Dialog, Switch, TabButtons, FormControl, ErrorMessage } from 'frappe-ui';
import ConfirmationDialog from '@frappe-local/renderer/components/dialogs/ConfirmationDialog.vue';
import { computed, onBeforeUnmount, onMounted, ref, watch, markRaw } from 'vue';
import { useCustomApps } from '@frappe-local/renderer/composables/data';
import { useSshKeys } from '@frappe-local/renderer/composables/system';
import GithubIcon from '../icons/GithubIcon.vue';

const props = defineProps<{
  initialSource?: string;
}>();

const emit = defineEmits<{
  (e: 'close'): void;
  (e: 'enqueued'): void;
}>();

const { pendingCustomApps, enqueue } = useCustomApps();

const appType = ref<'github' | 'local'>('github');
const source = ref(props.initialSource ?? '');
const error = ref<string | null>(null);

const shareSshKeysEnabled = ref(false);
const isRepoPrivate = ref(false);
const isCheckingVisibility = ref(false);

onMounted(async () => {
  const settings = await window.frappeLocal?.getSettings();
  if (settings) {
    shareSshKeysEnabled.value = settings.shareSshKeys;
  }
  if (props.initialSource) {
    checkVisibility(props.initialSource);
  }
});

let visibilityTimer: ReturnType<typeof setTimeout> | null = null;
const cancelVisibilityCheck = () => {
  if (visibilityTimer) {
    clearTimeout(visibilityTimer);
    visibilityTimer = null;
  }
};

const checkVisibility = (url: string) => {
  cancelVisibilityCheck();
  visibilityTimer = setTimeout(async () => {
    visibilityTimer = null;
    if (!url || appType.value !== 'github') {
      isRepoPrivate.value = false;
      isCheckingVisibility.value = false;
      return;
    }
    isCheckingVisibility.value = true;
    try {
      const isPublic = await window.frappeLocal?.checkGithubRepoVisibility(url);
      if (source.value !== url) return;
      isRepoPrivate.value = !isPublic;
    } catch (err) {
      console.error('Failed to check repo visibility:', err);
      if (source.value !== url) return;
      // Assume private if check fails so they can still see the SSH option
      isRepoPrivate.value = true;
    } finally {
      if (source.value === url) {
        isCheckingVisibility.value = false;
      }
    }
  }, 500);
};

onBeforeUnmount(cancelVisibilityCheck);

watch(source, (newVal) => {
  if (newVal && appType.value === 'github') {
    isCheckingVisibility.value = true;
  } else {
    isCheckingVisibility.value = false;
    isRepoPrivate.value = false;
  }
  checkVisibility(newVal);
});

const { showSshConfirmation, pendingSshValue, handleSshToggle, performSshSave } = useSshKeys();

const onToggleSshKeys = async (nextValue: boolean) => {
  const settings = await window.frappeLocal?.getSettings().catch(() => null);
  if (settings && settings.shareSshKeys === nextValue) {
    shareSshKeysEnabled.value = nextValue;
    return; // Ignore if the value hasn't actually changed in the backend
  }
  await handleSshToggle(nextValue, async () => {
    const ok = await performSshSave(nextValue, false);
    if (ok) {
      shareSshKeysEnabled.value = nextValue;
    }
  });
};

const onConfirmSshSave = async () => {
  showSshConfirmation.value = false;
  const ok = await performSshSave(pendingSshValue.value, true);
  if (ok) {
    shareSshKeysEnabled.value = pendingSshValue.value;
  }
};

const onCancelSshSave = () => {
  showSshConfirmation.value = false;
};

const isValid = computed(() => {
  if (source.value.trim().length === 0) return false;
  if (appType.value === 'github') {
    if (isCheckingVisibility.value) return false;
    if (isRepoPrivate.value && !shareSshKeysEnabled.value) return false;
  }
  return true;
});

const close = () => {
  emit('close');
};

const pickFolder = async () => {
  const result = await window.frappeLocal?.pickBenchFolder();
  if (result) {
    source.value = result;
  }
};

watch(appType, () => {
  cancelVisibilityCheck();
  isCheckingVisibility.value = false;
  isRepoPrivate.value = false;
  source.value = '';
  error.value = null;
});

const onConfirm = async () => {
  if (!isValid.value) return;

  error.value = null;
  let cleanSource = source.value.trim();

  if (appType.value === 'github') {
    cleanSource = cleanSource.replace(/\/+$/, '');
    
    if (isRepoPrivate.value) {
      if (cleanSource.startsWith('https://github.com/')) {
        cleanSource = `git@github.com:${cleanSource.substring('https://github.com/'.length)}`;
        if (!cleanSource.endsWith('.git')) cleanSource += '.git';
      }
    }
  }

  try {
    const existingApps = await window.frappeLocal?.listCustomApps();
    const candidates = [
      ...(existingApps ?? []).map((app) => ({ type: app.type, source: app.source })),
      ...pendingCustomApps.value.map((app) => ({ type: app.type, source: app.source })),
    ];
    const isDuplicate = candidates.some((app) => {
      if (app.type === 'local' && appType.value === 'local') {
        return app.source.replace(/\/$/, '') === cleanSource.replace(/\/$/, '');
      }
      if (app.type === 'github' && appType.value === 'github') {
        const normalize = (s: string) =>
          s.toLowerCase()
            .replace(/\/+$/, '')
            .replace(/\.git$/, '')
            .replace(/^https:\/\/github\.com\//, '')
            .replace(/^git@github\.com:/, '');
        return normalize(app.source) === normalize(cleanSource);
      }
      return false;
    });

    if (isDuplicate) {
      error.value = 'An app with this source already exists.';
      return;
    }
  } catch (err) {
    console.warn('Failed to check existing apps for duplicates:', err);
  }

  enqueue(appType.value, cleanSource);
  emit('enqueued');
  close();
};
</script>
