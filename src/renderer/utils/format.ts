export type StatusContext = 'resource' | 'task' | 'diagnostic';

export const statusTheme = (status: string, context?: StatusContext) => {
  const normalized = status.toLowerCase();
  if (normalized === 'cancelling') return 'amber';
  if (normalized === 'cancelled') return 'gray';
  if (normalized === 'running') return context === 'resource' ? 'green' : 'blue';
  if (normalized === 'ready') return 'green';
  if (normalized === 'success' || normalized === 'passed' || normalized === 'ok') return 'green';
  if (normalized === 'failure' || normalized === 'failed' || normalized === 'error') return 'red';
  if (normalized === 'warning' || normalized === 'warn') return 'amber';
  if (normalized === 'queued') return 'blue';
  return 'gray';
};

export const formatStatus = (status: string, context?: StatusContext) => {
  const normalized = status.toLowerCase();
  
  if (normalized === 'cancelling') return 'Cancelling...';
  if (normalized === 'cancelled') return 'Cancelled';
  if (normalized === 'running') return context === 'resource' ? 'Running' : 'In Progress';
  if (normalized === 'ready') return 'Ready';
  if (normalized === 'queued') return 'Queued';
  if (normalized === 'failure' || normalized === 'failed' || normalized === 'error') return 'Failed';
  if (normalized === 'success') return 'Success';
  if (normalized === 'ok' || normalized === 'passed') return 'Passed';
  if (normalized === 'warn' || normalized === 'warning') return 'Warning';
  
  return `${status.charAt(0).toUpperCase()}${status.slice(1)}`;
};

export const formatTime = (value: string | Date | number): string => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Unknown' : date.toLocaleString();
};

export const formatRelativeTime = (value: string | Date | number): string => {
  const date = new Date(value);
  const diffMs = Date.now() - date.getTime();
  if (Number.isNaN(diffMs) || diffMs < 0) {
    return 'just now';
  }

  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return date.toLocaleDateString();
};

export const formatShortPath = (value: string, maxSegments = 2): string => {
  if (!value) return '';
  const sep = value.includes('\\') && !value.includes('/') ? '\\' : '/';
  const shortened = value.replace(/^\/Users\/[^/]+/, '~').replace(/^\/home\/[^/]+/, '~');
  const segments = shortened.split(sep).filter(Boolean);

  if (shortened.length <= 36 || segments.length <= maxSegments + 1) {
    return shortened;
  }

  const tail = segments.slice(-maxSegments).join(sep);
  if (shortened.startsWith('~')) {
    return `~${sep}…${sep}${tail}`;
  }
  if (shortened.startsWith(sep)) {
    return `${sep}…${sep}${tail}`;
  }
  return `${segments[0]}${sep}…${sep}${tail}`;
};
