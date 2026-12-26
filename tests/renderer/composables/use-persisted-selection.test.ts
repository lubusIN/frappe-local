import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { usePersistedBoolean, usePersistedSelection } from '@frappe-local/renderer/composables/ui/usePersistedSelection';

const createMemoryStorage = () => {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
};

describe('usePersistedSelection', () => {
  const key = 'frappeLocal:testSelectedId';

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('initializes as undefined when storage is empty', () => {
    const selectedId = usePersistedSelection(key);
    expect(selectedId.value).toBeUndefined();
  });

  it('restores the previously stored selection', () => {
    localStorage.setItem(key, 'item-2');
    const selectedId = usePersistedSelection(key);
    expect(selectedId.value).toBe('item-2');
  });

  it('persists updates and clears storage when unset', async () => {
    const selectedId = usePersistedSelection(key);

    selectedId.value = 'item-1';
    await nextTick();
    expect(localStorage.getItem(key)).toBe('item-1');

    selectedId.value = undefined;
    await nextTick();
    expect(localStorage.getItem(key)).toBeNull();
  });
});

describe('usePersistedBoolean', () => {
  const key = 'frappeLocal:testBoolean';

  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses the default value when storage is empty or invalid', () => {
    expect(usePersistedBoolean(key, true).value).toBe(true);
    expect(usePersistedBoolean(key, false).value).toBe(false);

    localStorage.setItem(key, 'not-a-boolean');
    expect(usePersistedBoolean(key, true).value).toBe(true);
  });

  it('restores stored true and false values', () => {
    localStorage.setItem(key, 'false');
    expect(usePersistedBoolean(key, true).value).toBe(false);

    localStorage.setItem(key, 'true');
    expect(usePersistedBoolean(key, false).value).toBe(true);
  });

  it('persists updates back to localStorage', async () => {
    const state = usePersistedBoolean(key, false);

    state.value = true;
    await nextTick();
    expect(localStorage.getItem(key)).toBe('true');

    state.value = false;
    await nextTick();
    expect(localStorage.getItem(key)).toBe('false');
  });
});
