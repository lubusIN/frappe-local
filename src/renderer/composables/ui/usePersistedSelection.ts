import { ref, watch } from 'vue';

const readStoredValue = (key: string): string | undefined => {
  try {
    return localStorage.getItem(key) || undefined;
  } catch {
    return undefined;
  }
};

const writeStoredValue = (key: string, value: string | undefined): void => {
  try {
    if (value) {
      localStorage.setItem(key, value);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors (e.g. unavailable or quota exceeded)
  }
};

export const usePersistedSelection = (storageKey: string) => {
  const selectedId = ref<string | undefined>(readStoredValue(storageKey));

  watch(selectedId, (value) => {
    writeStoredValue(storageKey, value);
  });

  return selectedId;
};

const readStoredBoolean = (key: string, defaultValue: boolean): boolean => {
  const raw = readStoredValue(key);
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  return defaultValue;
};

export const usePersistedBoolean = (storageKey: string, defaultValue = false) => {
  const state = ref<boolean>(readStoredBoolean(storageKey, defaultValue));

  watch(state, (value) => {
    writeStoredValue(storageKey, String(value));
  });

  return state;
};
