import fs from 'node:fs';
import path from 'node:path';
import type { Bench } from '@frappe-local/shared/domain';

export const DEFAULT_HTTP_PORT = 8080;
export const MIN_BENCH_HTTP_PORT = 1024;
export const MAX_BENCH_HTTP_PORT = 64535; // Leaves room for socket.io port (httpPort + 1000 <= 65535)

const isValidPort = (value: number): boolean =>
  Number.isInteger(value) && value >= MIN_BENCH_HTTP_PORT && value <= MAX_BENCH_HTTP_PORT;

const parseEnvHttpPublishPort = (envContent: string): number | null => {
  const lines = envContent.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separatorIndex = trimmed.indexOf('=');
    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    if (key !== 'HTTP_PUBLISH_PORT') {
      continue;
    }

    const rawValue = trimmed.slice(separatorIndex + 1).trim();
    const numericValue = Number.parseInt(rawValue, 10);
    if (isValidPort(numericValue)) {
      return numericValue;
    }
  }

  return null;
};

export const resolveBenchHttpPort = (bench: Bench, defaultPort = DEFAULT_HTTP_PORT): number => {
  if (isValidPort(bench.httpPort ?? Number.NaN)) {
    return bench.httpPort as number;
  }

  const envPath = path.join(bench.path, '.env');
  if (fs.existsSync(envPath)) {
    try {
      const envContent = fs.readFileSync(envPath, 'utf8');
      const parsedPort = parseEnvHttpPublishPort(envContent);
      if (parsedPort !== null) {
        return parsedPort;
      }
    } catch {
      // Use fallback default when env cannot be read.
    }
  }

  return defaultPort;
};
