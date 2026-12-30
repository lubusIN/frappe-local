import path from 'node:path';
import fs from 'node:fs/promises';
import dns from 'node:dns/promises';
import type { AppRuntimePaths } from '@frappe-local/main/config';

import type { DiagnosticsCheckResult, DiagnosticsReport, Settings } from '@frappe-local/shared/domain';

import { createMainLogger } from '@frappe-local/main/logger';
import { execPromise, getBinaryPath } from '@frappe-local/main/utils';

import { getPodmanMachines, isPodmanMachineRequired } from '@frappe-local/main/utils/podman';
import { FRAPPE_LOCAL_MACHINE_NAME, getRuntimeEnv, isWslInstalled } from '@frappe-local/main/services';

type DiagnosticsContext = {
  readonly runtimePaths: AppRuntimePaths;

  readonly settingsRepository: {
    get: () => Promise<Settings | null>;
  };
  readonly appVersion: string;
};

const diagnosticsLogger = createMainLogger('diagnostics');

const checkNetworkConnectivity = async (): Promise<DiagnosticsCheckResult> => {
  const title = 'Internet Connectivity';
  try {
    await dns.lookup('google.com');
    return {
      type: 'runtime-health',
      status: 'passed',
      title,
      description: 'Online for template downloads and catalog sync.',
      timestamp: new Date().toISOString(),
    };
  } catch {
    return {
      type: 'runtime-health',
      status: 'warning',
      title,
      description: 'Offline. Downloads and catalog sync may fail.',
      remediation: 'Check your internet connection.',
      timestamp: new Date().toISOString(),
    };
  }
};

let lastReport: DiagnosticsReport | null = null;

export const getLastDiagnosticsReport = (): DiagnosticsReport | null => {
  return lastReport;
};

const checkPathWritability = async (targetPath: string): Promise<DiagnosticsCheckResult> => {
  const title = `Path Writability: ${targetPath}`;

  try {
    const testFile = path.join(targetPath, `.frappe-local-write-test-${Date.now()}`);
    await fs.writeFile(testFile, 'test', 'utf8');
    await fs.unlink(testFile);

    return {
      type: 'path-writability',
      status: 'passed',
      title,
      description: `Writable: ${targetPath}`,
      timestamp: new Date().toISOString(),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      type: 'path-writability',
      status: 'failed',
      title,
      description: `Not writable: ${targetPath}`,
      remediation: `Check permissions and disk space. Error: ${message}`,
      timestamp: new Date().toISOString(),
    };
  }
};

const checkPathExists = async (targetPath: string): Promise<DiagnosticsCheckResult> => {
  const title = `Directory Access: ${targetPath}`;

  try {
    await fs.access(targetPath);
    return {
      type: 'storage-access',
      status: 'passed',
      title,
      description: `Accessible: ${targetPath}`,
      timestamp: new Date().toISOString(),
    };
  } catch {
    return {
      type: 'storage-access',
      status: 'warning',
      title,
      description: `Cannot access: ${targetPath}`,
      remediation: 'Ensure the directory exists and check permissions.',
      timestamp: new Date().toISOString(),
    };
  }
};

const checkDockerComposeHealth = async (): Promise<DiagnosticsCheckResult[]> => {
  const checks: DiagnosticsCheckResult[] = [];
  try {
    const { code } = await execPromise(getBinaryPath('docker-compose'), ['version'], undefined, undefined, undefined, { idleTimeout: 10000 });
    if (code === 0) {
      checks.push({
        type: 'runtime-health',
        status: 'passed',
        title: 'Docker Compose',
        description: 'Bundled binary available.',
        timestamp: new Date().toISOString(),
      });
    } else {
      throw new Error('exit code not 0');
    }
  } catch (error) {
    checks.push({
      type: 'runtime-health',
      status: 'failed',
      title: 'Docker Compose',
      description: `Cannot run docker-compose: ${error instanceof Error ? error.message : String(error)}`,
      remediation: 'Reinstall application package.',
      timestamp: new Date().toISOString(),
    });
  }
  return checks;
};

