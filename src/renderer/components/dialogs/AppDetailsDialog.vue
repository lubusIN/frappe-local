<template>
  <Dialog
    :model-value="open"
    size="lg"
    @update:model-value="emit('update:open', $event)"
  >
    <template #title>
      <div
        v-if="app"
        class="flex min-w-0 items-center gap-3.5"
      >
        <div class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-6 bg-surface-gray-2 text-base-semibold text-ink-gray-6 ring-1 ring-outline-gray-2">
          <img
            v-if="app.icon && !imageError"
            :src="app.icon"
            alt=""
            class="size-full object-cover"
            @error="imageError = true"
          >
          <span v-else>
            {{ (app.name || app.id).charAt(0).toUpperCase() }}
          </span>
        </div>

        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <div class="flex min-w-0 items-center gap-2">
            <h3 class="m-0 truncate text-base-semibold text-ink-gray-9">
              {{ app.name }}
            </h3>
            <Tooltip
              v-if="app.verified"
              text="Verified app"
            >
              <span
                class="lucide-badge-check size-4 shrink-0 text-ink-blue-6"
                aria-hidden="true"
              />
            </Tooltip>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              v-if="app.slug"
              class="font-mono text-[11px] text-ink-gray-5"
            >
              {{ app.slug }}
            </span>
            <Badge
              size="sm"
              variant="subtle"
              :theme="sourceBadge.theme"
            >
              {{ sourceBadge.label }}
            </Badge>
            <Badge
              v-if="displayLicense"
              size="sm"
              variant="subtle"
              theme="gray"
            >
              {{ displayLicense }}
            </Badge>
            <span
              v-if="typeof app.stars === 'number' && app.stars > 0"
              class="inline-flex items-center gap-1 text-xs text-ink-gray-5"
            >
              <span
                class="lucide-star size-3 text-ink-amber-5"
                aria-hidden="true"
              />
              {{ formatStars(app.stars) }}
            </span>
          </div>
        </div>
      </div>
    </template>

    <template #default>
      <div
        v-if="app"
        class="space-y-5 text-sm text-ink-gray-7"
      >
        <p class="leading-relaxed text-ink-gray-7">
          {{ app.description || 'No description provided.' }}
        </p>

        <Alert
          v-if="app.compatibilityStatus === 'blocked' && app.compatibilityMessage"
          theme="red"
          :title="app.compatibilityMessage"
          :dismissible="false"
        />
        <Alert
          v-else-if="app.compatibilityStatus === 'warning' && app.compatibilityMessage"
          theme="amber"
          :title="app.compatibilityMessage"
          :dismissible="false"
        />

        <div
          v-if="app.installedVersion || app.installedBranch || app.installedCommit"
          class="rounded-6 border border-outline-gray-2 bg-surface-gray-1 px-3.5 py-2.5"
        >
          <h4 class="mb-1.5 text-xs-semibold uppercase tracking-wide text-ink-gray-5">
            Installed Version
          </h4>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-ink-gray-8">
            <span v-if="app.installedVersion">v{{ app.installedVersion }}</span>
            <span v-if="app.installedBranch">branch: {{ app.installedBranch }}</span>
            <span v-if="app.installedCommit">commit: {{ app.installedCommit.slice(0, 7) }}</span>
          </div>
        </div>

        <div v-if="displayCategories.length > 0">
          <h4 class="mb-2 text-xs-semibold uppercase tracking-wide text-ink-gray-5">
            Categories
          </h4>
          <div class="flex flex-wrap gap-1.5">
            <Badge
              v-for="cat in displayCategories"
              :key="cat"
              size="sm"
              variant="subtle"
              theme="gray"
            >
              {{ cat }}
            </Badge>
          </div>
        </div>

        <div v-if="nonFrappeRequiredApps.length > 0">
          <h4 class="mb-2 text-xs-semibold uppercase tracking-wide text-ink-gray-5">
            Requires
          </h4>
          <div class="flex flex-wrap gap-1.5">
            <Badge
              v-for="dep in nonFrappeRequiredApps"
              :key="dep"
              size="sm"
              variant="subtle"
              theme="gray"
            >
              {{ dep }}
            </Badge>
          </div>
        </div>

        <div v-if="versionEntries.length > 0">
          <h4 class="mb-2 text-xs-semibold uppercase tracking-wide text-ink-gray-5">
            Compatibility
          </h4>
          <div class="flex flex-wrap gap-1.5">
            <Badge
              v-for="entry in versionEntries"
              :key="entry"
              size="sm"
              variant="outline"
              theme="gray"
            >
              {{ entry }}
            </Badge>
          </div>
        </div>

        <div v-if="hasLinks">
          <h4 class="mb-2 text-xs-semibold uppercase tracking-wide text-ink-gray-5">
            Links
          </h4>
          <div class="flex flex-wrap items-center gap-2">
            <Button
              v-if="app.source"
              variant="outline"
              size="xs"
              :icon-left="app.type === 'local' ? 'lucide-folder' : undefined"
              @click="onOpenSource"
            >
              <template
                v-if="app.type !== 'local'"
                #prefix
              >
                <GithubIcon class="size-3.5" />
              </template>
              {{ app.type === 'local' ? 'Open folder' : 'GitHub' }}
            </Button>
            <Button
              v-if="app.website"
              variant="outline"
              size="xs"
              icon-left="lucide-globe"
              @click="openUrl(app.website)"
            >
              Website
            </Button>
            <Button
              v-if="app.documentation"
              variant="outline"
              size="xs"
              icon-left="lucide-book-open"
              @click="openUrl(app.documentation)"
            >
              Documentation
            </Button>
          </div>
        </div>
      </div>
    </template>

    <template #actions>
      <div class="flex w-full items-center justify-end gap-2">
        <Button
          variant="subtle"
          @click="emit('update:open', false)"
        >
          Close
        </Button>
        <slot
          v-if="app"
          name="actions"
          :app="app"
        />
      </div>
    </template>
  </Dialog>
