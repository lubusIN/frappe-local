import { execPromise, getBinaryPath } from '@frappe-local/main/utils';

export const parsePodmanJson = (output: string): unknown => {
  try {
    const jsonStarts = [output.indexOf('['), output.indexOf('{')].filter((index) => index !== -1);
    const start = jsonStarts.length > 0 ? Math.min(...jsonStarts) : -1;
    if (start === -1) return [];

    return JSON.parse(output.substring(start));
  } catch {
    return [];
  }
};

export const isPodmanMachineRequired = (): boolean => {
  return process.platform === 'darwin' || process.platform === 'win32';
};

export type PodmanMachineStatus = {
  CurrentlyRunning?: boolean;
  Running?: boolean;
  Starting?: boolean;
  State?: string;
  Name?: string;
  Status?: string;
};

export const getPodmanMachines = async (): Promise<PodmanMachineStatus[]> => {
  const { stdout, stderr, code } = await execPromise(
    getBinaryPath('podman'),
    ['machine', 'ls', '--format', 'json'],
    undefined,
    undefined,
    undefined,
    { idleTimeout: 10000 }
  );
  if (code !== 0) {
    throw new Error(stderr.trim() || `podman machine ls exited with code ${code}`);
  }

  const parsed = parsePodmanJson(stdout);
  return Array.isArray(parsed) ? parsed : [];
};

export const isPodmanMachineRunning = (machine: PodmanMachineStatus): boolean => {
  if (machine.CurrentlyRunning || machine.Running) {
    return true;
  }
  const state = (machine.State || machine.Status || '').toLowerCase();
  return state === 'running';
};

export const cleanupStaleMacPodmanProcesses = async (logger?: { warn: (msg: string) => void }): Promise<void> => {
  if (process.platform !== 'darwin') return;

  try {
    const { code, stdout } = await execPromise('ps', ['-eo', 'pid=,args='], undefined, undefined, undefined, { idleTimeout: 5000 });
    if (code !== 0 || !stdout.trim()) return;

    const pids: number[] = [];
    for (const line of stdout.split('\n')) {
      const match = line.trim().match(/^(\d+)\s+(.*)$/);
      if (!match) continue;
      const pid = Number.parseInt(match[1]!, 10);
      const args = match[2]!;
      const lowerArgs = args.toLowerCase();
      if (
        Number.isInteger(pid) &&
        pid > 0 &&
        lowerArgs.includes('frappe-local') &&
        (lowerArgs.includes('gvproxy') || lowerArgs.includes('vfkit'))
      ) {
        pids.push(pid);
      }
    }

    for (const pid of pids) {
      try {
        process.kill(pid, 'SIGKILL');
      } catch {
        // Process already exited
      }
    }
    if (pids.length === 0) {
      logger?.warn('No stale frappe-local gvproxy/vfkit process found.');
    }
  } catch {
    logger?.warn('Failed to inspect stale macOS Podman processes.');
  }
};
