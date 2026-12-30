import fs from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import { createMainLogger } from '@frappe-local/main/logger';
import { getBinaryPath } from '@frappe-local/main/utils';
import {
  buildFrontDoorRoutes,
  canBindFrontDoorPort,
  canReuseManagedFrontDoor,
  ensureCaddyRootTrusted,
  stopOrphanFrontDoorProcesses,
  stopPidFromFile,
  pruneStaleCaddySiteCertificates,
  buildCaddyfile,
  FrontDoorRepositories,
  CADDY_HTTP_PORT,
  CADDY_RUNTIME_DIR,
  CADDY_CONFIG_PATH,
  CADDY_PID_PATH
} from './utils';

const logger = createMainLogger('caddy-front-door');

class CaddyFrontDoor {
  private process: ChildProcess | null = null;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  private operationQueue: Promise<void> = Promise.resolve();
  private running = false;
  private secure = false;
  private available = true;
  private configKey = '';
  private includeHttp = true;

  public isRunning(): boolean {
    return this.running;
  }

  public isAvailable(): boolean {
    return this.available;
  }

  public isSecure(): boolean {
    return this.running && this.secure;
  }

  private runSerialized<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.operationQueue.then(operation, operation);
    this.operationQueue = next.then(() => undefined, () => undefined);
    return next;
  }

  public start(repositories: FrontDoorRepositories): Promise<boolean> {
    return this.runSerialized(() => this.startInternal(repositories));
  }

  public stop(): Promise<void> {
    return this.runSerialized(() => this.stopInternal());
  }

  private async startInternal(repositories: FrontDoorRepositories): Promise<boolean> {
    const routes = await buildFrontDoorRoutes(repositories);
    if (routes.length === 0) {
      await this.stopInternal();
      this.available = true;
      return true;
    }

    const includeHttp = this.running ? this.includeHttp : await canBindFrontDoorPort(CADDY_HTTP_PORT);
    if (!includeHttp) {
      logger.warn('Port 80 is unavailable; starting the Caddy front door in HTTPS-only mode.');
    }
    const siteHostsKey = `${includeHttp ? 'http+https' : 'https'}|${routes.map((route) => `${route.siteHost}:${route.benchPort}`).join('|')}`;
    const desiredConfig = buildCaddyfile(routes, { includeHttp });
    if (this.running && this.configKey === siteHostsKey && canReuseManagedFrontDoor(desiredConfig)) {
      const trusted = await ensureCaddyRootTrusted();
      this.secure = true;
      if (!trusted) logger.warn('Caddy HTTPS is available, but its local root certificate is not trusted.');
      this.available = true;
      return true;
    }

    if (canReuseManagedFrontDoor(desiredConfig)) {
      this.process = null;
      this.running = true;
      const trusted = await ensureCaddyRootTrusted();
      this.secure = true;
      this.includeHttp = includeHttp;
      if (!trusted) logger.warn('Caddy HTTPS is available, but its local root certificate is not trusted.');
      this.available = true;
      this.configKey = siteHostsKey;
      logger.info('Reusing existing managed Caddy front door process with unchanged config.');
      return true;
    }

    await this.stopInternal();
    stopOrphanFrontDoorProcesses();
    stopPidFromFile();
    pruneStaleCaddySiteCertificates(routes.map((route) => route.siteHost));

    fs.mkdirSync(CADDY_RUNTIME_DIR, { recursive: true, mode: 0o700 });
    fs.writeFileSync(CADDY_CONFIG_PATH, desiredConfig, { encoding: 'utf8', mode: 0o600 });
    this.available = true;

    return await new Promise<boolean>((resolve) => {
      const child = spawn(getBinaryPath('caddy'), ['run', '--config', CADDY_CONFIG_PATH, '--adapter', 'caddyfile'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: false,
      });

      this.process = child;
      if (typeof child.pid === 'number') {
        fs.writeFileSync(CADDY_PID_PATH, String(child.pid), 'utf8');
      }

      let settled = false;
      const settle = (value: boolean): void => {
        if (settled) {
          return;
        }

        settled = true;
        resolve(value);
      };

      const readyTimer = setTimeout(async () => {
        this.readyTimer = null;
        try {
          const trusted = await ensureCaddyRootTrusted();
          if (this.process !== child) {
            settle(false);
            return;
          }
          this.secure = true;
          this.running = true;
          this.available = true;
          this.includeHttp = includeHttp;
          this.configKey = siteHostsKey;
          if (!trusted) logger.warn('Caddy HTTPS is available, but its local root certificate is not trusted.');
          settle(true);
        } catch (err) {
          logger.error(`Caddy front door readiness check failed: ${err}`);
          settle(false);
        }
      }, 1000);
      this.readyTimer = readyTimer;

      child.stdout.on('data', (chunk: Buffer) => {
        logger.info(chunk.toString().trimEnd());
      });

      child.stderr.on('data', (chunk: Buffer) => {
        logger.warn(chunk.toString().trimEnd());
      });

      child.once('error', (error) => {
        clearTimeout(readyTimer);
        if (this.readyTimer === readyTimer) this.readyTimer = null;
        if (this.process !== child) {
          settle(false);
          return;
        }
        this.process = null;
        this.running = false;
        this.secure = false;
        this.available = false;
        this.configKey = '';
        stopPidFromFile();
        logger.error(`Caddy front door failed to start: ${error}`);
        settle(false);
      });

      child.once('exit', (code, signal) => {
        clearTimeout(readyTimer);
        if (this.readyTimer === readyTimer) this.readyTimer = null;
        if (this.process !== child) {
          settle(false);
          return;
        }
        this.process = null;
        this.running = false;
        this.secure = false;
        this.available = false;
        this.configKey = '';
        stopPidFromFile();

        if (!settled) {
          logger.error(`Caddy front door exited before becoming ready (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
          settle(false);
          return;
        }

        logger.warn(`Caddy front door stopped (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
      });
    });
  }

  private async stopInternal(): Promise<void> {
    if (this.readyTimer) {
      clearTimeout(this.readyTimer);
      this.readyTimer = null;
    }
    const child = this.process;
    this.process = null;
    this.running = false;
    this.secure = false;
    this.available = true;
    this.configKey = '';
    stopPidFromFile();

    if (!child || child.exitCode !== null) {
      return;
    }

    await new Promise<void>((resolve) => {
      const onExit = () => {
        clearTimeout(timeout);
        resolve();
      };
      const timeout = setTimeout(() => {
        child.removeListener('exit', onExit);
        try {
          child.kill('SIGKILL');
        } catch {
          // Process may have already exited
        }
        resolve();
      }, 3000);

      child.once('exit', onExit);

      try {
        child.kill('SIGTERM');
      } catch {
        clearTimeout(timeout);
        child.removeListener('exit', onExit);
        resolve();
      }
    });
  }
}

const caddyFrontDoor = new CaddyFrontDoor();

export const initializeCaddyFrontDoor = async (repositories: FrontDoorRepositories): Promise<boolean> => {
  return caddyFrontDoor.start(repositories);
};

export const stopCaddyFrontDoor = async (): Promise<void> => {
  await caddyFrontDoor.stop();
};

export const isCaddyFrontDoorRunning = (): boolean => caddyFrontDoor.isRunning();
export const isCaddyFrontDoorAvailable = (): boolean => caddyFrontDoor.isAvailable();
export const isCaddyFrontDoorSecure = (): boolean => caddyFrontDoor.isSecure();
