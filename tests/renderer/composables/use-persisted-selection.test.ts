import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import { usePersistedSelection } from '@frappe-local/renderer/composables/ui/usePersistedSelection';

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
