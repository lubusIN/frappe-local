import { execPromise } from '@frappe-local/main/utils';
import { errorMessage } from '@frappe-local/shared/core';

type CleanupLogger = {
  info: (msg: string) => void;
  warn: (msg: string) => void;
};

/** Run a podman command and return stdout split into non-empty lines. */
export const listPodmanResources = async (
  podmanBinary: string,
  args: string[],
  runtimeEnv: NodeJS.ProcessEnv,
  timeoutConfig: { idleTimeout?: number; maxTimeout?: number }
): Promise<string[]> => {
  try {
    const { code, stdout } = await execPromise(podmanBinary, args, undefined, undefined, runtimeEnv, timeoutConfig);
    if (code !== 0) return [];
    return stdout.split('\n').map((line) => line.trim()).filter(Boolean);
  } catch {
    return [];
  }
};

/** Remove containers, volumes, and networks matching a label or name filter. */
export const cleanupPodmanResources = async (
  podmanBinary: string,
  filterArgs: { containers: string[]; volumes: string[]; networks: string[] },
  runtimeEnv: NodeJS.ProcessEnv,
  timeoutConfig: { idleTimeout?: number; maxTimeout?: number },
  logger?: CleanupLogger
): Promise<void> => {
  const targets = [
    { label: 'containers', listArgs: filterArgs.containers, removeArgs: ['rm', '-f'] },
    { label: 'volumes', listArgs: filterArgs.volumes, removeArgs: ['volume', 'rm', '-f'] },
    { label: 'networks', listArgs: filterArgs.networks, removeArgs: ['network', 'rm'] },
  ];

  for (const target of targets) {
    const ids = await listPodmanResources(podmanBinary, target.listArgs, runtimeEnv, timeoutConfig);
    if (ids.length === 0) continue;
    try {
      const result = await execPromise(
        podmanBinary,
        [...target.removeArgs, ...ids],
        undefined,
        (out) => logger?.info(out),
        runtimeEnv,
        timeoutConfig
      );
      if (result.code === 0) {
        logger?.info(`Removed ${ids.length} lingering ${target.label}`);
      } else {
        logger?.warn(`Failed to remove some lingering ${target.label}: ${(result.stderr || result.stdout || `exit code ${result.code}`).trim()}`);
      }
    } catch (error) {
      logger?.warn(`Failed to remove lingering ${target.label}: ${errorMessage(error)}`);
    }
  }
};

/** Build filter args for resources belonging to a specific compose project. */
export const projectFilterArgs = (projectName: string) => {
  const label = `label=com.docker.compose.project=${projectName}`;
  return {
    containers: ['ps', '-a', '--filter', label, '--format', '{{.ID}}'],
    volumes: ['volume', 'ls', '--filter', label, '--format', '{{.Name}}'],
    networks: ['network', 'ls', '--filter', label, '--format', '{{.Name}}'],
  };
};

const escapeRegex = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Build filter args for resources matching a name prefix. */
export const nameFilterArgs = (prefix: string) => ({
  containers: ['ps', '-a', '--filter', `name=^${escapeRegex(prefix)}`, '--format', '{{.ID}}'],
  volumes: ['volume', 'ls', '--filter', `name=^${escapeRegex(prefix)}`, '--format', '{{.Name}}'],
  networks: ['network', 'ls', '--filter', `name=^${escapeRegex(prefix)}`, '--format', '{{.Name}}'],
});
