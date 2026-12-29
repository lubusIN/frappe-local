/**
 * Returns true if the input looks like a GitHub/git repository URL
 * suitable for adding a custom app.
 */
export const isAppRepoUrl = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;

  if (/^git@[^:\s]+:[^\s/]+(?:\/[^\s/]+)+\/?$/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    const segments = parsed.pathname.split('/').filter(Boolean);
    return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && Boolean(parsed.hostname) && segments.length >= 2;
  } catch {
    return false;
  }
};

/**
 * Simple case-insensitive substring matcher across multiple searchable fields.
 */
export const matchesQuery = (query: string, ...fields: Array<string | undefined | null>): boolean => {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;
  return fields.some((field) => field?.toLowerCase().includes(normalized));
};