</template>

<script setup lang="ts">
import { Alert, Badge, Button, Dialog, Tooltip, toast } from 'frappe-ui';
import { computed, ref, watch } from 'vue';
import { useIpc } from '@frappe-local/renderer/composables/system';
import { getAppPresentationMeta } from '@frappe-local/renderer/composables/data';
import GithubIcon from '../icons/GithubIcon.vue';

export interface AppDetailsData {
  id: string;
  name: string;
  slug?: string;
  description?: string;
  icon?: string;
  source?: string;
  type?: string;
  verified?: boolean;
  license?: string;
  stars?: number;
  version?: string;
  branch?: string;
  installedVersion?: string;
  installedBranch?: string;
  installedCommit?: string;
  website?: string;
  documentation?: string;
  categories?: string[];
  requiredApps?: string[];
  installBranches?: Record<string, string>;
  latestByBranch?: Record<string, { version: string; commit: string }>;
  supportedBenchVersions?: string[];
  minimumFrappeVersion?: string;
  compatibilityStatus?: 'ok' | 'warning' | 'blocked';
  compatibilityMessage?: string;
}

const props = defineProps<{
  open: boolean;
  app: AppDetailsData | null;
}>();

const emit = defineEmits<{
  'update:open': [value: boolean];
}>();

const ipc = useIpc();
const imageError = ref(false);

watch(
  () => [props.app?.id, props.app?.icon],
  () => {
    imageError.value = false;
  }
);

const sourceBadge = computed(() => {
  const meta = getAppPresentationMeta(props.app?.type);
  return { label: meta.sourceBadgeLabel, theme: meta.sourceBadgeTheme };
});

const displayLicense = computed(() => {
  const value = props.app?.license?.trim();
  if (!value) return '';
  if (['other', 'unknown', 'n/a'].includes(value.toLowerCase())) return '';
  return value;
});

const displayCategories = computed(() =>
  Array.from(new Set((props.app?.categories ?? []).map((cat) => cat.trim()).filter(Boolean)))
);

const nonFrappeRequiredApps = computed(() =>
  (props.app?.requiredApps ?? []).filter((dep) => dep.trim().toLowerCase() !== 'frappe')
);

const versionEntries = computed(() => {
  if (!props.app) return [];
  const entries: string[] = [];
  if (props.app.latestByBranch && Object.keys(props.app.latestByBranch).length > 0) {
    for (const [branch, ref] of Object.entries(props.app.latestByBranch)) {
      entries.push(`${branch} → v${ref.version.replace(/^v/i, '')}`);
    }
  } else if (props.app.installBranches && Object.keys(props.app.installBranches).length > 0) {
    for (const [frappeVersion, branch] of Object.entries(props.app.installBranches)) {
      entries.push(`${frappeVersion} → ${branch}`);
    }
  } else if (props.app.supportedBenchVersions && props.app.supportedBenchVersions.length > 0) {
    entries.push(...props.app.supportedBenchVersions);
  } else if (props.app.minimumFrappeVersion) {
    entries.push(`>= ${props.app.minimumFrappeVersion}`);
  } else if (props.app.branch) {
    entries.push(`branch: ${props.app.branch}`);
  }
  return entries;
});

const hasLinks = computed(() => Boolean(props.app?.source || props.app?.website || props.app?.documentation));

const formatStars = (stars: number): string => {
  if (stars >= 1000) {
    return `${(stars / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  }
  return String(stars);
};

const toGithubWebUrl = (source: string): string => {
  const trimmed = source.trim().replace(/\/+$/, '');
  if (trimmed.startsWith('git@github.com:')) {
    return `https://github.com/${trimmed.slice('git@github.com:'.length).replace(/\.git$/, '')}`;
  }
  return trimmed.replace(/\.git$/, '');
};

const openUrl = async (url: string) => {
  try {
    const opened = await ipc.openExternal(url);
    if (!opened) toast.error('Failed to open link.');
  } catch {
    toast.error('Failed to open link.');
  }
};

const onOpenSource = async () => {
  if (!props.app?.source) return;
  if (props.app.type === 'local') {
    try {
      const opened = await ipc.openCustomAppFolder(props.app.id);
      if (!opened) toast.error('Failed to open local folder.');
    } catch {
      toast.error('Failed to open local folder.');
    }
    return;
  }
  await openUrl(toGithubWebUrl(props.app.source));
};
</script>