const checkPodmanHealth = async (): Promise<DiagnosticsCheckResult[]> => {
  const checks: DiagnosticsCheckResult[] = [];
  const failureStatus = 'failed';

  if (process.platform === 'win32') {
    const wslReady = await isWslInstalled();
    if (wslReady) {
      checks.push({
        type: 'runtime-health',
        status: 'passed',
        title: 'Windows Subsystem',
        description: 'WSL2 virtualization is ready.',
        timestamp: new Date().toISOString(),
      });
    } else {
      checks.push({
        type: 'runtime-health',
        status: failureStatus,
        title: 'Windows Subsystem',
        description: 'WSL2 virtualization is missing.',
        remediation: 'Click "Install" to install automatically.',
        timestamp: new Date().toISOString(),
      });
      return checks; // Hide child checks unless parent WSL requirement is satisfied
    }
  }

  // Check 1: Podman Binary
  try {
    const { code } = await execPromise(getBinaryPath('podman'), ['--version'], undefined, undefined, undefined, { idleTimeout: 10000 });
    if (code === 0) {
      checks.push({
        type: 'runtime-health',
        status: 'passed',
        title: 'Podman Binary',
        description: 'Bundled binary available.',
        timestamp: new Date().toISOString(),
      });
    } else {
      throw new Error('Non-zero exit code');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    checks.push({
      type: 'runtime-health',
      status: failureStatus,
      title: 'Podman Binary',
      description: `Bundled Podman could not run: ${message}`,
      remediation: 'Reinstall Frappe Local. On macOS, also verify the app was allowed by Gatekeeper.',
      timestamp: new Date().toISOString(),
    });
    return checks; // Hide child machine/engine checks unless Podman binary runs
  }

  const isVmRequired = isPodmanMachineRequired();
  checks.push({
    type: 'runtime-health',
    status: 'passed',
    title: 'Environment Requirement',
    description: isVmRequired ? 'Podman machine required on this platform.' : 'No VM required on Linux.',
    timestamp: new Date().toISOString(),
  });

  let machineRunning = !isVmRequired;
  if (isVmRequired) {
    try {
      const machines = await getPodmanMachines();

      if (machines.length > 0) {
        const activeMachine = machines.find((machine) => machine.Name === FRAPPE_LOCAL_MACHINE_NAME);
        const isRunning = activeMachine && (activeMachine.CurrentlyRunning === true || activeMachine.Running === true || activeMachine.State === 'running');

        if (isRunning) {
          machineRunning = true;
          checks.push({
            type: 'runtime-health',
            status: 'passed',
            title: 'Podman Machine',
            description: `'${activeMachine.Name}' is running.`,
            timestamp: new Date().toISOString(),
          });
        } else if (activeMachine) {
          checks.push({
            type: 'runtime-health',
            status: failureStatus,
            title: 'Podman Machine',
            description: `'${activeMachine.Name}' is stopped.`,
            remediation: 'Click "Fix" to start the Podman machine.',
            timestamp: new Date().toISOString(),
          });
          return checks; // Hide engine checks unless Podman machine is running
        } else {
          checks.push({
            type: 'runtime-health',
            status: failureStatus,
            title: 'Podman Machine',
            description: `'${FRAPPE_LOCAL_MACHINE_NAME}' not found.`,
            remediation: 'Click "Fix" to create and start the Podman machine.',
            timestamp: new Date().toISOString(),
          });
          return checks;
        }
      } else {
        checks.push({
          type: 'runtime-health',
          status: failureStatus,
          title: 'Podman Machine',
          description: `No machines found. '${FRAPPE_LOCAL_MACHINE_NAME}' is required.`,
          remediation: 'Click "Fix" to create and start the Podman machine.',
          timestamp: new Date().toISOString(),
        });
        return checks;
      }
    } catch (err) {
      checks.push({
        type: 'runtime-health',
        status: failureStatus,
        title: 'Podman Machine',
        description: `Could not query status: ${err instanceof Error ? err.message : 'Unknown error'}`,
        remediation: 'Check `podman machine ls` or ensure Podman Desktop is running.',
        timestamp: new Date().toISOString(),
      });
      return checks;
    }
  } else {
    checks.push({
      type: 'runtime-health',
      status: 'skipped',
      title: 'Podman Machine',
      description: 'Not required on Linux.',
      timestamp: new Date().toISOString(),
    });
  }

  // Check 3: Podman Engine Connection
  if (machineRunning) {
    try {
      const args = ['ps'];
      if (isPodmanMachineRequired()) {
        args.unshift('--connection', `${FRAPPE_LOCAL_MACHINE_NAME}-root`);
      }
      const { code } = await execPromise(getBinaryPath('podman'), args, undefined, undefined, undefined, { idleTimeout: 10000 });
      if (code === 0) {
        checks.push({
          type: 'runtime-health',
          status: 'passed',
          title: 'Podman Engine',
          description: 'Running and accepting connections.',
          timestamp: new Date().toISOString(),
        });
      } else {
        checks.push({
          type: 'runtime-health',
          status: failureStatus,
          title: 'Podman Engine',
          description: 'Cannot connect to Podman engine',
          remediation: 'Ensure the Podman machine or service is started.',
          timestamp: new Date().toISOString(),
        });
        return checks; // Hide orchestrator check if engine fails
      }
    } catch (error) {
      checks.push({
        type: 'runtime-health',
        status: failureStatus,
        title: 'Podman Engine',
        description: `Podman engine check failed: ${error instanceof Error ? error.message : String(error)}`,
        remediation: 'Click "Fix" to initialize or restart the dedicated Podman machine.',
        timestamp: new Date().toISOString(),
      });
      return checks;
    }

    // Check 4: Orchestrator Engine Connection
    try {
      const runtimeEnv = await getRuntimeEnv();
      const { code, stderr, stdout } = await execPromise(getBinaryPath('docker-compose'), ['ls'], undefined, undefined, runtimeEnv, { idleTimeout: 10000 });
      if (code === 0) {
        checks.push({
          type: 'runtime-health',
          status: 'passed',
          title: 'Orchestrator Connection',
          description: `Connected via ${runtimeEnv.DOCKER_HOST || 'default socket'}`,
          timestamp: new Date().toISOString(),
        });
      } else {
        checks.push({
          type: 'runtime-health',
          status: failureStatus,
          title: 'Orchestrator Connection',
          description: `Orchestrator failed to connect to engine: ${(stderr || stdout).trim()}`,
          remediation: 'Verify Podman socket availability and DOCKER_HOST configuration.',
          timestamp: new Date().toISOString(),
        });
      }
    } catch (err) {
      checks.push({
        type: 'runtime-health',
        status: failureStatus,
        title: 'Orchestrator Connection',
        description: `Failed to test orchestrator connectivity: ${err instanceof Error ? err.message : String(err)}`,
        timestamp: new Date().toISOString(),
      });
    }
  }

  return checks;
};

/**
 * Run first-run and on-demand diagnostics checks
 */
export const runDiagnostics = async (context: DiagnosticsContext): Promise<DiagnosticsReport> => {
  diagnosticsLogger.info('Starting diagnostics run');

  const checks: DiagnosticsCheckResult[] = [];

  // Check path writability
  const userDataWriteCheck = await checkPathWritability(context.runtimePaths.userDataPath);
  checks.push(userDataWriteCheck);

  // Check storage directory
  const storageAccessCheck = await checkPathExists(context.runtimePaths.storagePath);
  checks.push(storageAccessCheck);

  const podmanChecks = await checkPodmanHealth();
  checks.push(...podmanChecks);

  const dockerComposeChecks = await checkDockerComposeHealth();
  checks.push(...dockerComposeChecks);

  // Check network connectivity
  const networkCheck = await checkNetworkConnectivity();
  checks.push(networkCheck);

  // Determine severity
  const failedChecks = checks.filter((c) => c.status === 'failed');
  const warningChecks = checks.filter((c) => c.status === 'warning');
  const passedChecks = checks.filter((c) => c.status === 'passed');

  let summary = '';
  if (failedChecks.length > 0) {
    summary = `${failedChecks.length} critical issue${failedChecks.length !== 1 ? 's' : ''} found. Application may not work correctly.`;
  } else if (warningChecks.length > 0) {
    summary = `${warningChecks.length} warning${warningChecks.length !== 1 ? 's' : ''} detected. Some features may be limited.`;
  } else {
    summary = `All diagnostics passed. Environment is ready.`;
  }

  const report: DiagnosticsReport = {
    checks,
    hasCriticalIssues: failedChecks.length > 0,
    hasWarnings: warningChecks.length > 0,
    summary,
    completedAt: new Date().toISOString(),
    appVersion: context.appVersion,
  };

  lastReport = report;

  diagnosticsLogger.info(`Diagnostics completed: ${passedChecks.length} passed, ${warningChecks.length} warnings, ${failedChecks.length} failed`);

  return report;
};
