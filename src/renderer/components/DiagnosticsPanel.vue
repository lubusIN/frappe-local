<template>
  <div class="flex flex-col w-full h-full min-w-0">
    <StatePanel
      v-if="error"
      kind="error"
      title="Diagnostics failed"
      :body="error"
      action-label="Retry"
      @action="$emit('run')"
    />

    <StatePanel
      v-else-if="!report && !running"
      kind="empty"
      title="No report"
      body="Run diagnostics to verify environment readiness."
    />

    <StatePanel
      v-else-if="running && !report"
      kind="loading"
      title="Running..."
      body="Inspecting local dependencies."
    />

    <div
      v-else-if="report"
      class="flex flex-col flex-1 min-h-0 gap-6"
    >
      <section
        class="flex flex-col gap-4 rounded-6 border p-5 sm:flex-row sm:items-start sm:justify-between"
        :class="summaryCardClass"
      >
        <div class="flex items-start gap-3">
          <div
            class="flex size-10 shrink-0 items-center justify-center rounded-6"
            :class="summaryIconClass"
          >
            <i
              :class="summaryIcon"
              class="size-5"
            />
          </div>
          <div class="min-w-0">
            <h2 class="text-base-semibold text-ink-gray-9">
              {{ summaryTitle }}
            </h2>
            <p class="mt-1 text-sm leading-5 text-ink-gray-6">
              {{ summaryDescription }}
            </p>
          </div>
        </div>
      </section>

      <section
        v-for="group in groupedChecks"
        :key="group.key"
        class="rounded-6 border border-outline-gray-1 bg-surface-base"
      >
        <div class="px-5 pt-5 pb-2">
          <h2 class="text-base-semibold text-ink-gray-9">
            {{ group.label }}
          </h2>
        </div>

        <div class="divide-y divide-outline-gray-1 px-5 pb-2">
          <article
            v-for="check in group.checks"
            :key="`${check.type}-${check.title}`"
            class="flex items-start justify-between gap-4 py-3.5"
          >
            <div class="min-w-0 flex-1">
              <h3 class="text-sm-semibold text-ink-gray-9">
                {{ displayTitle(check) }}
              </h3>
              <p class="mt-0.5 break-words text-sm leading-5 text-ink-gray-6">
                {{ check.description }}
              </p>
              <p
                v-if="check.remediation"
                class="mt-1 break-words text-xs leading-5 text-ink-gray-5"
              >
                <span class="font-medium">Fix:</span> {{ check.remediation }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-2.5 pt-0.5">
              <Badge
                v-if="check.status !== 'passed'"
                :theme="statusTheme(check.status, 'diagnostic')"
                variant="subtle"
                size="md"
              >
                {{ formatStatus(check.status, 'diagnostic') }}
              </Badge>

              <Button
                v-if="(check.title.includes('Windows Subsystem') || check.title.includes('WSL')) && check.status !== 'passed'"
                variant="solid"
                size="sm"
                theme="red"
                :icon="'lucide-wrench'"
                :loading="fixing"
                @click="$emit('fix', 'wsl')"
              >
                Install & Restart
              </Button>
              <Button
                v-else-if="canFix(check)"
                variant="subtle"
                size="sm"
                theme="red"
                :icon="'lucide-wrench'"
                :loading="fixing"
                @click="$emit('fix', check.type)"
              >
                Fix
              </Button>

              <div
                class="flex size-7 shrink-0 items-center justify-center rounded-full"
                :class="statusIconClass(check.status)"
                :title="formatStatus(check.status, 'diagnostic')"
              >
                <i
                  :class="statusIcon(check.status)"
                  class="size-3.5"
                />
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { Badge, Button } from 'frappe-ui';
import { computed} from 'vue';
import type { DiagnosticsCheckResult, DiagnosticsCheckStatus, DiagnosticsReport } from '@frappe-local/shared/domain';
import StatePanel from '@frappe-local/renderer/components/ui/StatePanel.vue';
import { formatStatus, statusTheme } from '@frappe-local/renderer/utils';

const props = defineProps<{
  report: DiagnosticsReport | null;
  running: boolean;
  fixing?: boolean;
  error: string | null;
}>();

defineEmits<{
  run: [];
  fix: [checkType: string];
}>();

const summaryTitle = computed(() => {
  if (props.running) return 'Running diagnostics';
  if (!props.report) return 'No diagnostics report';
  if (props.report.hasCriticalIssues) return 'Critical issues found';
  if (props.report.hasWarnings) return 'Warnings found';
  return 'All checks passed';
});

const summaryDescription = computed(() => {
  if (!props.report) return '';
  return `Last checked ${formattedCompletedAt.value}`;
});

const formattedCompletedAt = computed(() => {
  if (!props.report) return '';

  return new Date(props.report.completedAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
});

const summaryIcon = computed<string>(() => {
  if (props.running) return 'lucide-circle-dashed';
  if (!props.report) return 'lucide-info';
  if (props.report.hasCriticalIssues) return 'lucide-x';
  if (props.report.hasWarnings) return 'lucide-alert-triangle';
  return 'lucide-list-check';
});

const summaryCardClass = computed(() => {
  if (props.running) return 'border-outline-blue-2 bg-surface-base';
  if (!props.report) return 'border-outline-gray-1 bg-surface-base';
  if (props.report.hasCriticalIssues) return 'border-outline-red-2 bg-surface-base';
  if (props.report.hasWarnings) return 'border-outline-amber-2 bg-surface-base';
  return 'border-outline-green-2 bg-surface-green-2';
});

const summaryIconClass = computed(() => {
  if (props.running) return 'bg-surface-blue-2 text-ink-blue-5';
  if (!props.report) return 'bg-surface-gray-2 text-ink-gray-6';
  if (props.report.hasCriticalIssues) return 'bg-surface-red-2 text-ink-red-7';
  if (props.report.hasWarnings) return 'bg-surface-amber-2 text-ink-amber-5';
  return 'bg-surface-green-2 text-ink-green-6';
});

const statusPriority: Record<DiagnosticsCheckStatus, number> = {
  failed: 0,
  warning: 1,
  skipped: 2,
  passed: 3,
};

const checkTitlePriority: Record<string, number> = {
  'Windows Subsystem': 0,
  'Podman Binary': 1,
  'Environment Requirement': 2,
  'Podman Machine': 3,
  'Podman Engine': 4,
  'Docker Compose Binary': 5,
  'Orchestrator Connection': 6,
  'Internet Connectivity': 7,
};

const checkGroupKey = (check: DiagnosticsCheckResult): 'runtime' | 'storage' | 'network' | 'other' => {
  if (check.title === 'Internet Connectivity') return 'network';
  if (
    check.type === 'path-writability' ||
    check.title.startsWith('Path Writability') ||
    check.title.startsWith('Directory Access')
  ) {
    return 'storage';
  }
  if (check.type === 'runtime-health') return 'runtime';
  return 'other';
};

const groupMeta: Array<{ key: 'runtime' | 'storage' | 'network' | 'other'; label: string }> = [
  { key: 'runtime', label: 'Runtime' },
  { key: 'storage', label: 'Storage & Paths' },
  { key: 'network', label: 'Network' },
  { key: 'other', label: 'Other' },
];

const compareChecks = (left: DiagnosticsCheckResult, right: DiagnosticsCheckResult): number => {
  const statusDifference = statusPriority[left.status] - statusPriority[right.status];
  if (statusDifference !== 0) return statusDifference;

  const leftOrder = checkTitlePriority[left.title] ?? 10;
  const rightOrder = checkTitlePriority[right.title] ?? 10;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;

  return left.title.localeCompare(right.title);
};

const groupIssuePriority = (checks: DiagnosticsCheckResult[]): number => {
  if (checks.some((check) => check.status === 'failed')) return 0;
  if (checks.some((check) => check.status === 'warning')) return 1;
  return 2;
};

const groupedChecks = computed(() => {
  if (!props.report) return [];

  const buckets = new Map<string, DiagnosticsCheckResult[]>();
  for (const check of props.report.checks) {
    const key = checkGroupKey(check);
    const list = buckets.get(key) ?? [];
    list.push(check);
    buckets.set(key, list);
  }

  return groupMeta
    .map((group, index) => ({
      ...group,
      order: index,
      checks: (buckets.get(group.key) ?? []).sort(compareChecks),
    }))
    .filter((group) => group.checks.length > 0)
    .sort((left, right) => {
      const priorityDiff = groupIssuePriority(left.checks) - groupIssuePriority(right.checks);
      if (priorityDiff !== 0) return priorityDiff;
      return left.order - right.order;
    });
});

const displayTitle = (check: DiagnosticsCheckResult): string => {
  if (check.title.startsWith('Path Writability')) return 'App Data Path';
  if (check.title.startsWith('Directory Access')) return 'Storage Directory';
  if (check.title === 'Docker Compose Binary') return 'Docker Compose';
  if (check.title === 'Podman Binary') return 'Podman';
  if (check.title === 'Environment Requirement') return 'Runtime Platform';
  if (check.title === 'Orchestrator Connection') return 'Compose Connection';
  return check.title;
};

const statusIcon = (status: DiagnosticsCheckStatus): string => {
  const icons: Record<DiagnosticsCheckStatus, string> = {
    passed: 'lucide-check',
    warning: 'lucide-alert-triangle',
    failed: 'lucide-x',
    skipped: 'lucide-circle-dashed',
  };

  return icons[status] ?? 'lucide-info';
};

const statusIconClass = (status: DiagnosticsCheckStatus): string => {
  const classes: Record<DiagnosticsCheckStatus, string> = {
    passed: 'bg-surface-green-2 text-ink-green-6',
    warning: 'bg-surface-amber-2 text-ink-amber-5',
    failed: 'bg-surface-red-2 text-ink-red-7',
    skipped: 'bg-surface-gray-2 text-ink-gray-5',
  };

  return classes[status];
};

const canFix = (check: DiagnosticsCheckResult): boolean =>
  check.type === 'runtime-health' && check.status === 'failed';
</script>
