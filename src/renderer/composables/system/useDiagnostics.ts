import { onMounted, ref } from 'vue';
import type { DiagnosticsReport } from '@frappe-local/shared/domain';
import { useIpc } from '@frappe-local/renderer/composables/system/useIpc';

const report = ref<DiagnosticsReport | null>(null);
const running = ref(false);
const fixing = ref(false);
const resetting = ref(false);
const error = ref<string | null>(null);
let initialized = false;
let disposeDiagnosticsListener: (() => void) | null = null;

export const useDiagnostics = () => {

  const run = async () => {
    running.value = true;
    error.value = null;

    try {
      const ipc = useIpc();
      report.value = await ipc.runDiagnostics();
    } catch (err) {
      error.value = String(err);
    } finally {
      running.value = false;
    }
  };

  const fix = async (checkType: string) => {
    fixing.value = true;
    error.value = null;

    try {
      const ipc = useIpc();
      const success = await ipc.fixRuntime(checkType);
      if (success) {
        if (checkType === 'wsl') {
          alert('WSL2 installed successfully! Windows requires a system restart to activate WSL.');
        }
        await run();
      } else {
        error.value = 'Failed to apply fix. Please try manual remediation.';
      }
    } catch (err) {
      error.value = String(err);
    } finally {
      fixing.value = false;
    }
  };

  const Reset = async (): Promise<boolean> => {
    resetting.value = true;
    error.value = null;
    
    try {
      const ipc = useIpc();
      const ok = await ipc.resetDevState();
      if (!ok) {
        error.value = 'Failed to reset development state. Please try again.';
        return false;
      }
      
      report.value = null;
      return true;
    } catch (err) {
      error.value = String(err);
      return false;
    } finally {
      resetting.value = false;
    }
  };

  onMounted(() => {
    if (initialized) return;
    initialized = true;
    const ipc = useIpc();
    ipc.getLastDiagnosticsReport()
      .then((last) => {
        if (last && !report.value) {
          report.value = last;
        }
      })
      .catch((err) => {
        error.value = String(err);
      });

    disposeDiagnosticsListener?.();
    disposeDiagnosticsListener = ipc.onDiagnosticsUpdated((newReport) => {
      report.value = newReport;
    });
  });

  return {
    report,
    running,
    fixing,
    resetting,
    error,
    run,
    fix,
    Reset,
  };
};
