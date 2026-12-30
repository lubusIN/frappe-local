import { randomUUID } from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import { execPromise } from '@frappe-local/main/utils';
import type { TaskExecutionContext } from '@frappe-local/main/services/task-runner';

export const isWslInstalled = async (): Promise<boolean> => {
  if (process.platform !== 'win32') return true;
  try {
    const { code } = await execPromise('wsl.exe', ['--status'], undefined, undefined, undefined, { idleTimeout: 5000 });
    return code === 0;
  } catch {
    return false;
  }
};

export const installWslTask = async (context: TaskExecutionContext): Promise<void> => {
  if (process.platform !== 'win32') return;

  context.startStep('wsl-install', 'Install WSL2');
  context.log('info', 'Preparing WSL installation...', 'wsl-install');

  const logFile = path.join(os.tmpdir(), `wsl-install-${randomUUID()}.log`);
  const decoder = new StringDecoder('utf8');
  let position = 0;
  let pendingLine = '';
  const tailLines: string[] = [];

  const emitLine = (rawLine: string) => {
    const line = rawLine.replace(/^\uFEFF/, '').trim();
    if (!line) return;
    tailLines.push(line);
    if (tailLines.length > 20) tailLines.shift();
    context.log('info', line, 'wsl-install');
  };

  const pollLogs = () => {
    let fd: number | null = null;
    try {
      fd = fs.openSync(logFile, 'r');
      const stat = fs.fstatSync(fd);
      if (stat.size > position) {
        const buffer = Buffer.alloc(stat.size - position);
        const bytesRead = fs.readSync(fd, buffer, 0, buffer.length, position);
        if (bytesRead > 0) {
          position += bytesRead;
          const chunk = decoder.write(buffer.subarray(0, bytesRead)).split('\0').join('');
          const parts = (pendingLine + chunk).split(/\r?\n/);
          pendingLine = parts.pop() ?? '';
          for (const line of parts) {
            emitLine(line);
          }
        }
      }
    } catch {
      // Log file may not be readable yet while elevated process starts
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // ignore
        }
      }
    }
  };

  let timer: ReturnType<typeof setInterval> | null = null;
  try {
    fs.writeFileSync(logFile, '', { encoding: 'utf8', mode: 0o600 });
    timer = setInterval(pollLogs, 500);
    context.log('info', 'Requesting elevated privileges. Please accept the UAC prompt if it appears...', 'wsl-install');

    const escapedLogFile = logFile.replace(/'/g, "''");
    const innerScript = `wsl.exe --install *>&1 | Out-File -FilePath '${escapedLogFile}' -Encoding utf8; exit $LASTEXITCODE`;
    const encodedInner = Buffer.from(innerScript, 'utf16le').toString('base64');
    const psCommand = `$p = Start-Process powershell.exe -ArgumentList '-NoProfile','-EncodedCommand','${encodedInner}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`;

    const { code, stderr } = await execPromise('powershell.exe', [
      '-NoProfile',
      '-Command',
      psCommand
    ], undefined, undefined, undefined, { idleTimeout: 600000, maxTimeout: 1200000 });

    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    pollLogs();
    const trailing = pendingLine + decoder.end();
    if (trailing) emitLine(trailing);

    if (code !== 0) {
      const details = tailLines.join('\n') || stderr.trim();
      throw new Error(`Elevated WSL installation failed with exit code ${code}.${details ? ` ${details}` : ''}`);
    }

    context.completeStep('wsl-install', 'Installing Windows Subsystem for Linux (WSL2)', 'WSL installation completed successfully.');
  } finally {
    if (timer) clearInterval(timer);
    try {
      fs.rmSync(logFile, { force: true });
    } catch {
      // ignore
    }
  }
};
