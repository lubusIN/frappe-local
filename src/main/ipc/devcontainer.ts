import path from 'node:path';
import type { Bench } from '@frappe-local/shared/domain';
import { createDevContainerFolderUri, execPromise, getBinaryPath, resolveEditorCommand } from '@frappe-local/main/utils';
import { getComposeProjectName } from '@frappe-local/main/utils/podman';

export const openInDevContainer = async (
  bench: Pick<Bench, 'id' | 'path'>,
  remoteSubpath = '/workspace',
  onSuccess?: () => void
): Promise<void> => {
  const { ensureBenchDevcontainer } = await import('@frappe-local/main/services/bench-orchestration');
  const { getRuntimeEnv } = await import('@frappe-local/main/services/runtime-service');
  const runtimeEnv: Record<string, string | undefined> = await getRuntimeEnv().catch(
    () => ({} as Record<string, string | undefined>)
  );

  await ensureBenchDevcontainer(bench.path, { log: () => {} }, 'open-editor', runtimeEnv, bench.id);
  const uri = createDevContainerFolderUri(bench.path, remoteSubpath);
  const devcontainerBinDir = path.join(bench.path, '.devcontainer', 'bin');
  const podmanBinDir = path.dirname(getBinaryPath('podman'));
  const { command: codeCmd, env: editorEnv } = resolveEditorCommand('code');
  const combinedPath = `${devcontainerBinDir}${path.delimiter}${podmanBinDir}${path.delimiter}${editorEnv.PATH || process.env.PATH || ''}`;
  const composeProjectName = getComposeProjectName(bench.id);
  const execEnv = {
    ...process.env,
    ...runtimeEnv,
    CONTAINER_HOST: runtimeEnv['DOCKER_HOST'] || process.env['DOCKER_HOST'] || process.env['CONTAINER_HOST'] || '',
    COMPOSE_PROJECT_NAME: composeProjectName,
    PATH: combinedPath,
  };

  const result = await execPromise(codeCmd, ['--folder-uri', uri], bench.path, undefined, execEnv);
  if (result.code !== 0) {
    throw new Error(result.stderr || result.stdout || `VS Code exited with code ${result.code}`);
  }
  onSuccess?.();
};
